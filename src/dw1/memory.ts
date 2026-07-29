import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { cosineSimilarity, type EmbeddingClient } from "./embeddings.js";
import type {
  ExtractedFact,
  MemoryChunk,
  MemoryRetrieveOptions,
  RetrievedMemory,
  SourceDocument
} from "./types.js";

export class InMemoryRagStore {
  protected readonly chunks: MemoryChunk[];

  constructor(initialChunks: MemoryChunk[] = []) {
    this.chunks = [...initialChunks];
  }

  addSource(source: SourceDocument): MemoryChunk {
    const chunk: MemoryChunk = {
      id: `memory-${source.id}`,
      text: `${source.title}\n${source.summary}`,
      sourceDocumentId: source.id,
      tags: ["source", source.tier, ...source.regionTags],
      createdAt: new Date().toISOString()
    };
    this.upsert(chunk);
    return chunk;
  }

  addFact(fact: ExtractedFact): MemoryChunk {
    const chunk: MemoryChunk = {
      id: `memory-${fact.id}`,
      text: fact.statement,
      sourceDocumentId: fact.sourceDocumentId,
      factId: fact.id,
      tags: ["fact", fact.type, fact.confidence, ...fact.entities, ...fact.regionTags],
      createdAt: new Date().toISOString()
    };
    this.upsert(chunk);
    return chunk;
  }

  addMany(sources: SourceDocument[], facts: ExtractedFact[]): void {
    sources.forEach((source) => this.addSource(source));
    facts.forEach((fact) => this.addFact(fact));
  }

  /**
   * Keyword retrieval by default. Pass `queryEmbedding` + mode `hybrid`/`vector`
   * for dense or hybrid ranking. Chunks without embeddings fall back to keyword score.
   */
  retrieve(query: string, limit = 5, options: MemoryRetrieveOptions = {}): RetrievedMemory[] {
    const mode = options.mode ?? (options.queryEmbedding ? "hybrid" : "keyword");
    const keywordWeight = options.keywordWeight ?? (mode === "vector" ? 0 : 0.4);
    const vectorWeight = options.vectorWeight ?? (mode === "keyword" ? 0 : 0.6);
    const minScore = options.minScore ?? 0;
    const queryTokens = tokenize(query);
    const queryEmbedding = options.queryEmbedding;

    return this.chunks
      .map((chunk) => scoreRetrievedChunk(chunk, queryTokens, queryEmbedding, mode, keywordWeight, vectorWeight))
      .filter((result) => result.score > minScore)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  }

  /**
   * Embed missing chunk vectors, then retrieve with hybrid ranking.
   */
  async retrieveSemantic(
    query: string,
    embedder: EmbeddingClient,
    limit = 5,
    options: Omit<MemoryRetrieveOptions, "queryEmbedding"> = {}
  ): Promise<RetrievedMemory[]> {
    await this.ensureEmbeddings(embedder);
    const [queryEmbedding] = await embedder.embed([query]);
    return this.retrieve(query, limit, {
      ...options,
      mode: options.mode ?? "hybrid",
      queryEmbedding
    });
  }

  /**
   * Generate and store embeddings for chunks that do not yet have one.
   * Returns the number of newly embedded chunks.
   */
  async ensureEmbeddings(embedder: EmbeddingClient): Promise<number> {
    const pending = this.chunks.filter((chunk) => !chunk.embedding || chunk.embedding.length === 0);
    if (pending.length === 0) {
      return 0;
    }

    const vectors = await embedder.embed(pending.map((chunk) => chunk.text));
    pending.forEach((chunk, index) => {
      chunk.embedding = vectors[index] ?? [];
    });
    return pending.length;
  }

  list(): MemoryChunk[] {
    return [...this.chunks];
  }

  private upsert(chunk: MemoryChunk): void {
    const index = this.chunks.findIndex((existing) => existing.id === chunk.id);
    if (index >= 0) {
      const previous = this.chunks[index];
      // Preserve embedding when text is unchanged; re-embed otherwise on next ensureEmbeddings.
      if (previous && previous.text === chunk.text && previous.embedding) {
        chunk.embedding = previous.embedding;
      }
      this.chunks[index] = chunk;
      return;
    }

    this.chunks.push(chunk);
  }
}

export class FileRagStore extends InMemoryRagStore {
  private constructor(private readonly filePath: string, initialChunks: MemoryChunk[]) {
    super(initialChunks);
  }

  static async open(filePath: string): Promise<FileRagStore> {
    const chunks = await readMemoryFile(filePath);
    return new FileRagStore(filePath, chunks);
  }

  async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(this.list(), null, 2)}\n`, "utf8");
  }
}

function scoreRetrievedChunk(
  chunk: MemoryChunk,
  queryTokens: Set<string>,
  queryEmbedding: number[] | undefined,
  mode: NonNullable<MemoryRetrieveOptions["mode"]>,
  keywordWeight: number,
  vectorWeight: number
): RetrievedMemory {
  const keywordScore = scoreChunk(queryTokens, chunk);
  const vectorScore =
    queryEmbedding && chunk.embedding && chunk.embedding.length > 0
      ? clamp01(cosineSimilarity(queryEmbedding, chunk.embedding))
      : 0;

  let score = 0;
  if (mode === "keyword") {
    score = keywordScore;
  } else if (mode === "vector") {
    score = vectorScore > 0 ? vectorScore : keywordScore * 0.25;
  } else {
    const hasVector = vectorScore > 0;
    if (!hasVector) {
      score = keywordScore;
    } else {
      const weightSum = keywordWeight + vectorWeight;
      score = weightSum === 0 ? 0 : (keywordWeight * keywordScore + vectorWeight * vectorScore) / weightSum;
    }
  }

  return {
    chunk,
    score,
    keywordScore,
    vectorScore
  };
}

function clamp01(value: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

async function readMemoryFile(filePath: string): Promise<MemoryChunk[]> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isMemoryChunk);
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

function isMemoryChunk(value: unknown): value is MemoryChunk {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  const embeddingOk =
    record.embedding === undefined ||
    (Array.isArray(record.embedding) && record.embedding.every((item) => typeof item === "number"));

  return (
    typeof record.id === "string" &&
    typeof record.text === "string" &&
    Array.isArray(record.tags) &&
    record.tags.every((tag) => typeof tag === "string") &&
    typeof record.createdAt === "string" &&
    embeddingOk
  );
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function scoreChunk(queryTokens: Set<string>, chunk: MemoryChunk): number {
  const chunkTokens = tokenize(`${chunk.text} ${chunk.tags.join(" ")}`);
  let score = 0;

  for (const token of queryTokens) {
    if (chunkTokens.has(token)) {
      score += 1;
    }
  }

  return queryTokens.size === 0 ? 0 : score / queryTokens.size;
}

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 1)
  );
}
