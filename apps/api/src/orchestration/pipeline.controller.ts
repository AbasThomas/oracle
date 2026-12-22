import { Body, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { OrchestratorService } from './orchestrator.service';
import { PipelineScheduler } from './pipeline.scheduler';

/**
 * Internal pipeline continuation endpoint — invoked by QStash (or any trusted
 * scheduler) once per pipeline step batch. Not user-facing; guarded by a
 * shared token passed as ?token=.
 */
@Controller('internal/pipeline')
export class PipelineController {
  constructor(
    private readonly orchestrator: OrchestratorService,
    private readonly scheduler: PipelineScheduler
  ) {}

  @Public()
  @Post('advance')
  async advance(
    @Body() body: unknown,
    @Headers('x-internal-token') token?: string
  ) {
    const expected = process.env.INTERNAL_STEP_TOKEN;
    if (!expected || token !== expected) {
      throw new UnauthorizedException('Invalid pipeline token');
    }
    const analysisId =
      typeof body === 'object' && body !== null && 'analysisId' in body
        ? String((body as { analysisId: unknown }).analysisId)
        : '';
    if (!analysisId) return { done: true, skipped: true };

    const result = await this.orchestrator.advanceOnce(analysisId);
    if (!result.done) {
      await this.scheduler.scheduleNext(analysisId);
    }
    return result;
  }
}
