import type { LlmClient } from "../dw1/llm.js";
import { adjudicateReviewItem } from "./autoReview.js";
import { appendJudgmentExample, readJudgmentMemory } from "./reviewJudgment.js";
import { isReviewQueueItem, readJsonArrayFile, upsertById, writeJsonArrayFile } from "./phase4Store.js";
import type { AutoReviewMode, ReviewQueueItem } from "./phase4Types.js";

export async function listReviewQueue(filePath: string): Promise<ReviewQueueItem[]> {
  const items = await readJsonArrayFile(filePath, isReviewQueueItem);
  return items.slice().reverse();
}

export async function enqueueReviewFlags(
  filePath: string,
  agentId: string,
  flags: Array<{ factId: string; statement: string; reasons: string[] }>,
  options?: {
    autoReviewMode?: AutoReviewMode;
    llm?: LlmClient;
    judgmentFile?: string;
    domainHint?: string;
  }
): Promise<ReviewQueueItem[]> {
  const mode = options?.autoReviewMode ?? "hybrid";
  const judgmentMemory = options?.judgmentFile
    ? await readJudgmentMemory(options.judgmentFile)
    : [];
  const created: ReviewQueueItem[] = [];
  for (const flag of flags) {
    let item: ReviewQueueItem = {
      id: `rq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      agentId,
      factId: flag.factId,
      statement: flag.statement,
      reasons: flag.reasons,
      createdAt: new Date().toISOString(),
      status: "needs_review"
    };

    if (mode !== "human_only") {
      item = await applyAutonomousReview(item, {
        mode,
        llm: options?.llm,
        judgmentMemory,
        domainHint: options?.domainHint
      });
    }

    await upsertById(filePath, item, isReviewQueueItem, 200);

    if (item.resolvedBy === "autonomy" && options?.judgmentFile && (item.status === "accepted" || item.status === "rejected")) {
      await appendJudgmentExample(options.judgmentFile, {
        agentId: item.agentId,
        statement: item.statement,
        reasons: item.reasons,
        decision: item.status,
        source: "autonomy"
      });
    }

    created.push(item);
  }
  return created;
}

export async function applyAutonomousReview(
  item: ReviewQueueItem,
  input: {
    mode: AutoReviewMode;
    llm?: LlmClient;
    judgmentMemory?: Awaited<ReturnType<typeof readJudgmentMemory>>;
    domainHint?: string;
  }
): Promise<ReviewQueueItem> {
  if (input.mode === "human_only" || item.status !== "needs_review") {
    return item;
  }

  const verdict = await adjudicateReviewItem({
    item,
    llm: input.llm,
    judgmentMemory: input.judgmentMemory,
    domainHint: input.domainHint,
    preferAutonomy: input.mode === "autonomy_preferred"
  });

  if (verdict.decision === "defer") {
    return {
      ...item,
      resolutionNote: verdict.note,
      confidence: verdict.confidence,
      signals: verdict.signals
    };
  }

  // hybrid: only hard rejects auto-apply; soft LLM rejects defer to human.
  if (
    input.mode === "hybrid" &&
    verdict.decision === "reject" &&
    verdict.note !== "investment_advice_language" &&
    !verdict.note.startsWith("precedent:")
  ) {
    return {
      ...item,
      resolutionNote: `deferred_hybrid:${verdict.note}`,
      confidence: verdict.confidence,
      signals: verdict.signals
    };
  }

  // Require minimum confidence to auto-resolve (except hard investment reject).
  const minConfidence =
    verdict.note === "investment_advice_language"
      ? 0
      : input.mode === "autonomy_preferred"
        ? 0.55
        : 0.6;
  if (verdict.confidence < minConfidence) {
    return {
      ...item,
      resolutionNote: `low_confidence_defer:${verdict.note}`,
      confidence: verdict.confidence,
      signals: [...verdict.signals, "gate:confidence"]
    };
  }

  return {
    ...item,
    status: verdict.decision === "accept" ? "accepted" : "rejected",
    resolvedBy: "autonomy",
    resolvedAt: new Date().toISOString(),
    resolutionNote: verdict.note,
    confidence: verdict.confidence,
    signals: verdict.signals
  };
}

export async function updateReviewQueueItem(
  filePath: string,
  itemId: string,
  status: "accepted" | "rejected",
  resolvedBy: "human" | "autonomy" = "human",
  resolutionNote?: string,
  options?: { judgmentFile?: string }
): Promise<ReviewQueueItem | null> {
  const items = await readJsonArrayFile(filePath, isReviewQueueItem);
  const current = items.find((item) => item.id === itemId);
  if (!current) {
    return null;
  }
  const wasAutonomy =
    current.resolvedBy === "autonomy" &&
    (current.status === "accepted" || current.status === "rejected") &&
    current.status !== status;
  const next: ReviewQueueItem = {
    ...current,
    status,
    resolvedBy,
    resolvedAt: new Date().toISOString(),
    resolutionNote: resolutionNote ?? current.resolutionNote
  };
  await upsertById(filePath, next, isReviewQueueItem, 200);

  if (resolvedBy === "human" && options?.judgmentFile) {
    await appendJudgmentExample(options.judgmentFile, {
      agentId: next.agentId,
      statement: next.statement,
      reasons: next.reasons,
      decision: status,
      source: "human",
      override: wasAutonomy || undefined
    });
  }

  return next;
}

export async function clearResolvedReviewItems(filePath: string): Promise<number> {
  const items = await readJsonArrayFile(filePath, isReviewQueueItem);
  const pending = items.filter((item) => item.status === "needs_review");
  await writeJsonArrayFile(filePath, pending);
  return items.length - pending.length;
}
