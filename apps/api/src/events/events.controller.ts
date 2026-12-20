import { Controller, Get, MessageEvent, Param, Sse } from '@nestjs/common';
import { map, Observable } from 'rxjs';
import type { AnalysisEvent } from '@oracle/contracts';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';
import { EventsService } from './events.service';

@Controller('analyses')
export class EventsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService
  ) {}

  @Sse(':analysisId/events')
  async stream(
    @CurrentUser() user: AuthenticatedUser,
    @Param('analysisId') analysisId: string
  ): Promise<Observable<MessageEvent>> {
    const analysis = await getOwnedAnalysis(this.prisma, user.id, analysisId);

    // Send an immediate snapshot so clients can recover state on reconnect.
    const snapshot$ = new Observable<MessageEvent>((subscriber) => {
      subscriber.next({
        type: 'analysis.snapshot',
        data: {
          analysisId: analysis.id,
          status: analysis.status,
          currentStage: analysis.currentStage,
          progress: analysis.progress,
        },
      });
    });

    const live$ = this.events.subscribe(analysisId).pipe(
      map(
        (event: AnalysisEvent): MessageEvent => ({
          type: event.type,
          data: event,
        })
      )
    );

    return new Observable<MessageEvent>((subscriber) => {
      const subSnapshot = snapshot$.subscribe(subscriber);
      const subLive = live$.subscribe(subscriber);
      return () => {
        subSnapshot.unsubscribe();
        subLive.unsubscribe();
      };
    });
  }
}
