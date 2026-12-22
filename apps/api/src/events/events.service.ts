import { Injectable, Logger } from '@nestjs/common';
import { Observable, concat, defer, from, interval } from 'rxjs';
import { concatMap, map } from 'rxjs/operators';
import type { AnalysisEvent } from '@oracle/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma';

const POLL_INTERVAL_MS = 800;
const REPLAY_LIMIT = 200;

function toEvent(analysisId: string, row: {
  type: string;
  data: unknown;
  createdAt: Date;
}): AnalysisEvent {
  return {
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

  /** Persist an event. Fire-and-forget safe — never throws to callers. */
  publish(analysisId: string, event: Omit<AnalysisEvent, 'analysisId' | 'timestamp'>) {
    void this.prisma.analysisEvent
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
   * table for rows newer than the replay snapshot. Safe to re-subscribe.
   */
  subscribe(analysisId: string): Observable<AnalysisEvent> {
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

    const live$ = interval(POLL_INTERVAL_MS).pipe(
      concatMap(() =>
        this.prisma.analysisEvent
          .findMany({
            where: { analysisId, seq: { gt: BigInt(lastSeq) } },
            orderBy: { seq: 'asc' },
            take: 100,
          })
          // Swallow per-poll errors so a transient DB failure doesn't end the stream.
          .catch((error) => {
            this.logger.warn(`Event poll failed for ${analysisId}: ${String(error)}`);
            return [];
          })
      ),
      concatMap((rows) => from(rows)),
      map((row) => {
        lastSeq = Number(row.seq);
        return toEvent(analysisId, row);
      })
    );

    return concat(replay$, live$);
  }
}
