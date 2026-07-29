import type { ContextOptimizer } from "./contextOptimizer.js";
import type { LlmClient } from "./llm.js";
import { analyzeSourceWithLlm } from "./llmEnhancement.js";
import { selectSourcesForLlm } from "./pageQuality.js";
import type { Confidence, ExtractedFact, FactExtractionMethod, FactType, SourceDocument } from "./types.js";

export interface LlmFactExtractionOptions {
  contextOptimizer?: ContextOptimizer;
  maxSources?: number;
}

export async function extractFactsFromSourceWithLlm(
  source: SourceDocument,
  client: LlmClient,
  options: LlmFactExtractionOptions = {}
): Promise<ExtractedFact[]> {
  const analysis = await analyzeSourceWithLlm(source, client, {
    contextOptimizer: options.contextOptimizer
  });
  const hasLlmFact = analysis.keyFacts.length > 0;
  const hasLlmSummary = analysis.summary.length > 0;
  const statements = hasLlmFact ? analysis.keyFacts : [analysis.summary || source.summary].filter(Boolean);
  const method: FactExtractionMethod = hasLlmFact || hasLlmSummary ? "llm" : "llm_fallback";
  return statements.map((fact, index) => buildLlmFact(source, fact, index, method));
}

export async function extractFactsFromSourcesWithLlm(
  sources: SourceDocument[],
  client: LlmClient,
  options: LlmFactExtractionOptions = {}
): Promise<ExtractedFact[]> {
  const selectedSources = selectSourcesForLlm(sources, options.maxSources ?? sources.length);
  const factGroups: ExtractedFact[][] = [];

  for (const source of selectedSources) {
    factGroups.push(await extractFactsFromSourceWithLlm(source, client, options));
  }

  return factGroups.flat();
}

export function combineHeuristicAndLlmFacts(heuristicFacts: ExtractedFact[], llmFacts: ExtractedFact[]): ExtractedFact[] {
  const seenStatements = new Set<string>();
  const combined: ExtractedFact[] = [];

  for (const fact of [...heuristicFacts, ...llmFacts]) {
    const key = normalizeStatement(fact.statement);
    if (seenStatements.has(key)) {
      continue;
    }

    seenStatements.add(key);
    combined.push(fact);
  }

  return combined;
}

function buildLlmFact(
  source: SourceDocument,
  statement: string,
  index: number,
  extractionMethod: FactExtractionMethod
): ExtractedFact {
  return {
    id: `${source.id}-llm-fact-${index + 1}`,
    key: `llm:${normalizeStatement(statement).slice(0, 80)}`,
    statement,
    type: classifyLlmFactType(statement),
    entities: extractSimpleEntities(statement),
    regionTags: source.regionTags,
    numericValues: extractNumericValues(statement),
    sourceDocumentId: source.id,
    evidence: statement,
    confidence: confidenceFromSource(source),
    extractionMethod
  };
}

function classifyLlmFactType(statement: string): FactType {
  if (/\b(rate|central bank|fed|ecb|pboc|policy|tariff|sanction|regulation)\b/i.test(statement)) {
    return "policy";
  }
  if (/\b(stock|bond|yield|currency|oil|gold|market|shares|index|rallied|fell|rose)\b/i.test(statement)) {
    return "market_move";
  }
  if (/\b(gdp|inflation|cpi|unemployment|trade|deficit|surplus)\b/i.test(statement)) {
    return "macro_indicator";
  }
  return "event";
}

function confidenceFromSource(source: SourceDocument): Confidence {
  return source.tier === "official" || source.tier === "regulator" || source.tier === "exchange" ? "medium" : "low";
}

function extractSimpleEntities(statement: string): string[] {
  const matches = statement.matchAll(/\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,4}|[A-Z]{2,6})\b/g);
  return Array.from(new Set(Array.from(matches, (match) => match[0]))).slice(0, 12);
}

function extractNumericValues(statement: string): number[] {
  const matches = statement.matchAll(/[-+]?\d+(?:\.\d+)?\s?(?:%|percent|bp|bps|basis points|million|billion|trillion)?/gi);
  return Array.from(matches, (match) => Number.parseFloat(match[0].replace(/,/g, ""))).filter(Number.isFinite);
}

function normalizeStatement(statement: string): string {
  return statement.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, " ").trim();
}
