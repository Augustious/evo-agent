import { isReviewQueueItem, readJsonArrayFile, upsertById, writeJsonArrayFile } from "./phase4Store.js";
import type { AutoReviewDecision } from "./autoReview.js";

export interface JudgmentExample {
  id: string;
  agentId: string;
  statement: string;
  reasons: string[];
  decision: "accepted" | "rejected";
  source: "human" | "autonomy";
  /** True when a human later overrode an autonomy decision on the same fact. */
  override?: boolean;
  createdAt: string;
  tokens: string[];
}

export function tokenizeJudgmentText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff\s%-]/gi, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2)
    .slice(0, 48);
}

export function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) {
    return 0;
  }
  const left = new Set(a);
  const right = new Set(b);
  let intersection = 0;
  for (const token of left) {
    if (right.has(token)) {
      intersection += 1;
    }
  }
  const union = left.size + right.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function isJudgmentExample(value: unknown): value is JudgmentExample {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.statement === "string" &&
    (record.decision === "accepted" || record.decision === "rejected")
  );
}

export async function readJudgmentMemory(filePath: string): Promise<JudgmentExample[]> {
  return readJsonArrayFile(filePath, isJudgmentExample);
}

export async function appendJudgmentExample(
  filePath: string,
  example: Omit<JudgmentExample, "id" | "tokens" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  }
): Promise<JudgmentExample> {
  const record: JudgmentExample = {
    id: example.id || `jg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    agentId: example.agentId,
    statement: example.statement,
    reasons: example.reasons,
    decision: example.decision,
    source: example.source,
    override: example.override,
    createdAt: example.createdAt || new Date().toISOString(),
    tokens: tokenizeJudgmentText(`${example.statement} ${example.reasons.join(" ")}`)
  };
  await upsertById(filePath, record, isJudgmentExample, 300);
  return record;
}

export interface PrecedentMatch {
  example: JudgmentExample;
  score: number;
}

/** Prefer human overrides, then human, then autonomy precedents. */
export function findJudgmentPrecedents(input: {
  statement: string;
  reasons: string[];
  memory: JudgmentExample[];
  agentId?: string;
  limit?: number;
}): PrecedentMatch[] {
  const queryTokens = tokenizeJudgmentText(`${input.statement} ${input.reasons.join(" ")}`);
  const reasonSet = new Set(input.reasons);
  const scored = input.memory
    .map((example) => {
      const textScore = jaccardSimilarity(queryTokens, example.tokens);
      const reasonOverlap =
        example.reasons.length === 0
          ? 0
          : example.reasons.filter((reason) => reasonSet.has(reason)).length / example.reasons.length;
      const agentBoost = input.agentId && example.agentId === input.agentId ? 0.05 : 0;
      const sourceBoost = example.override ? 0.12 : example.source === "human" ? 0.06 : 0;
      const score = textScore * 0.7 + reasonOverlap * 0.3 + agentBoost + sourceBoost;
      return { example, score };
    })
    .filter((item) => item.score >= 0.28)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, input.limit ?? 3);
}

export function precedentToDecision(match: PrecedentMatch): {
  decision: AutoReviewDecision;
  note: string;
  confidence: number;
} {
  return {
    decision: match.example.decision === "accepted" ? "accept" : "reject",
    note: `precedent:${match.example.source}${match.example.override ? "+override" : ""}:${match.example.id}`,
    confidence: Math.min(0.92, 0.55 + match.score * 0.4)
  };
}

/** Convenience: rebuild memory from resolved review queue (migration / bootstrap). */
export async function bootstrapJudgmentMemoryFromQueue(
  queueFile: string,
  judgmentFile: string
): Promise<number> {
  const items = await readJsonArrayFile(queueFile, isReviewQueueItem);
  let count = 0;
  for (const item of items) {
    if (item.status !== "accepted" && item.status !== "rejected") {
      continue;
    }
    if (!item.resolvedBy) {
      continue;
    }
    await appendJudgmentExample(judgmentFile, {
      agentId: item.agentId,
      statement: item.statement,
      reasons: item.reasons,
      decision: item.status,
      source: item.resolvedBy
    });
    count += 1;
  }
  return count;
}

export async function replaceJudgmentMemory(filePath: string, examples: JudgmentExample[]): Promise<void> {
  await writeJsonArrayFile(filePath, examples.slice(-300));
}
