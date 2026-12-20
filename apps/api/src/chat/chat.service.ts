import { Injectable } from '@nestjs/common';
import { ChatRequestSchema, ChatResponseSchema, type ChatResponse } from '@oracle/contracts';
import { createAIProvider, chatFixture, type AIProvider } from '@oracle/agent-engine';
import { PrismaService } from '../prisma/prisma.service';
import { getOwnedAnalysis } from '../common/analysis-access';

const MAX_CONTEXT_FINDINGS = 8;
const clip = (s: string, n = 240) => (s.length > n ? s.slice(0, n) + '…' : s);

@Injectable()
export class ChatService {
  private readonly provider: AIProvider;

  constructor(private readonly prisma: PrismaService) {
    this.provider = createAIProvider();
  }

  async answer(userId: string, analysisId: string, body: unknown): Promise<ChatResponse> {
    const input = ChatRequestSchema.parse(body);
    const analysis = await getOwnedAnalysis(this.prisma, userId, analysisId);
    const decision = await this.prisma.decision.findUnique({
      where: { id: analysis.decisionId },
      select: { title: true },
    });
    const decisionTitle = decision?.title ?? 'this decision';

    const [verdict, findings, debateCount, scenarios] = await Promise.all([
      this.prisma.verdict.findUnique({ where: { analysisId } }),
      this.prisma.finding.findMany({
        where: { analysisId },
        orderBy: { createdAt: 'asc' },
        take: MAX_CONTEXT_FINDINGS,
      }),
      this.prisma.debateMessage.count({ where: { analysisId } }),
      this.prisma.scenario.findMany({
        where: { analysisId },
        select: { id: true, name: true, scenarioType: true },
      }),
    ]);

    const scenarioContext = input.context?.scenarioId
      ? scenarios.find((s) => s.id === input.context?.scenarioId)
      : undefined;

    const findingsBlock = findings
      .map((f) => `- [${f.category}] ${clip(f.title)}: ${clip(f.description, 160)}`)
      .join('\n');

    const prompt = `You are ORACLE's conversational interface. Answer the user's follow-up question about an investigation. Be concise, honest about uncertainty, and ground answers in the provided findings — never invent facts or numbers.

## Decision
Title: ${decisionTitle}
Status: ${analysis.status}

## Verdict
${verdict ? `Summary: ${verdict.summary}\nAssessment: ${verdict.assessment}` : 'Not yet produced.'}

## Key findings (${findings.length} shown)
${findingsBlock || 'None yet.'}

## Debate: ${debateCount} messages exchanged between agents.

## Explored scenarios
${scenarios.map((s) => `- ${s.name} (${s.scenarioType})`).join('\n') || 'None yet.'}
${scenarioContext ? `\nThe user is currently viewing scenario "${scenarioContext.name}".` : ''}

## User question
${input.message}

Respond with JSON: {"answer": string, "suggestions": string[] (up to 3 short follow-up questions)}`;

    const result = await this.provider.generateStructured(prompt, ChatResponseSchema, {
      model: process.env.MODEL_SPECIALIST,
      system:
        'You are ORACLE, a decision-intelligence system. Answer follow-up questions about an investigation using only the provided context.',
      temperature: 0.4,
      maxTokens: 1024,
      fixture:
        this.provider.name === 'mock'
          ? chatFixture({
              decisionTitle,
              verdictAssessment: verdict?.assessment ?? null,
              scenarioNames: scenarios.map((s) => s.name),
              scenarioName: scenarioContext?.name ?? null,
            })
          : undefined,
    });

    return {
      answer: typeof result.answer === 'string' ? result.answer : String(result.answer ?? ''),
      suggestions: Array.isArray(result.suggestions) ? result.suggestions.slice(0, 5) : [],
    };
  }
}
