import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { OrchestratorService } from './orchestrator.service';
import { PipelineController } from './pipeline.controller';
import { PipelineScheduler } from './pipeline.scheduler';

@Module({
  imports: [EventsModule],
  controllers: [PipelineController],
  providers: [OrchestratorService, PipelineScheduler],
  exports: [OrchestratorService, PipelineScheduler],
})
export class OrchestrationModule {}
