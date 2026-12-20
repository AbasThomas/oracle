import { Injectable } from '@nestjs/common';
import { Observable } from 'rxjs';
import type { AnalysisEvent } from '@oracle/contracts';

/**
 * Event bus for analysis execution events.
 * Phase 1: in-process pub/sub. A Redis-backed bus can replace this
 * without changing consumers.
 */
@Injectable()
export class EventsService {
  private readonly subscribers = new Map<string, Set<(event: AnalysisEvent) => void>>();

  publish(analysisId: string, event: Omit<AnalysisEvent, 'analysisId' | 'timestamp'>) {
    const full: AnalysisEvent = {
      ...event,
      analysisId,
      timestamp: new Date().toISOString(),
    };
    for (const cb of this.subscribers.get(analysisId) ?? []) {
      try {
        cb(full);
      } catch {
        // subscriber errors must not break publishing
      }
    }
  }

  subscribe(analysisId: string): Observable<AnalysisEvent> {
    return new Observable((subscriber) => {
      let set = this.subscribers.get(analysisId);
      if (!set) {
        set = new Set();
        this.subscribers.set(analysisId, set);
      }
      const cb = (event: AnalysisEvent) => subscriber.next(event);
      set.add(cb);
      return () => {
        set.delete(cb);
        if (set.size === 0) this.subscribers.delete(analysisId);
      };
    });
  }
}
