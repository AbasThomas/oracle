import { Injectable, Logger } from '@nestjs/common';
import { API_PREFIX } from '@oracle/shared';

// QStash endpoints are regional — the token only works against the region it
// was created in. QSTASH_URL overrides the default global endpoint.
const DEFAULT_QSTASH_URL = 'https://qstash.upstash.io';

export type PipelineMode = 'qstash' | 'inline';

/**
 * Drives the staged analysis pipeline.
 *
 * - `qstash` mode (QSTASH_TOKEN set): each pipeline continuation is delivered
 *   as an HTTP callback to /internal/pipeline/advance, so every invocation
 *   stays well under serverless duration limits.
 * - `inline` mode (no token): the caller runs the whole pipeline in-process —
 *   used for local dev and traditional long-running hosts (Docker, VPS).
 */
@Injectable()
export class PipelineScheduler {
  private readonly logger = new Logger(PipelineScheduler.name);

  get mode(): PipelineMode {
    if (!process.env.QSTASH_TOKEN) return 'inline';
    // QStash delivers over public HTTP — it can never reach localhost/loopback.
    // A local API_PUBLIC_URL means callbacks would be undeliverable, so run
    // the pipeline in-process instead.
    const host = this.apiHost();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local')) {
      return 'inline';
    }
    return 'qstash';
  }

  private apiHost(): string {
    try {
      return new URL(this.apiBaseUrl).hostname.toLowerCase();
    } catch {
      return '';
    }
  }

  private get apiBaseUrl(): string {
    return (process.env.API_PUBLIC_URL ?? 'http://localhost:8080').replace(/\/$/, '');
  }

  private get qstashBaseUrl(): string {
    return (process.env.QSTASH_URL ?? DEFAULT_QSTASH_URL).replace(/\/$/, '');
  }

  private get internalToken(): string | undefined {
    return process.env.INTERNAL_STEP_TOKEN;
  }

  private advanceUrl(): string {
    return `${this.apiBaseUrl}${API_PREFIX}/internal/pipeline/advance`;
  }

  /**
   * Kick off the pipeline. In qstash mode this enqueues the first advance
   * callback; in inline mode the caller must run the pipeline itself.
   */
  async kickoff(analysisId: string): Promise<PipelineMode> {
    if (this.mode === 'inline') return 'inline';
    await this.publish(analysisId);
    return 'qstash';
  }

  /** Schedule the next pipeline invocation (qstash mode only). */
  async scheduleNext(analysisId: string): Promise<void> {
    if (this.mode === 'inline') return;
    await this.publish(analysisId);
  }

  private async publish(analysisId: string): Promise<void> {
    const token = process.env.QSTASH_TOKEN;
    if (!token) return;
    if (!this.internalToken) {
      this.logger.error('INTERNAL_STEP_TOKEN is not set — pipeline callbacks will be rejected');
      return;
    }
    const destination = this.advanceUrl();
    // Typed minimally: serverless build environments resolve the global
    // `Response` type differently, so don't rely on its members.
    const res = (await fetch(`${this.qstashBaseUrl}/v2/publish/${encodeURIComponent(destination)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        // QStash forwards Upstash-Forward-* headers to the destination, keeping
        // the internal token out of URLs and access logs.
        'Upstash-Forward-X-Internal-Token': this.internalToken ?? '',
        'Upstash-Deduplication-Id': `pipeline:${analysisId}:${Date.now()}`,
      },
      body: JSON.stringify({ analysisId }),
    })) as { ok: boolean; status: number; text(): Promise<string> };
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`QStash publish failed (${res.status}): ${text.slice(0, 300)}`);
    }
  }
}
