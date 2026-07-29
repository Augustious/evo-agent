import type { Confidence, ExtractedFact, FactExtractionMethod, NewsReport, NewsTaskInput, SourceDocument, VerificationResult } from "./types.js";
import { overallConfidence } from "./factVerification.js";

export interface ReportDraftInput {
  task: NewsTaskInput;
  facts?: ExtractedFact[];
  sources: SourceDocument[];
  verificationResults: VerificationResult[];
}

export function generateNewsReport(input: ReportDraftInput): NewsReport {
  const citations = selectCitations(input.sources);
  const confidence = deriveReportConfidence(input.verificationResults, citations.length);
  const title = buildTitle(input.task.topic, input.task.region);
  const lead = buildLead(input.task, confidence);
  const body = buildBody(input, citations);

  return {
    id: `report-${Date.now().toString(36)}`,
    title,
    lead,
    body,
    riskNotes: buildRiskNotes(input.verificationResults, citations.length, input.facts ?? []),
    citations,
    confidence,
    generatedAt: new Date().toISOString()
  };
}

function buildTitle(topic: string, region?: string): string {
  return region ? `${topic}：${region} 经济金融影响追踪` : `${topic}：经济金融影响追踪`;
}

function buildLead(task: NewsTaskInput, confidence: Confidence): string {
  const region = task.region ? `在${task.region}范围内` : "在全球范围内";
  return `DW-1 基于已采集来源${region}分析“${task.topic}”。当前报道置信度为${confidence}，所有关键结论均需结合引用来源审阅。`;
}

function buildBody(input: ReportDraftInput, citations: SourceDocument[]): string {
  const verified = input.verificationResults.filter((result) => result.status === "verified");
  const conflicts = input.verificationResults.filter((result) => result.status === "conflicting");
  const singleSource = input.verificationResults.filter((result) => result.status === "single_source");
  const methodCounts = countFactMethods(input.facts ?? []);
  const citationLines = citations.map((source, index) => `${index + 1}. ${source.title} (${source.sourceName}) ${source.url}`);

  return [
    "核心事实：",
    verified.length > 0
      ? `已有 ${verified.length} 组事实获得多源支持。`
      : "当前没有足够多源支持的事实，报道应保持低置信度。",
    "",
    "背景与影响：",
    `本报道聚焦 ${input.task.topic}，结合来源等级、地域标签和金融市场相关事实进行审慎分析。政经背景仅作为解释变量，不替代来源证据。`,
    "",
    "事实抽取通道：",
    formatMethodCounts(methodCounts),
    "",
    "不确定性：",
    conflicts.length > 0
      ? `发现 ${conflicts.length} 组冲突事实，正文不得直接采用冲突数字。`
      : "未发现明显数字冲突，但仍需持续更新来源。",
    singleSource.length > 0 ? `${singleSource.length} 组事实仍为单源支持，应标注待核实。` : "关键事实具备较好的多源支持。",
    "",
    "引用来源：",
    citationLines.length > 0 ? citationLines.join("\n") : "暂无可引用来源。"
  ].join("\n");
}

function buildRiskNotes(results: VerificationResult[], citationCount: number, facts: ExtractedFact[]): string[] {
  const notes: string[] = [];
  const conflictCount = results.filter((result) => result.status === "conflicting").length;
  const singleSourceCount = results.filter((result) => result.status === "single_source").length;
  const fallbackCount = facts.filter((fact) => fact.extractionMethod === "llm_fallback").length;

  if (citationCount < 3) {
    notes.push("引用来源少于 3 条，不能作为完整新闻报道发布。");
  }
  if (conflictCount > 0) {
    notes.push("存在冲突事实，需要人工审阅或继续采集来源。");
  }
  if (singleSourceCount > 0) {
    notes.push("存在单源事实，应降级为低置信度或标注待核实。");
  }
  if (fallbackCount > 0) {
    notes.push("存在 LLM 输出不可解析后的摘要 fallback 事实，应在审阅界面中标记。");
  }
  notes.push("输出不构成投资建议。");

  return notes;
}

function countFactMethods(facts: ExtractedFact[]): Record<FactExtractionMethod, number> {
  return facts.reduce<Record<FactExtractionMethod, number>>(
    (counts, fact) => {
      const method = fact.extractionMethod ?? "heuristic";
      counts[method] += 1;
      return counts;
    },
    {
      heuristic: 0,
      llm: 0,
      llm_fallback: 0
    }
  );
}

function formatMethodCounts(counts: Record<FactExtractionMethod, number>): string {
  const total = counts.heuristic + counts.llm + counts.llm_fallback;
  if (total === 0) {
    return "当前未提供事实抽取通道统计。";
  }

  const parts = [
    `启发式 ${counts.heuristic} 条`,
    `LLM ${counts.llm} 条`,
    `LLM fallback ${counts.llm_fallback} 条`
  ];
  return `当前事实来自 ${parts.join("、")}。LLM 事实仅作为增强证据，仍需来源引用和核验结果共同支撑。`;
}

function selectCitations(sources: SourceDocument[]): SourceDocument[] {
  return sources.slice(0, 5);
}

function deriveReportConfidence(results: VerificationResult[], citationCount: number): Confidence {
  if (citationCount < 3) {
    return "low";
  }

  return overallConfidence(results);
}
