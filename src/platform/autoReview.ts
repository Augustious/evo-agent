import type { LlmClient } from "../dw1/llm.js";
import type { ReviewQueueItem } from "./phase4Types.js";
import {
  findJudgmentPrecedents,
  precedentToDecision,
  type JudgmentExample
} from "./reviewJudgment.js";

export type AutoReviewDecision = "accept" | "reject" | "defer";

export interface AutoReviewVerdict {
  decision: AutoReviewDecision;
  note: string;
  /** 0..1 confidence in the autonomous decision. Defer typically low. */
  confidence: number;
  signals: string[];
}

const INVESTMENT_ADVICE =
  /\b(buy|sell|long|short|definitely (buy|sell)|guarantee[sd]? returns?|稳赚|必涨|强烈推荐买入|必赚)\b/i;

const SPECULATIVE =
  /\b(will definitely|guaranteed to|rumou?r has it|unconfirmed|据传|据说|毫无悬念)\b/i;

/**
 * Multi-signal autonomous adjudication:
 * hard rules → judgment precedents → optional LLM → mild-rule fallback.
 * Conflicts and low-confidence outcomes defer to humans.
 */
export async function adjudicateReviewItem(input: {
  item: Pick<ReviewQueueItem, "statement" | "reasons" | "agentId">;
  llm?: LlmClient;
  judgmentMemory?: JudgmentExample[];
  domainHint?: string;
  preferAutonomy?: boolean;
}): Promise<AutoReviewVerdict> {
  const reasons = input.item.reasons;
  const signals: string[] = [...reasons];

  if (reasons.some((reason) => reason === "verification_conflict" || reason.startsWith("verification_"))) {
    return {
      decision: "defer",
      note: "conflict_requires_human",
      confidence: 0.2,
      signals: [...signals, "hard:conflict"]
    };
  }
  if (INVESTMENT_ADVICE.test(input.item.statement)) {
    return {
      decision: "reject",
      note: "investment_advice_language",
      confidence: 0.95,
      signals: [...signals, "hard:investment_advice"]
    };
  }
  if (SPECULATIVE.test(input.item.statement)) {
    return {
      decision: "defer",
      note: "speculative_language",
      confidence: 0.35,
      signals: [...signals, "hard:speculative"]
    };
  }

  const precedents = findJudgmentPrecedents({
    statement: input.item.statement,
    reasons,
    memory: input.judgmentMemory ?? [],
    agentId: input.item.agentId,
    limit: 3
  });
  if (precedents[0] && precedents[0].score >= 0.45) {
    const fromPrecedent = precedentToDecision(precedents[0]);
    // Human overrides are strong; autonomy precedents need higher score unless preferAutonomy.
    const minScore =
      precedents[0].example.source === "human" || precedents[0].example.override
        ? 0.45
        : input.preferAutonomy
          ? 0.5
          : 0.62;
    if (precedents[0].score >= minScore) {
      return {
        decision: fromPrecedent.decision,
        note: fromPrecedent.note,
        confidence: fromPrecedent.confidence,
        signals: [...signals, `precedent_score=${precedents[0].score.toFixed(2)}`]
      };
    }
  }

  if (input.llm) {
    try {
      const llmVerdict = await askLlmAdjudication({
        client: input.llm,
        statement: input.item.statement,
        reasons,
        domainHint: input.domainHint,
        precedents: precedents.slice(0, 2)
      });
      if (llmVerdict.decision !== "defer") {
        return {
          ...llmVerdict,
          signals: [...signals, "llm"]
        };
      }
      signals.push(`llm_defer:${llmVerdict.note}`);
    } catch {
      return {
        decision: "defer",
        note: "llm_adjudication_failed",
        confidence: 0.2,
        signals: [...signals, "llm_error"]
      };
    }
  }

  const mildOnly =
    reasons.length > 0 &&
    reasons.every(
      (reason) =>
        reason === "low_confidence" ||
        reason.startsWith("weak_tier:") ||
        reason === "llm_fallback"
    );
  if (mildOnly) {
    return {
      decision: "accept",
      note: "mild_flags_auto_accept",
      confidence: input.preferAutonomy ? 0.72 : 0.62,
      signals: [...signals, "rule:mild"]
    };
  }

  return {
    decision: "defer",
    note: "uncertain_requires_human",
    confidence: 0.3,
    signals: [...signals, "rule:uncertain"]
  };
}

async function askLlmAdjudication(input: {
  client: LlmClient;
  statement: string;
  reasons: string[];
  domainHint?: string;
  precedents: ReturnType<typeof findJudgmentPrecedents>;
}): Promise<AutoReviewVerdict> {
  const precedentLines = input.precedents
    .map(
      (item) =>
        `- prior ${item.example.source} → ${item.example.decision} (sim=${item.score.toFixed(2)}): ${item.example.statement.slice(0, 120)}`
    )
    .join("\n");
  const raw = await input.client.complete({
    messages: [
      {
        role: "system",
        content:
          'You are a cautious financial-news adjudicator training toward autonomous judgment. Reply JSON only: {"decision":"accept"|"reject"|"defer","reason":"...","confidence":0.0}. Accept only sourced, non-advisory factual claims. Reject investment advice. Defer conflicts, rumors, and low evidence. confidence must be 0..1.'
      },
      {
        role: "user",
        content: [
          input.domainHint ? `Domain: ${input.domainHint}` : undefined,
          `Flag reasons: ${input.reasons.join(", ") || "none"}`,
          precedentLines ? `Precedents:\n${precedentLines}` : "Precedents: none",
          `Statement: ${input.statement}`
        ]
          .filter(Boolean)
          .join("\n")
      }
    ],
    json: true,
    maxTokens: 140,
    temperature: 0
  });
  const match = raw.match(/"decision"\s*:\s*"(accept|reject|defer)"/i);
  const decision = (match?.[1]?.toLowerCase() ?? "defer") as AutoReviewDecision;
  const noteMatch = raw.match(/"reason"\s*:\s*"([^"]+)"/i);
  const confidenceMatch = raw.match(/"confidence"\s*:\s*([0-9]*\.?[0-9]+)/i);
  const confidence = confidenceMatch ? Number.parseFloat(confidenceMatch[1] || "0.5") : 0.55;
  return {
    decision: decision === "accept" || decision === "reject" || decision === "defer" ? decision : "defer",
    note: noteMatch?.[1] || `llm_${decision}`,
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.5,
    signals: ["llm"]
  };
}
