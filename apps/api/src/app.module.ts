import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { DecisionsModule } from './decisions/decisions.module';
import { AnalysesModule } from './analyses/analyses.module';
import { AgentsModule } from './agents/agents.module';
import { FindingsModule } from './findings/findings.module';
import { DebateModule } from './debate/debate.module';
import { VerdictsModule } from './verdicts/verdicts.module';
import { ScenariosModule } from './scenarios/scenarios.module';
import { EventsModule } from './events/events.module';
import { ReportsModule } from './reports/reports.module';
import { ChatModule } from './chat/chat.module';

@Module({
  imports: [
    CommonModule,
    PrismaModule,
    AuthModule,
    UsersModule,
    DecisionsModule,
    AnalysesModule,
    AgentsModule,
    FindingsModule,
    DebateModule,
    VerdictsModule,
    ScenariosModule,
    EventsModule,
    ReportsModule,
    ChatModule,
  ],
})
export class AppModule {}
