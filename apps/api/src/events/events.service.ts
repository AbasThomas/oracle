import { Injectable, Logger } from '@nestjs/common';
import { Observable, concat, defer, from, interval, of } from 'rxjs';
import { concatMap, exhaustMap, map, takeWhile } from 'rxjs/operators';
import { TERMINAL_ANALYSIS_STATUSES } from '@oracle/shared';
import type { AnalysisEvent } from '@oracle/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma';

const POLL_INTERVAL_MS = 800;
const REPLAY_LIMIT = 200;
/** Quiet polls between checks on whether the analysis is over (about five seconds). */
const CHECK_EVERY = 6;
/** Quiet polls between pings, so proxies don't drop a silent connection. */
const PING_EVERY = 25;

/** An event plus its position in the log, so clients can drop replays. */
export type LoggedEvent = AnalysisEvent & { id: string };

/** Messages about the connection itself. Never stored, never shown. */
export interface StreamSignal {
  type: 'stream.ping' | 'stream.end';
}

function toEvent(analysisId: string, row: {
  seq: bigint | number;
  type: string;
  data: unknown;
  createdAt: Date;
}): LoggedEvent {
  return {
    id: String(row.seq),
    type: row.type as AnalysisEvent['type'],
    analysisId,
    data: row.data as Record<string, unknown>,
    timestamp: row.createdAt.toISOString(),
  };
}

/**
 * Durable event bus. Every published event is written to the AnalysisEvent
 * table; SSE subscribers poll the table, so events survive lambda freeze,
 * reconnects and multi-instance deployments. The DB is the single source of
 * truth — no in-process pub/sub.
 */
@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Last pending write per analysis. */
  private readonly tails = new Map<string, Promise<void>>();

  /**
   * Persist an event. Never throws; awaiting it is optional.
   *
   * Writes for one analysis are chained. Parallel inserts can commit out of
   * order, and the live poll (seq > lastSeq) would then skip the late one.
   */
  publish(
    analysisId: string,
    event: Omit<AnalysisEvent, 'analysisId' | 'timestamp'>
  ): Promise<void> {
    const write = (this.tails.get(analysisId) ?? Promise.resolve()).then(() =>
      this.persist(analysisId, event)
    );
    this.tails.set(analysisId, write);
    void write.then(() => {
      if (this.tails.get(analysisId) === write) this.tails.delete(analysisId);
    });
    return write;
  }

  /** Resolves once everything published so far is stored. */
  async flush(analysisId: string): Promise<void> {
    await this.tails.get(analysisId);
  }

  private async persist(
    analysisId: string,
    event: Omit<AnalysisEvent, 'analysisId' | 'timestamp'>
  ): Promise<void> {
    await this.prisma.analysisEvent
      .create({
        data: {
          analysisId,
          type: event.type,
          data: event.data as Prisma.InputJsonValue,
        },
      })
      .catch((error) => {
        this.logger.warn(`Failed to persist event ${event.type} for ${analysisId}: ${String(error)}`);
      });
  }

  /**
   * Live event stream: replays the most recent events first, then polls the
   * table for rows newer than the replay snapshot. Safe to re-subscribe. Ends
   * with `stream.end` when the analysis is over, so an open page costs nothing.
   */
  subscribe(analysisId: string): Observable<LoggedEvent | StreamSignal> {
    // Highest seq seen at subscribe time — live poll resumes strictly after it,
    // so nothing between the replay snapshot and the first poll is lost.
    let lastSeq = 0;

    const replay$ = defer(async () => {
      const rows = await this.prisma.analysisEvent.findMany({
        where: { analysisId },
        orderBy: { seq: 'desc' },
        take: REPLAY_LIMIT,
      });
      if (rows.length > 0) lastSeq = Number(rows[0].seq);
      return rows.reverse();
    }).pipe(concatMap((rows) => from(rows.map((r) => toEvent(analysisId, r)))));

    let quiet = 0;
    let over = false;
    const poll = async (): Promise<(LoggedEvent | StreamSignal)[]> => {
      try {
        // Asked before reading the log: whatever was logged by then is read below.
        const ending = quiet % CHECK_EVERY === 0 && (await this.isOver(analysisId));
        const rows = await this.prisma.analysisEvent.findMany({
          where: { analysisId, seq: { gt: BigInt(lastSeq) } },
          orderBy: { seq: 'asc' },
          take: 100,
        });
        if (rows.length > 0) lastSeq = Number(rows[rows.length - 1].seq);
        quiet = rows.length > 0 ? 1 : quiet + 1;
        const out: (LoggedEvent | StreamSignal)[] = rows.map((r) => toEvent(analysisId, r));
        if (ending && rows.length === 0) out.push({ type: 'stream.end' });
        else if (rows.length === 0 && quiet % PING_EVERY === 0) out.push({ type: 'stream.ping' });
        return out;
      } catch (error) {
        // A transient database failure must not end the stream.
        this.logger.warn(`Event poll failed for ${analysisId}: ${String(error)}`);
        return [];
      }
    };

    const live$ = interval(POLL_INTERVAL_MS).pipe(
      takeWhile(() => !over),
      // A slow poll is skipped, not queued up behind.
      exhaustMap(() => poll()),
      concatMap((events) => (events.length > 0 ? from(events) : of())),
      takeWhile((event) => {
        over = event.type === 'stream.end';
        return !over;
      }, true)
    );

    return concat(replay$, live$);
  }

  private async isOver(analysisId: string): Promise<boolean> {
    const row = await this.prisma.analysis.findUnique({ where: { id: analysisId }, select: { status: true } });
    return !row || TERMINAL_ANALYSIS_STATUSES.includes(row.status);
  }
}
