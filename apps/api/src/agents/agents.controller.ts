import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';

@Controller('analyses')
export class AgentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':analysisId/agents')
  async list(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    await getOwnedAnalysis(this.prisma, user.id, analysisId);
    return this.prisma.agentExecution.findMany({
      where: { analysisId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
