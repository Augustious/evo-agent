import { DeterministicContextOptimizer, type ContextOptimizer } from "./contextOptimizer.js";
import type { LlmClient } from "./llm.js";
import type { SourceDocument } from "./types.js";

export interface SourceAnalysis {
  summary: string;
  keyFacts: string[];
  riskNotes: string[];
}

export interface SourceAnalysisOptions {
  contextOptimizer?: ContextOptimizer;
}

const SOURCE_ANALYSIS_SYSTEM_PROMPT = [
  "You are DW-1, a financial news verification agent.",
  "Return ONLY valid JSON. No markdown. No commentary.",
  'Schema: {"summary":"string","keyFacts":["string"],"riskNotes":["string"]}',
  "Rules:",
  "- summary: 1-2 sentences grounded in the evidence packet",
  "- keyFacts: 1 to 3 evidence-backed facts; each fact must be a complete sentence",
  "- riskNotes: uncertainty, single-source limits, or missing corroboration; use [] if none",
  "- Do not invent numbers, dates, or entities absent from the evidence packet",
  "Example:",
  '{"summary":"The Federal Reserve held rates and Asian equities reacted.","keyFacts":["The Federal Reserve held its policy rate.","Asian equities moved after the decision."],"riskNotes":["Market impact still needs corroboration."]}'
].join("\n");

export async function analyzeSourceWithLlm(
  source: SourceDocument,
  client: LlmClient,
  options: SourceAnalysisOptions = {}
): Promise<SourceAnalysis> {
  const contextOptimizer = options.contextOptimizer ?? new DeterministicContextOptimizer();
  const distilledContext = await contextOptimizer.optimize(source, {
    focus: `${source.title} ${source.summary}`,
    maxCharacters: 1_400,
    maxSentences: 8
  });
  const content = await client.complete({
    json: true,
    maxTokens: 480,
    temperature: 0,
    messages: [
      {
        role: "system",
        content: SOURCE_ANALYSIS_SYSTEM_PROMPT
      },
      {
        role: "user",
        content: [
          "Extract structured analysis from this evidence packet.",
          "Reply with JSON only using keys summary, keyFacts, riskNotes.",
          "",
          distilledContext
        ].join("\n")
      }
    ]
  });

  return parseSourceAnalysis(content);
}

export function parseSourceAnalysis(content: string): SourceAnalysis {
  const parsed = parseJsonObject(content);
  const summary = getString(parsed.summary ?? parsed.abstract ?? parsed.overview);
  const keyFacts = getStringArray(
    parsed.keyFacts ?? parsed.key_facts ?? parsed.facts ?? parsed.claims ?? parsed.findings
  );
  const riskNotes = getStringArray(parsed.riskNotes ?? parsed.risk_notes ?? parsed.risks ?? parsed.caveats);

  if (summary || keyFacts.length > 0 || riskNotes.length > 0) {
    return { summary, keyFacts, riskNotes };
  }

  return recoverAnalysisFromPlainText(content);
}

function parseJsonObject(content: string): Record<string, unknown> {
  const candidates = extractJsonCandidates(content);

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try the next candidate.
    }
  }

  return {};
}

function extractJsonCandidates(content: string): string[] {
  const normalized = content.trim();
  const candidates: string[] = [];
  const fenced = normalized.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    candidates.push(fenced[1].trim());
  }

  candidates.push(normalized);

  const firstBrace = normalized.indexOf("{");
  const lastBrace = normalized.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(normalized.slice(firstBrace, lastBrace + 1));
  }

  return [...new Set(candidates.filter((item) => item.length > 0))];
}

function recoverAnalysisFromPlainText(content: string): SourceAnalysis {
  const cleaned = content
    .replace(/```(?:json)?/gi, " ")
    .replace(/[{}"\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length < 40) {
    return { summary: "", keyFacts: [], riskNotes: [] };
  }

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 40)
    .slice(0, 3);

  if (sentences.length === 0) {
    return { summary: cleaned.slice(0, 280), keyFacts: [], riskNotes: [] };
  }

  return {
    summary: sentences[0] ?? "",
    keyFacts: sentences.slice(0, 2),
    riskNotes: []
  };
}

function getString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function getStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (typeof item === "string") {
        return item;
      }

      if (item !== null && typeof item === "object" && !Array.isArray(item)) {
        const record = item as Record<string, unknown>;
        return getString(record.fact ?? record.statement ?? record.claim ?? record.content ?? record.text);
      }

      return "";
    })
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}
