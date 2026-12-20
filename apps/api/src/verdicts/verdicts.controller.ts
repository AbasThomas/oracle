import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';

@Controller('analyses')
export class VerdictsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':analysisId/verdict')
  async get(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    await getOwnedAnalysis(this.prisma, user.id, analysisId);
    const verdict = await this.prisma.verdict.findUnique({ where: { analysisId } });
    if (!verdict) throw new NotFoundException('Verdict not found');
    return verdict;
  }
}
