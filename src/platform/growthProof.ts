import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { MemoryAnswer } from "../dw1/types.js";

export interface EvalQuestion {
  id: string;
  question: string;
  tag: string;
}

export interface EvalAnswerSnapshot {
  questionId: string;
  question: string;
  knowledgeStatus: string;
  confidence: string;
  citationCount: number;
  graphHitCount: number;
  answerPreview: string;
  answeredAt: string;
}

export interface GrowthProofSnapshot {
  id: string;
  agentId: string;
  kind: "baseline" | "latest";
  createdAt: string;
  answers: EvalAnswerSnapshot[];
  metrics: {
    answered: number;
    partial: number;
    gap: number;
    avgCitations: number;
  };
}

export interface GrowthProofComparison {
  questionId: string;
  question: string;
  before?: EvalAnswerSnapshot;
  after?: EvalAnswerSnapshot;
  statusImproved: boolean;
  citationsDelta: number;
  note: string;
}

export interface GrowthProofState {
  agentId: string;
  baseline?: GrowthProofSnapshot;
  latest?: GrowthProofSnapshot;
  comparison?: GrowthProofComparison[];
  judgmentStats?: {
    pendingReview: number;
    autonomyResolved: number;
    humanResolved: number;
    humanOverrides: number;
  };
  updatedAt: string;
}

/** DW-1 default acceptance suite (vertical samples). Not a global platform suite. */
export const DEFAULT_EVAL_QUESTIONS: EvalQuestion[] = [
  {
    id: "fed-asia",
    question: "Federal Reserve rate decision impact on Asian equities",
    tag: "macro-markets"
  },
  {
    id: "pboc-property",
    question: "China PBOC reserve requirement ratio cut impact on property and banks",
    tag: "china-policy"
  },
  {
    id: "eu-energy",
    question: "European energy price rise impact on inflation and manufacturing",
    tag: "europe"
  },
  {
    id: "election-fx",
    question: "How do national election outcomes affect local currency and bond yields",
    tag: "politics-markets"
  },
  {
    id: "geopolitics-commodities",
    question: "Geopolitical conflict escalation impact on oil gold and shipping prices",
    tag: "geopolitics"
  }
];

/** MACRO-1 default acceptance suite — distinct from DW-1 news samples. */
export const MACRO_EVAL_QUESTIONS: EvalQuestion[] = [
  {
    id: "fiscal-stance",
    question: "How do major-economy fiscal stance shifts transmit to growth and inflation outlooks",
    tag: "fiscal"
  },
  {
    id: "monetary-toolkit",
    question: "What policy tools are central banks using and how do they differ across jurisdictions",
    tag: "monetary"
  },
  {
    id: "cross-border-spillover",
    question: "How do US monetary policy changes spill over to emerging-market funding conditions",
    tag: "spillover"
  },
  {
    id: "institutional-context",
    question: "Which institutions and legal frameworks shape macroeconomic policy credibility",
    tag: "institutions"
  },
  {
    id: "briefing-evidence",
    question: "What evidence should a conservative macro briefing cite before claiming a policy impact",
    tag: "briefing"
  }
];

