import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma';
import type {
  CreateDecisionInput,
  DecisionListQuery,
  UpdateDecisionInput,
} from '@oracle/contracts';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DecisionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: CreateDecisionInput) {
    return this.prisma.decision.create({
      data: {
        userId,
        title: input.title,
        description: input.description,
        objective: input.objective,
        category: input.category ?? null,
        context: (input.context ?? undefined) as Prisma.InputJsonValue,
        constraints: input.constraints as unknown as Prisma.InputJsonValue,
        timeHorizon: input.timeHorizon ?? null,
        successCriteria: input.successCriteria as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async list(userId: string, query: DecisionListQuery) {
    const where: Prisma.DecisionWhereInput = {
      userId,
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { objective: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.decision.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.decision.count({ where }),
    ]);
    return { items, page: query.page, pageSize: query.pageSize, total };
  }

  async get(userId: string, id: string) {
    const decision = await this.prisma.decision.findFirst({
      where: { id, userId },
      include: { analyses: { orderBy: { createdAt: 'desc' } } },
    });
    if (!decision) throw new NotFoundException('Decision not found');
    return decision;
  }

  async update(userId: string, id: string, input: UpdateDecisionInput) {
    await this.get(userId, id);
    return this.prisma.decision.update({
      where: { id },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.objective !== undefined && { objective: input.objective }),
        ...(input.category !== undefined && { category: input.category ?? null }),
        ...(input.context !== undefined && {
          context: input.context as Prisma.InputJsonValue,
        }),
        ...(input.constraints !== undefined && {
          constraints: input.constraints as unknown as Prisma.InputJsonValue,
        }),
        ...(input.timeHorizon !== undefined && { timeHorizon: input.timeHorizon ?? null }),
        ...(input.successCriteria !== undefined && {
          successCriteria: input.successCriteria as unknown as Prisma.InputJsonValue,
        }),
      },
    });
  }

  async remove(userId: string, id: string) {
    await this.get(userId, id);
    await this.prisma.decision.delete({ where: { id } });
    return { success: true };
  }
}
