import { Global, Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { RateLimitStore } from './rate-limit.store';

/** One rate-limit store for the whole app, so every module counts in the same place. */
@Global()
@Module({
  controllers: [HealthController],
  providers: [RateLimitStore],
  exports: [RateLimitStore],
})
export class CommonModule {}
