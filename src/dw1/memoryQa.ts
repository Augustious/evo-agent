import type { EmbeddingClient } from "./embeddings.js";
import type {
  Confidence,
  KnowledgeStatus,
  MemoryAnswer,
  MemoryAnswerCitation,
  MemoryRetrieveMode,
  MemoryRetrieveOptions,
  RetrievedMemory,
  SourceDocument
} from "./types.js";

export interface MemoryRetriever {
  retrieve(query: string, limit?: number, options?: MemoryRetrieveOptions): RetrievedMemory[];
  ensureEmbeddings?(embedder: EmbeddingClient): Promise<number>;
}

export interface MemoryQaOptions {
  limit?: number;
  minScore?: number;
  mode?: MemoryRetrieveMode;
  queryEmbedding?: number[];
  keywordWeight?: number;
  vectorWeight?: number;
}

export interface MemoryQaInput {
  question: string;
  memory: MemoryRetriever;
  sources?: SourceDocument[];
  options?: MemoryQaOptions;
}

const DEFAULT_LIMIT = 5;
const DEFAULT_MIN_SCORE = 0.15;

/**
 * Hybrid memory-first Q&A: embed store + query, then answer via hybrid retrieval.
 */
export async function answerFromMemorySemantic(
  input: MemoryQaInput & { embedder: EmbeddingClient }
): Promise<MemoryAnswer> {
  if (input.memory.ensureEmbeddings) {
    await input.memory.ensureEmbeddings(input.embedder);
  }
  const [queryEmbedding] = await input.embedder.embed([input.question.trim()]);
  return answerFromMemory({
    ...input,
    options: {
      ...input.options,
      mode: input.options?.mode ?? "hybrid",
      queryEmbedding
    }
  });
}

/**
 * Memory-first Q&A: answer only from retrieved RAG chunks.
 * Does not call search or LLM; gaps become explicit learning suggestions.
 */
export function answerFromMemory(input: MemoryQaInput): MemoryAnswer {
  const question = input.question.trim();
  const limit = input.options?.limit ?? DEFAULT_LIMIT;
  const minScore = input.options?.minScore ?? DEFAULT_MIN_SCORE;
  const sourceById = indexSources(input.sources ?? []);

  const retrieved = question.length === 0
    ? []
    : input.memory
        .retrieve(question, limit, {
          mode: input.options?.mode,
          queryEmbedding: input.options?.queryEmbedding,
          keywordWeight: input.options?.keywordWeight,
          vectorWeight: input.options?.vectorWeight
        })
        .filter((hit) => hit.score >= minScore);

  const citations = retrieved.map((hit) => toCitation(hit, sourceById));
  const factCitations = citations.filter((citation) => citation.kind === "fact");
  const sourceCitations = citations.filter((citation) => citation.kind === "source");
  const knownFromMemory = buildKnownStatements(factCitations, sourceCitations);
  const knowledgeStatus = deriveKnowledgeStatus(retrieved, factCitations.length);
  const knowledgeGaps = deriveKnowledgeGaps(question, knowledgeStatus, knownFromMemory.length);
  const suggestedLearningQueries = deriveLearningQueries(question, knowledgeStatus);
  const confidence = deriveConfidence(knowledgeStatus, factCitations, retrieved);

  return {
    id: `memory-answer-${Date.now().toString(36)}`,
    question,
    answer: buildAnswer({
      question,
      knowledgeStatus,
      knownFromMemory,
      knowledgeGaps,
      suggestedLearningQueries,
      confidence,
      citationCount: citations.length
    }),
    confidence,
    knowledgeStatus,
    knownFromMemory,
    knowledgeGaps,
    citations,
    suggestedLearningQueries,
    retrievedCount: retrieved.length,
    generatedAt: new Date().toISOString()
  };
}

function indexSources(sources: SourceDocument[]): Map<string, SourceDocument> {
  return new Map(sources.map((source) => [source.id, source]));
}

function toCitation(hit: RetrievedMemory, sourceById: Map<string, SourceDocument>): MemoryAnswerCitation {
  const kind = resolveChunkKind(hit.chunk.tags);
  const source = hit.chunk.sourceDocumentId ? sourceById.get(hit.chunk.sourceDocumentId) : undefined;

  return {
    chunkId: hit.chunk.id,
    text: hit.chunk.text,
    score: hit.score,
    kind,
    sourceDocumentId: hit.chunk.sourceDocumentId,
    factId: hit.chunk.factId,
    title: source?.title,
    url: source?.url,
    sourceName: source?.sourceName,
    tier: source?.tier
  };
}

function resolveChunkKind(tags: string[]): MemoryAnswerCitation["kind"] {
  if (tags.includes("fact")) {
    return "fact";
  }
  if (tags.includes("source")) {
    return "source";
  }
  return "other";
}

