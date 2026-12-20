import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';

@Controller('analyses')
export class DebateController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':analysisId/debate')
  async list(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    await getOwnedAnalysis(this.prisma, user.id, analysisId);
    return this.prisma.debateMessage.findMany({
      where: { analysisId },
      orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
    });
  }
}
