import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Fixed-window rate limit store. Uses Redis when REDIS_URL is configured and
 * reachable; falls back to an in-memory map so a missing Redis never blocks
 * analysis creation (single-instance deployments remain correct).
 */
@Injectable()
export class RateLimitStore implements OnModuleDestroy {
  private readonly logger = new Logger(RateLimitStore.name);
  private readonly memory = new Map<string, number[]>();
  private redis: Redis | null = null;
  private redisFailed = false;

  constructor() {
    const url = process.env.REDIS_URL;
    if (url) {
      this.redis = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null, // don't hammer; fallback handles it
      });
      this.redis.on('error', () => {
        if (!this.redisFailed) {
          this.redisFailed = true;
          this.logger.warn('Redis unavailable — rate limiting falls back to in-memory');
        }
      });
      void this.redis.connect().catch(() => undefined);
    }
  }

  async hit(key: string, windowMs: number, max: number): Promise<boolean> {
    // Returns true when the request is ALLOWED.
    if (this.redis && !this.redisFailed) {
      try {
        const redisKey = `ratelimit:${key}`;
        const count = await this.redis.incr(redisKey);
        if (count === 1) await this.redis.pexpire(redisKey, windowMs);
        return count <= max;
      } catch {
        this.redisFailed = true;
        this.logger.warn('Redis rate-limit check failed — using in-memory fallback');
      }
    }
    return this.memoryHit(key, windowMs, max);
  }

  private memoryHit(key: string, windowMs: number, max: number): boolean {
    const now = Date.now();
    const window = (this.memory.get(key) ?? []).filter((t) => now - t < windowMs);
    if (window.length >= max) {
      this.memory.set(key, window);
      return false;
    }
    window.push(now);
    this.memory.set(key, window);
    return true;
  }

  async onModuleDestroy() {
    await this.redis?.quit().catch(() => undefined);
  }
}
