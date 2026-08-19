import type { EmbeddingClient } from "./embeddings.js";
import { extractFactsFromSources, verifyFacts } from "./factVerification.js";
import {
  answerFromMemory,
  answerFromMemorySemantic,
  type GraphRetriever,
  type MemoryQaOptions,
  type MemoryRetriever
} from "./memoryQa.js";
import { selectSourcesForLlm } from "./pageQuality.js";
import { reviewFactsForIngest, summarizeReviewReport } from "./reviewer.js";
import { collectSources } from "./sourcePipeline.js";
import type {
  ExtractedFact,
  KnowledgeStatus,
  MemoryAnswer,
  NewsTask,
  SearchAdapter,
  SearchResult,
  SourceDocument
} from "./types.js";

export interface WritableMemoryStore extends MemoryRetriever {
  addMany(sources: SourceDocument[], facts: ExtractedFact[]): void;
}

export interface ControlledResearchOptions {
  /** Max supplement rounds. Default 1. Hard ceiling 2. */
  maxRounds?: number;
  /** Max search queries per round. Default 2. Hard ceiling 3. */
  maxQueries?: number;
  /** Max search results kept per query. Default 2. Hard ceiling 5. */
  maxResultsPerQuery?: number;
  /** Max sources ingested per round. Default 4. Hard ceiling 8. */
  maxSources?: number;
  /** Whole research budget in ms. Default 30000. */
  timeoutMs?: number;
  /** Prefer hybrid memory when embedder is provided. Default true. */
  useSemanticMemory?: boolean;
  memoryQa?: MemoryQaOptions;
}

export interface ControlledResearchInput {
  question: string;
  memory: WritableMemoryStore;
  searchAdapter: SearchAdapter;
  sources?: SourceDocument[];
  graph?: GraphRetriever;
  embedder?: EmbeddingClient;
  options?: ControlledResearchOptions;
}

export interface ControlledResearchAnswer extends MemoryAnswer {
  researchPerformed: boolean;
  researchRounds: number;
  initialKnowledgeStatus: KnowledgeStatus;
  queriesUsed: string[];
  newSourceIds: string[];
  newFactIds: string[];
  newSources: SourceDocument[];
  newFacts: ExtractedFact[];
  supplementedFromSearch: string[];
  researchNotes: string[];
}

const HARD_MAX_ROUNDS = 2;
const HARD_MAX_QUERIES = 3;
const HARD_MAX_RESULTS_PER_QUERY = 5;
const HARD_MAX_SOURCES = 8;

/**
 * Memory-first Q&A with a tightly capped web supplement when knowledge is gap/partial.
 * Never runs unbounded crawl loops; never claims search results as prior memory.
 */
export async function answerWithControlledResearch(
  input: ControlledResearchInput
): Promise<ControlledResearchAnswer> {
  const question = input.question.trim();
  const options = normalizeOptions(input.options);
  const knownSources = [...(input.sources ?? [])];

  const initial = await answerMemoryFirst({
    question,
    memory: input.memory,
    sources: knownSources,
    graph: input.graph,
    embedder: input.embedder,
    useSemanticMemory: options.useSemanticMemory,
    memoryQa: options.memoryQa
  });

  if (question.length === 0 || initial.knowledgeStatus === "sufficient") {
    return finalizeAnswer(initial, {
      researchPerformed: false,
      researchRounds: 0,
      initialKnowledgeStatus: initial.knowledgeStatus,
      queriesUsed: [],
      newSourceIds: [],
      newFactIds: [],
      newSources: [],
      newFacts: [],
      supplementedFromSearch: [],
      researchNotes: initial.knowledgeStatus === "sufficient"
        ? ["记忆证据充分，跳过补搜。"]
        : ["问题为空，跳过补搜。"]
    });
  }

  const newSources: SourceDocument[] = [];
  const newFacts: ExtractedFact[] = [];
  const queriesUsed: string[] = [];
  const researchNotes: string[] = [
    `初始知识状态为 ${initial.knowledgeStatus}，启动受控补搜（maxRounds=${options.maxRounds}）。`
  ];
  let researchRounds = 0;
  let latest = initial;
  const beforeStatements = new Set(initial.knownFromMemory.map(normalizeStatement));

  try {
    await withTimeout(
      (async () => {
        for (let round = 1; round <= options.maxRounds; round += 1) {
          if (latest.knowledgeStatus === "sufficient") {
            break;
          }

          const queries = pickResearchQueries(latest, question, options.maxQueries).filter(
            (query) => !queriesUsed.includes(query)
          );
          if (queries.length === 0) {
            researchNotes.push(`第 ${round} 轮无可用查询，停止补搜。`);
            break;
          }

          queriesUsed.push(...queries);
          const collected = await collectSources(
            buildResearchTask(question, queries),
            new CappedSearchAdapter(input.searchAdapter, options.maxResultsPerQuery)
          );
          const accepted = selectResearchSources(collected, options.maxSources);
          if (accepted.length === 0) {
            researchNotes.push(`第 ${round} 轮未采集到可用来源。`);
            researchRounds = round;
            continue;
          }

          const facts = extractFactsFromSources(accepted);
          const verificationResults = verifyFacts(facts);
          const review = reviewFactsForIngest({
            facts,
            sources: accepted,
            verificationResults
          });
          input.memory.addMany(accepted, review.accepted);
          knownSources.push(...accepted);
          newSources.push(...accepted);
          newFacts.push(...review.accepted);
          researchRounds = round;
          researchNotes.push(
            `第 ${round} 轮补搜：queries=${queries.length}, sources=${accepted.length}, facts=${facts.length}, ${summarizeReviewReport(review).join(", ")}。`
          );

          latest = await answerMemoryFirst({
            question,
            memory: input.memory,
            sources: knownSources,
            graph: input.graph,
            embedder: input.embedder,
            useSemanticMemory: options.useSemanticMemory,
            memoryQa: options.memoryQa
          });
        }
      })(),
      options.timeoutMs,
      "controlled research"
    );
  } catch (error) {
    researchNotes.push(error instanceof Error ? error.message : String(error));
  }

  const supplementedFromSearch = latest.knownFromMemory.filter(
    (statement) => !beforeStatements.has(normalizeStatement(statement))
  );

  return finalizeAnswer(latest, {
    researchPerformed: researchRounds > 0,
    researchRounds,
    initialKnowledgeStatus: initial.knowledgeStatus,
    queriesUsed,
    newSourceIds: newSources.map((source) => source.id),
    newFactIds: newFacts.map((fact) => fact.id),
    newSources,
    newFacts,
    supplementedFromSearch,
    researchNotes
  });
}

