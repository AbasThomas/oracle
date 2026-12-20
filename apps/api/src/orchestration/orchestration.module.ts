import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { OrchestratorService } from './orchestrator.service';

@Module({
  imports: [EventsModule],
  providers: [OrchestratorService],
  exports: [OrchestratorService],
})
export class OrchestrationModule {}
