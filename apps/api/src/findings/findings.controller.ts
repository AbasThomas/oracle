import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';

@Controller('analyses')
export class FindingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':analysisId/findings')
  async findings(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    await getOwnedAnalysis(this.prisma, user.id, analysisId);
    return this.prisma.finding.findMany({
      where: { analysisId },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Get(':analysisId/evidence')
  async evidence(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    await getOwnedAnalysis(this.prisma, user.id, analysisId);
    return this.prisma.evidence.findMany({
      where: { analysisId },
      orderBy: { retrievedAt: 'desc' },
    });
  }
}
