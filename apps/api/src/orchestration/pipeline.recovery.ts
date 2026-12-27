import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { TERMINAL_ANALYSIS_STATUSES } from '@oracle/shared';
import { PrismaService } from '../prisma/prisma.service';
import { OrchestratorService } from './orchestrator.service';
import { PipelineScheduler } from './pipeline.scheduler';

const SWEEP_MS = 60_000;
/** Older than this, nobody is waiting: it stays put until its owner presses "Carry on". */
const GIVE_UP_MS = 6 * 60 * 60 * 1000;

/**
 * Picks up investigations that lost their server: a restart, a deploy, or a free
 * host going to sleep. Without this they would say "in progress" for ever.
 */
@Injectable()
export class PipelineRecovery implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PipelineRecovery.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: OrchestratorService,
    private readonly scheduler: PipelineScheduler
  ) {}

  onApplicationBootstrap() {
    // Serverless instances come and go. QStash retries do this job there.
    if (process.env.VERCEL) return;
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
    this.timer.unref();
    void this.sweep();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now = Date.now()): Promise<number> {
    let resumed = 0;
    try {
      const quiet = await this.prisma.analysis.findMany({
        where: {
          status: { notIn: [...TERMINAL_ANALYSIS_STATUSES] },
          pipelineCursor: { not: null },
          updatedAt: { lt: new Date(now - OrchestratorService.STALE_MS), gt: new Date(now - GIVE_UP_MS) },
        },
        select: { id: true },
        take: 10,
      });
      for (const { id } of quiet) {
        // Checks the event log too, so one that is only slow is left alone.
        if (!(await this.orchestrator.prepareResume(id))) continue;
        resumed += 1;
        this.logger.warn(`Analysis ${id} had stopped responding, carrying on from its last step`);
        const mode = await this.scheduler.kickoff(id).catch(() => 'inline' as const);
        if (mode === 'inline') void this.orchestrator.runAnalysis(id);
      }
    } catch (error) {
      this.logger.warn(`Recovery check failed: ${String(error)}`);
    }
    return resumed;
  }
}
