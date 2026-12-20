import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';

export async function getOwnedAnalysis(
  prisma: PrismaService,
  userId: string,
  analysisId: string
) {
  const analysis = await prisma.analysis.findFirst({
    where: { id: analysisId, userId },
  });
  if (!analysis) throw new NotFoundException('Analysis not found');
  return analysis;
}
