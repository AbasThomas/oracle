import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateAnalysisInput } from '@oracle/contracts';
import { TERMINAL_ANALYSIS_STATUSES } from '@oracle/shared';
import { PrismaService } from '../prisma/prisma.service';
import { OrchestratorService } from '../orchestration/orchestrator.service';
import { PipelineScheduler } from '../orchestration/pipeline.scheduler';
import { RateLimitStore } from '../common/rate-limit.store';

const MAX_ANALYSES_PER_WINDOW = 5;
const RATE_WINDOW_MS = 60 * 60 * 1000;

@Injectable()
export class AnalysesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: OrchestratorService,
    private readonly scheduler: PipelineScheduler,
    private readonly rateLimit: RateLimitStore
  ) {}

  async create(userId: string, input: CreateAnalysisInput) {
    const allowed = await this.rateLimit.hit(
      `analysis:create:${userId}`,
      RATE_WINDOW_MS,
      MAX_ANALYSES_PER_WINDOW
    );
    if (!allowed) {
      throw new HttpException(
        'Too many analyses created. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
    const decision = await this.prisma.decision.findFirst({
      where: { id: input.decisionId, userId },
    });
    if (!decision) throw new NotFoundException('Decision not found');

    const existing = await this.prisma.analysis.findFirst({
      where: { decisionId: input.decisionId, status: { notIn: ['COMPLETED', 'FAILED', 'CANCELLED'] } },
    });
    if (existing) {
      throw new ConflictException('An active analysis already exists for this decision');
    }

    const analysis = await this.prisma.analysis.create({
      data: {
        decisionId: input.decisionId,
        userId,
        status: 'PENDING',
        configuration: (input.configuration ?? {}) as object,
      },
    });

    return analysis;
  }

  async list(
    userId: string,
    query: { page?: string; pageSize?: string; status?: string }
  ) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20) || 20));
    const where = {
      userId,
      ...(query.status ? { status: query.status as never } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.analysis.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { decision: { select: { id: true, title: true } } },
      }),
      this.prisma.analysis.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }

  async get(userId: string, id: string) {
    const analysis = await this.prisma.analysis.findFirst({
      where: { id, userId },
      include: {
        decision: true,
        agentExecutions: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!analysis) throw new NotFoundException('Analysis not found');
    return analysis;
  }

  async start(userId: string, id: string) {
    const analysis = await this.get(userId, id);
    if (analysis.status !== 'PENDING') {
      throw new ConflictException(`Analysis cannot be started from status ${analysis.status}`);
    }
    if (this.orchestrator.isRunning(id)) {
      throw new ConflictException('Analysis is already running');
    }

    // Arm the pipeline cursor and dispatch the first step. The conditional
    // update makes the PENDING→PLANNING transition atomic so concurrent start
    // calls can't spawn duplicate pipeline chains.
    const claimed = await this.prisma.analysis.updateMany({
      where: { id, status: 'PENDING', pipelineCursor: null },
      data: { pipelineCursor: 'planning', status: 'PLANNING' },
    });
    if (claimed.count === 0) {
      throw new ConflictException('Analysis is already running');
    }
    // If the scheduler can't be reached (bad token, wrong region, network),
    // fall back to running the pipeline in-process rather than leaving the
    // analysis stuck in PLANNING forever.
    let mode: Awaited<ReturnType<PipelineScheduler['kickoff']>>;
    try {
      mode = await this.scheduler.kickoff(id);
    } catch {
      mode = 'inline';
    }
    if (mode === 'inline') {
      void this.orchestrator.runAnalysis(id);
    }
    return analysis;
  }

  async cancel(userId: string, id: string) {
    const analysis = await this.get(userId, id);
    if (TERMINAL_ANALYSIS_STATUSES.includes(analysis.status)) {
      throw new ConflictException(`Analysis already ${analysis.status.toLowerCase()}`);
    }
    return this.prisma.analysis.update({
      where: { id },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });
  }
}