function buildKnownStatements(
  factCitations: MemoryAnswerCitation[],
  sourceCitations: MemoryAnswerCitation[]
): string[] {
  const fromFacts = factCitations.map((citation) => citation.text.trim()).filter(Boolean);
  if (fromFacts.length > 0) {
    return dedupePreserveOrder(fromFacts);
  }

  return dedupePreserveOrder(
    sourceCitations
      .map((citation) => {
        const label = citation.title ?? citation.sourceName ?? citation.chunkId;
        const body = citation.text.split("\n").slice(1).join(" ").trim() || citation.text.trim();
        return `${label}: ${body}`;
      })
      .filter(Boolean)
  );
}

function deriveKnowledgeStatus(retrieved: RetrievedMemory[], factCount: number): KnowledgeStatus {
  if (retrieved.length === 0) {
    return "gap";
  }

  const topScore = retrieved[0]?.score ?? 0;
  if (factCount >= 2 && topScore >= 0.35) {
    return "sufficient";
  }
  if (factCount >= 1 && retrieved.length >= 2 && topScore >= 0.25) {
    return "sufficient";
  }
  if (retrieved.length >= 3 && topScore >= 0.4) {
    return "sufficient";
  }

  return "partial";
}

function deriveKnowledgeGaps(
  question: string,
  status: KnowledgeStatus,
  knownCount: number
): string[] {
  if (status === "sufficient") {
    return [];
  }

  if (status === "gap") {
    return [
      `记忆中没有与“${question}”直接相关的已核验事实。`,
      "需要先执行学习任务采集并核验来源，再回答该问题。"
    ];
  }

  const gaps = [
    `当前仅检索到 ${knownCount} 条相关记忆，证据不足以支撑完整结论。`
  ];
  if (knownCount === 0) {
    gaps.push("命中主要来自来源摘要，缺少可独立核验的事实条目。");
  } else {
    gaps.push("建议补充独立来源或扩大检索范围后再下判断。");
  }
  return gaps;
}

function deriveLearningQueries(question: string, status: KnowledgeStatus): string[] {
  if (status === "sufficient") {
    return [];
  }

  const base = question.trim();
  if (base.length === 0) {
    return ["economic financial news latest verified sources"];
  }

  return dedupePreserveOrder([
    base,
    `${base} official regulator exchange`,
    `${base} market impact verified`
  ]);
}

function deriveConfidence(
  status: KnowledgeStatus,
  factCitations: MemoryAnswerCitation[],
  retrieved: RetrievedMemory[]
): Confidence {
  if (status === "gap" || retrieved.length === 0) {
    return "low";
  }

  const confidenceTags = factCitations.flatMap((citation) =>
    citation.text.length > 0 ? extractConfidenceFromRelatedTags(retrieved, citation.chunkId) : []
  );
  const hasHigh = confidenceTags.includes("high");
  const hasLow = confidenceTags.includes("low");

  if (status === "sufficient" && hasHigh && !hasLow) {
    return "high";
  }
  if (status === "sufficient") {
    return "medium";
  }
  return "low";
}

function extractConfidenceFromRelatedTags(retrieved: RetrievedMemory[], chunkId: string): Confidence[] {
  const hit = retrieved.find((item) => item.chunk.id === chunkId);
  if (!hit) {
    return [];
  }

  return hit.chunk.tags.filter((tag): tag is Confidence => tag === "high" || tag === "medium" || tag === "low");
}

function buildAnswer(input: {
  question: string;
  knowledgeStatus: KnowledgeStatus;
  knownFromMemory: string[];
  knowledgeGaps: string[];
  suggestedLearningQueries: string[];
  confidence: Confidence;
  citationCount: number;
}): string {
  const lines = [
    `问题：${input.question || "（空问题）"}`,
    `知识状态：${describeKnowledgeStatus(input.knowledgeStatus)}`,
    `回答置信度：${input.confidence}`,
    `记忆引用数：${input.citationCount}`,
    "",
    "【已知知识库结论】"
  ];

  if (input.knownFromMemory.length > 0) {
    input.knownFromMemory.forEach((statement, index) => {
      lines.push(`${index + 1}. ${statement}`);
    });
  } else {
    lines.push("无。当前回答不依赖模型参数记忆，也不编造结论。");
  }

  lines.push("", "【知识缺口】");
  if (input.knowledgeGaps.length > 0) {
    input.knowledgeGaps.forEach((gap, index) => {
      lines.push(`${index + 1}. ${gap}`);
    });
  } else {
    lines.push("无显著缺口；仍建议结合引用来源审阅。");
  }

  if (input.suggestedLearningQueries.length > 0) {
    lines.push("", "【建议学习查询】");
    input.suggestedLearningQueries.forEach((query, index) => {
      lines.push(`${index + 1}. ${query}`);
    });
  }

  lines.push("", "说明：上列【已知知识库结论】仅来自当前 RAG 记忆检索，不将模型推断表述为事实。");
  return lines.join("\n");
}

function describeKnowledgeStatus(status: KnowledgeStatus): string {
  switch (status) {
    case "sufficient":
      return "sufficient（记忆证据较充分）";
    case "partial":
      return "partial（记忆部分命中）";
    case "gap":
      return "gap（记忆缺口）";
  }
}

function dedupePreserveOrder(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(value);
  }
  return result;
}
