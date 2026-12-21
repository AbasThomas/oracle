import { Module } from '@nestjs/common';
import { AnalysesController } from './analyses.controller';
import { AnalysesService } from './analyses.service';
import { OrchestrationModule } from '../orchestration/orchestration.module';
import { RateLimitStore } from '../common/rate-limit.store';

@Module({
  imports: [OrchestrationModule],
  controllers: [AnalysesController],
  providers: [AnalysesService, RateLimitStore],
  exports: [AnalysesService],
})
export class AnalysesModule {}