export function buildEvalSuiteFromGoals(goals: string[], domain: string): EvalQuestion[] {
  const fromGoals = goals
    .map((goal) => goal.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((goal, index) => ({
      id: `goal-${index + 1}`,
      question: goal,
      tag: "learning-goal"
    }));
  if (fromGoals.length > 0) {
    return fromGoals;
  }
  const domainLabel = domain.trim() || "general domain research";
  return [
    {
      id: "domain-1",
      question: `Key open questions and evidence priorities in ${domainLabel}`,
      tag: "domain"
    }
  ];
}

/**
 * Resolve the Task Delta question set for an agent.
 * Prefer persisted evalSuite; fall back by agent id / goals (legacy registries).
 */
export function resolveEvalSuite(input: {
  agentId?: string;
  evalSuite?: EvalQuestion[] | null;
  learningGoals?: string[];
  domain?: string;
}): EvalQuestion[] {
  const stored = (input.evalSuite ?? [])
    .map((item) => normalizeEvalQuestion(item))
    .filter((item): item is EvalQuestion => item !== null);
  if (stored.length > 0) {
    return stored;
  }
  if (input.agentId === "dw-1") {
    return DEFAULT_EVAL_QUESTIONS;
  }
  if (input.agentId === "macro-1") {
    return MACRO_EVAL_QUESTIONS;
  }
  return buildEvalSuiteFromGoals(input.learningGoals ?? [], input.domain ?? "");
}

function normalizeEvalQuestion(value: unknown): EvalQuestion | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const question = typeof record.question === "string" ? record.question.trim() : "";
  const tag = typeof record.tag === "string" ? record.tag.trim() : "custom";
  if (!id || !question) {
    return null;
  }
  return { id, question, tag: tag || "custom" };
}

export function snapshotFromMemoryAnswers(
  agentId: string,
  kind: "baseline" | "latest",
  pairs: Array<{ question: EvalQuestion; answer: MemoryAnswer; graphHitCount?: number }>
): GrowthProofSnapshot {
  const answers: EvalAnswerSnapshot[] = pairs.map(({ question, answer, graphHitCount }) => ({
    questionId: question.id,
    question: question.question,
    knowledgeStatus: answer.knowledgeStatus,
    confidence: String(answer.confidence),
    citationCount: answer.citations?.length ?? 0,
    graphHitCount: graphHitCount ?? 0,
    answerPreview: truncate(answer.answer, 280),
    answeredAt: new Date().toISOString()
  }));

  return {
    id: `proof-${kind}-${Date.now().toString(36)}`,
    agentId,
    kind,
    createdAt: new Date().toISOString(),
    answers,
    metrics: summarizeAnswers(answers)
  };
}

export function compareProofSnapshots(
  baseline: GrowthProofSnapshot,
  latest: GrowthProofSnapshot
): GrowthProofComparison[] {
  return baseline.answers.map((before) => {
    const after = latest.answers.find((item) => item.questionId === before.questionId);
    if (!after) {
      return {
        questionId: before.questionId,
        question: before.question,
        before,
        statusImproved: false,
        citationsDelta: 0,
        note: "missing_after"
      };
    }
    const statusImproved = rankStatus(after.knowledgeStatus) > rankStatus(before.knowledgeStatus);
    const citationsDelta = after.citationCount - before.citationCount;
    const note = statusImproved
      ? `status ${before.knowledgeStatus}→${after.knowledgeStatus}`
      : citationsDelta > 0
        ? `citations +${citationsDelta}`
        : citationsDelta < 0
          ? `citations ${citationsDelta}`
          : "no_material_change";
    return {
      questionId: before.questionId,
      question: before.question,
      before,
      after,
      statusImproved,
      citationsDelta,
      note
    };
  });
}

export async function readGrowthProofState(filePath: string): Promise<GrowthProofState | null> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as GrowthProofState;
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export async function writeGrowthProofState(filePath: string, state: GrowthProofState): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function summarizeAnswers(answers: EvalAnswerSnapshot[]): GrowthProofSnapshot["metrics"] {
  const answered = answers.filter((item) => item.knowledgeStatus === "sufficient").length;
  const partial = answers.filter((item) => item.knowledgeStatus === "partial").length;
  const gap = answers.filter((item) => item.knowledgeStatus === "gap").length;
  const avgCitations =
    answers.length === 0
      ? 0
      : answers.reduce((sum, item) => sum + item.citationCount, 0) / answers.length;
  return { answered, partial, gap, avgCitations: Number(avgCitations.toFixed(2)) };
}

function rankStatus(status: string): number {
  if (status === "sufficient") return 2;
  if (status === "partial") return 1;
  return 0;
}

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
