import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma';
import {
  InterpretDecisionResultSchema,
  InterpretDecisionSchema,
  type CreateDecisionInput,
  type DecisionListQuery,
  type InterpretDecisionInput,
  type InterpretDecisionResult,
  type UpdateDecisionInput,
} from '@oracle/contracts';
import { createRoutedAIProvider, interpretFixture, type AIProvider } from '@oracle/agent-engine';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DecisionsService {
  private readonly provider: AIProvider;

  constructor(private readonly prisma: PrismaService) {
    this.provider = createRoutedAIProvider();
  }

  /**
   * LLM interpretation of a raw decision description — extracts a clean title,
   * objective, implicit assumptions and a few high-value clarifying questions
   * the user can optionally answer before the investigation starts.
   */
  async interpret(body: unknown): Promise<InterpretDecisionResult> {
    const input: InterpretDecisionInput = InterpretDecisionSchema.parse(body);

    const result = await this.provider.generateStructured(
      `You are ORACLE's intake analyst. A user described a decision they are weighing. Extract a structured interpretation.

## User's description
${input.text}

Return JSON with:
- "title": a concise decision title (max ~90 chars, phrased as a decision or question)
- "objective": the core objective in 1-3 sentences
- "category": one of business|career|finance|health|education|technology|personal|other
- "assumptions": up to 5 key assumptions the description leaves unstated (budget, timeline, constraints, success criteria)
- "clarifyingQuestions": up to 3 questions whose answers would most improve the investigation — only ask what is genuinely missing

Never invent facts about the user's situation.`,
      InterpretDecisionResultSchema,
      {
        model: process.env.MODEL_SPECIALIST,
        agentType: 'INTAKE',
        system:
          'You are ORACLE, a decision-intelligence system. Interpret the user\'s decision description precisely and conservatively.',
        temperature: 0.3,
        maxTokens: 1200,
        fixture:
          this.provider.name === 'mock'
            ? interpretFixture({ text: input.text })
            : undefined,
      }
    );

    return {
      ...result,
      assumptions: result.assumptions ?? [],
      clarifyingQuestions: result.clarifyingQuestions ?? [],
    };
  }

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
