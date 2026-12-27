import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { OrchestratorService } from './orchestrator.service';
import { PipelineController } from './pipeline.controller';
import { PipelineRecovery } from './pipeline.recovery';
import { PipelineScheduler } from './pipeline.scheduler';

@Module({
  imports: [EventsModule],
  controllers: [PipelineController],
  providers: [OrchestratorService, PipelineScheduler, PipelineRecovery],
  exports: [OrchestratorService, PipelineScheduler],
})
export class OrchestrationModule {}