async function answerMemoryFirst(input: {
  question: string;
  memory: WritableMemoryStore;
  sources: SourceDocument[];
  graph?: GraphRetriever;
  embedder?: EmbeddingClient;
  useSemanticMemory: boolean;
  memoryQa?: MemoryQaOptions;
}): Promise<MemoryAnswer> {
  if (input.embedder && input.useSemanticMemory) {
    return answerFromMemorySemantic({
      question: input.question,
      memory: input.memory,
      sources: input.sources,
      graph: input.graph,
      embedder: input.embedder,
      options: input.memoryQa
    });
  }

  return answerFromMemory({
    question: input.question,
    memory: input.memory,
    sources: input.sources,
    graph: input.graph,
    options: input.memoryQa
  });
}

function finalizeAnswer(
  answer: MemoryAnswer,
  meta: Omit<
    ControlledResearchAnswer,
    keyof MemoryAnswer
  >
): ControlledResearchAnswer {
  return {
    ...answer,
    ...meta,
    answer: renderControlledAnswer(answer, meta)
  };
}

function renderControlledAnswer(
  answer: MemoryAnswer,
  meta: Omit<ControlledResearchAnswer, keyof MemoryAnswer>
): string {
  const lines = [
    answer.answer,
    "",
    "【本轮补搜补充】",
    meta.researchPerformed
      ? meta.supplementedFromSearch.length > 0
        ? meta.supplementedFromSearch.map((item, index) => `${index + 1}. ${item}`).join("\n")
        : "已执行补搜并写入记忆，但二次检索未形成新的可陈述结论。"
      : "未执行补搜。",
    "",
    "【补搜元数据】",
    `researchPerformed=${meta.researchPerformed}`,
    `initialKnowledgeStatus=${meta.initialKnowledgeStatus}`,
    `researchRounds=${meta.researchRounds}`,
    `queriesUsed=${meta.queriesUsed.length}`,
    `newSources=${meta.newSourceIds.length}`,
    `newFacts=${meta.newFactIds.length}`,
    ...meta.researchNotes.map((note) => `- ${note}`)
  ];
  return lines.join("\n");
}

function pickResearchQueries(answer: MemoryAnswer, question: string, maxQueries: number): string[] {
  const fromSuggestions = answer.suggestedLearningQueries.filter((query) => query.trim().length > 0);
  const fallback = question.trim().length > 0 ? [question.trim()] : [];
  return uniqueStrings([...fromSuggestions, ...fallback]).slice(0, maxQueries);
}

function selectResearchSources(sources: SourceDocument[], maxSources: number): SourceDocument[] {
  return selectSourcesForLlm(sources, maxSources);
}

function buildResearchTask(question: string, queries: string[]): NewsTask {
  return {
    id: "dw1-controlled-research",
    title: `Controlled research: ${question}`,
    objective: "Supplement memory gaps with capped web evidence",
    queries,
    expectedOutput: "Supplementary sources and facts for memory-first Q&A",
    completionCriteria: ["At least one usable source collected or graceful stop"],
    status: "in_progress"
  };
}

function normalizeOptions(options: ControlledResearchOptions | undefined): Required<
  Pick<
    ControlledResearchOptions,
    "maxRounds" | "maxQueries" | "maxResultsPerQuery" | "maxSources" | "timeoutMs" | "useSemanticMemory"
  >
> & { memoryQa?: MemoryQaOptions } {
  return {
    maxRounds: clampInt(options?.maxRounds ?? 1, 1, HARD_MAX_ROUNDS),
    maxQueries: clampInt(options?.maxQueries ?? 2, 1, HARD_MAX_QUERIES),
    maxResultsPerQuery: clampInt(options?.maxResultsPerQuery ?? 2, 1, HARD_MAX_RESULTS_PER_QUERY),
    maxSources: clampInt(options?.maxSources ?? 4, 1, HARD_MAX_SOURCES),
    timeoutMs: Math.max(1000, options?.timeoutMs ?? 30_000),
    useSemanticMemory: options?.useSemanticMemory ?? true,
    memoryQa: options?.memoryQa
  };
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function normalizeStatement(value: string): string {
  return value.trim().toLowerCase();
}

function uniqueStrings(values: string[]): string[] {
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

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

class CappedSearchAdapter implements SearchAdapter {
  constructor(
    private readonly inner: SearchAdapter,
    private readonly maxResults: number
  ) {}

  async search(query: string): Promise<SearchResult[]> {
    const results = await this.inner.search(query);
    return results.slice(0, this.maxResults);
  }
}
