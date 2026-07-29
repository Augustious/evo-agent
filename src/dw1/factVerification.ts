import type { AgentProfile } from "./types.js";
import type { Confidence, ExtractedFact, FactType, SourceDocument, VerificationResult } from "./types.js";
import { dreamwestOneProfile } from "./profile.js";

const ENTITY_PATTERN = /\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,4}|[A-Z]{2,6})\b/g;
const NUMBER_PATTERN = /[-+]?\d+(?:\.\d+)?\s?(?:%|percent|bp|bps|basis points|million|billion|trillion)?/gi;

export function extractFactsFromSources(sources: SourceDocument[]): ExtractedFact[] {
  return sources.flatMap((source) => extractFactsFromSource(source));
}

export function extractFactsFromSource(source: SourceDocument): ExtractedFact[] {
  const sentences = source.text
    .split(/(?<=[.!?。！？])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 24);

  return sentences.slice(0, 6).map((sentence, index) => {
    const numericValues = extractNumericValues(sentence);
    const entities = extractEntities(sentence);
    const type = classifyFactType(sentence);
    const key = buildFactKey(sentence, type);

    return {
      id: `${source.id}-fact-${index + 1}`,
      key,
      statement: sentence,
      type,
      entities,
      regionTags: source.regionTags,
      numericValues,
      sourceDocumentId: source.id,
      evidence: sentence,
      confidence: source.tier === "official" || source.tier === "regulator" ? "medium" : "low",
      extractionMethod: "heuristic"
    };
  });
}

export function verifyFacts(
  facts: ExtractedFact[],
  profile: AgentProfile = dreamwestOneProfile
): VerificationResult[] {
  const groups = new Map<string, ExtractedFact[]>();

  for (const fact of facts) {
    const group = groups.get(fact.key) ?? [];
    group.push(fact);
    groups.set(fact.key, group);
  }

  return Array.from(groups.entries()).map(([factKey, groupedFacts]) => {
    const hasConflict = containsNumericConflict(groupedFacts);
    const uniqueSources = new Set(groupedFacts.map((fact) => fact.sourceDocumentId));
    const supportingFactIds = groupedFacts.map((fact) => fact.id);

    if (hasConflict) {
      return {
        factKey,
        status: "conflicting",
        confidence: "low",
        supportingFactIds: [],
        conflictingFactIds: supportingFactIds,
        rationale: "Sources contain materially different numeric values; DW-1 must surface the conflict instead of choosing one value."
      };
    }

    if (uniqueSources.size >= profile.sourcePolicy.minimumIndependentSources) {
      return {
        factKey,
        status: "verified",
        confidence: "high",
        supportingFactIds,
        conflictingFactIds: [],
        rationale: `Supported by ${uniqueSources.size} independent source documents.`
      };
    }

    return {
      factKey,
      status: "single_source",
      confidence: "low",
      supportingFactIds,
      conflictingFactIds: [],
      rationale: "Only one independent source currently supports this fact; keep it as low confidence or pending verification."
    };
  });
}

function classifyFactType(sentence: string): FactType {
  if (/\b(rate|central bank|fed|ecb|pboc|policy|tariff|sanction|regulation)\b/i.test(sentence)) {
    return "policy";
  }
  if (/\b(stock|bond|yield|currency|oil|gold|market|shares|index|rallied|fell|rose)\b/i.test(sentence)) {
    return "market_move";
  }
  if (/\b(gdp|inflation|cpi|unemployment|trade|deficit|surplus)\b/i.test(sentence)) {
    return "macro_indicator";
  }
  if (/\b(election|war|conflict|government|parliament|president)\b/i.test(sentence)) {
    return "geopolitical";
  }
  if (/\b(company|earnings|revenue|profit|guidance)\b/i.test(sentence)) {
    return "company";
  }
  return "event";
}

function buildFactKey(sentence: string, type: FactType): string {
  const normalized = sentence
    .toLowerCase()
    .replace(NUMBER_PATTERN, "<number>")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 12)
    .join("-");

  return `${type}:${normalized}`;
}

function extractEntities(sentence: string): string[] {
  const matches = sentence.matchAll(ENTITY_PATTERN);
  return Array.from(new Set(Array.from(matches, (match) => match[0]))).slice(0, 12);
}

function extractNumericValues(sentence: string): number[] {
  const matches = sentence.matchAll(NUMBER_PATTERN);
  return Array.from(matches, (match) => Number.parseFloat(match[0].replace(/,/g, ""))).filter(Number.isFinite);
}

function containsNumericConflict(facts: ExtractedFact[]): boolean {
  const numericFacts = facts.filter((fact) => fact.numericValues.length > 0);
  if (numericFacts.length < 2) {
    return false;
  }

  const firstValue = numericFacts[0]?.numericValues[0];
  if (firstValue === undefined) {
    return false;
  }

  return numericFacts.some((fact) => {
    const value = fact.numericValues[0];
    return value !== undefined && Math.abs(value - firstValue) > Math.max(0.01, Math.abs(firstValue) * 0.02);
  });
}

export function overallConfidence(results: VerificationResult[]): Confidence {
  if (results.length === 0) {
    return "low";
  }

  const conflictCount = results.filter((result) => result.status === "conflicting").length;
  const verifiedCount = results.filter((result) => result.status === "verified").length;

  if (conflictCount > 0) {
    return "low";
  }

  if (verifiedCount / results.length >= 0.6) {
    return "high";
  }

  return "medium";
}
