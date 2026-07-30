import type { LlmClient } from "./llm.js";
import type {
  ExtractedFact,
  SourceDocument,
  SourceTier,
  VerificationResult
} from "./types.js";

export type ReviewDecision = "pass" | "flag" | "reject";

export interface FactReviewResult {
  fact: ExtractedFact;
  decision: ReviewDecision;
  reasons: string[];
}

export interface IngestReviewReport {
  accepted: ExtractedFact[];
  flagged: FactReviewResult[];
  rejected: FactReviewResult[];
}

const WEAK_TIERS: SourceTier[] = ["social", "unknown"];

/**
 * Lightweight pre-ingest reviewer.
 * Rules first; optional LLM can only escalate pass → flag (never auto-reject beyond rules).
 */
export function reviewFactsForIngest(input: {
  facts: ExtractedFact[];
  sources: SourceDocument[];
  verificationResults?: VerificationResult[];
}): IngestReviewReport {
  const sourcesById = new Map(input.sources.map((source) => [source.id, source]));
  const conflictFactIds = new Set(
    (input.verificationResults ?? [])
      .filter((result) => result.status === "conflicting")
      .flatMap((result) => [...result.supportingFactIds, ...result.conflictingFactIds])
  );

  const flagged: FactReviewResult[] = [];
  const rejected: FactReviewResult[] = [];
  const accepted: ExtractedFact[] = [];

  for (const fact of input.facts) {
    const reasons: string[] = [];
    const statement = fact.statement.trim();
    if (!statement) {
      reasons.push("empty_statement");
    }
    if (!fact.sourceDocumentId) {
      reasons.push("missing_source");
    }

    const source = fact.sourceDocumentId ? sourcesById.get(fact.sourceDocumentId) : undefined;
    if (fact.sourceDocumentId && !source) {
      reasons.push("source_not_found");
    }
    if (source && (!source.url || !/^https?:\/\//i.test(source.url))) {
      reasons.push("invalid_source_url");
    }

    if (reasons.length > 0) {
      rejected.push({ fact, decision: "reject", reasons });
      continue;
    }

    if (fact.confidence === "low") {
      reasons.push("low_confidence");
    }
    if (source && WEAK_TIERS.includes(source.tier)) {
      reasons.push(`weak_tier:${source.tier}`);
    }
    if (conflictFactIds.has(fact.id)) {
      reasons.push("verification_conflict");
    }
    if (fact.extractionMethod === "llm_fallback") {
      reasons.push("llm_fallback");
    }

    if (reasons.length > 0) {
      flagged.push({ fact, decision: "flag", reasons });
      accepted.push(fact);
      continue;
    }

    accepted.push(fact);
  }

  return { accepted, flagged, rejected };
}

export async function reviewFactsForIngestWithOptionalLlm(input: {
  facts: ExtractedFact[];
  sources: SourceDocument[];
  verificationResults?: VerificationResult[];
  llm?: LlmClient;
  maxLlmChecks?: number;
}): Promise<IngestReviewReport> {
  const base = reviewFactsForIngest(input);
  if (!input.llm) {
    return base;
  }

  const uncheckedPasses = base.accepted.filter(
    (fact) => !base.flagged.some((item) => item.fact.id === fact.id)
  );
  const sample = uncheckedPasses.slice(0, Math.max(0, input.maxLlmChecks ?? 2));
  if (sample.length === 0) {
    return base;
  }

  const escalated: FactReviewResult[] = [];
  for (const fact of sample) {
    try {
      const verdict = await askLlmReview(input.llm, fact.statement);
      if (verdict === "flag") {
        escalated.push({
          fact,
          decision: "flag",
          reasons: ["llm_review_flag"]
        });
      }
    } catch {
      // LLM review is best-effort; never block ingest on model failure.
    }
  }

  if (escalated.length === 0) {
    return base;
  }

  return {
    accepted: base.accepted,
    flagged: [...base.flagged, ...escalated],
    rejected: base.rejected
  };
}

export function summarizeReviewReport(report: IngestReviewReport): string[] {
  return [
    `review accepted=${report.accepted.length}`,
    `review flagged=${report.flagged.length}`,
    `review rejected=${report.rejected.length}`
  ];
}

async function askLlmReview(client: LlmClient, statement: string): Promise<"pass" | "flag"> {
  const raw = await client.complete({
    messages: [
      {
        role: "system",
        content:
          'You are a cautious news fact reviewer. Reply JSON only: {"decision":"pass"|"flag","reason":"..."}'
      },
      {
        role: "user",
        content: `Flag speculative, unsourced, or investment-advice-like claims. Statement: ${statement}`
      }
    ],
    json: true,
    maxTokens: 80,
    temperature: 0
  });
  const match = raw.match(/"decision"\s*:\s*"(pass|flag)"/i);
  return match?.[1]?.toLowerCase() === "flag" ? "flag" : "pass";
}
