import type { HttpFetch } from "./http.js";
import { defaultHttpFetch } from "./http.js";

export interface EmbeddingClient {
  embed(texts: string[]): Promise<number[][]>;
}

export interface EmbeddingAdapterOptions {
  baseUrl?: string;
  fetcher?: HttpFetch;
  model?: string;
  dimensions?: number;
}

/**
 * Deterministic local embedding for tests and offline fallback.
 * Hash-bags tokens into a fixed-dimension vector and L2-normalizes.
 */
export class DeterministicLocalEmbeddingAdapter implements EmbeddingClient {
  private readonly dimensions: number;

  constructor(options: Pick<EmbeddingAdapterOptions, "dimensions"> = {}) {
    this.dimensions = options.dimensions ?? 256;
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => embedTextLocally(text, this.dimensions));
  }
}

export class OllamaEmbeddingAdapter implements EmbeddingClient {
  private readonly baseUrl: string;
  private readonly fetcher: HttpFetch;
  private readonly model: string;

  constructor(options: EmbeddingAdapterOptions = {}) {
    this.baseUrl = trimTrailingSlash(options.baseUrl ?? process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434");
    this.fetcher = options.fetcher ?? defaultHttpFetch;
    this.model = options.model ?? process.env.DW1_EMBEDDING_MODEL ?? "nomic-embed-text";
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const response = await this.fetcher(`${this.baseUrl}/api/embed`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.model,
        input: texts
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama embed failed with ${response.status} ${response.statusText}`);
    }

    const payload = asRecord(await response.json());
    const embeddings = payload.embeddings;
    if (!Array.isArray(embeddings)) {
      throw new Error("Ollama embed response missing embeddings array");
    }

    return embeddings.map((item) => asNumberArray(item));
  }
}

export class OpenAiCompatibleEmbeddingAdapter implements EmbeddingClient {
  private readonly baseUrl: string;
  private readonly fetcher: HttpFetch;
  private readonly model: string;
  private readonly apiKey?: string;

  constructor(options: EmbeddingAdapterOptions & { apiKey?: string } = {}) {
    this.baseUrl = trimTrailingSlash(
      options.baseUrl ?? process.env.DW1_EMBEDDING_BASE_URL ?? process.env.OPENAI_BASE_URL ?? "http://127.0.0.1:8000/v1"
    );
    this.fetcher = options.fetcher ?? defaultHttpFetch;
    this.model = options.model ?? process.env.DW1_EMBEDDING_MODEL ?? "text-embedding-3-small";
    this.apiKey = options.apiKey ?? process.env.DW1_EMBEDDING_API_KEY ?? process.env.OPENAI_API_KEY;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const response = await this.fetcher(`${this.baseUrl}/embeddings`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: this.model,
        input: texts
      })
    });

    if (!response.ok) {
      throw new Error(`OpenAI-compatible embed failed with ${response.status} ${response.statusText}`);
    }

    const payload = asRecord(await response.json());
    const data = Array.isArray(payload.data) ? payload.data : [];
    return data
      .map((item) => asRecord(item))
      .sort((left, right) => (asNumber(left.index) ?? 0) - (asNumber(right.index) ?? 0))
      .map((item) => asNumberArray(item.embedding));
  }
}

/**
 * Default: local deterministic embeddings (offline-safe).
 * Set DW1_EMBEDDING_PROVIDER=ollama|openai to use remote/local model servers.
 */
export function createEmbeddingClientFromEnv(env: NodeJS.ProcessEnv = process.env): EmbeddingClient {
  const provider = (env.DW1_EMBEDDING_PROVIDER ?? "local").toLowerCase();

  if (provider === "openai") {
    return new OpenAiCompatibleEmbeddingAdapter({
      baseUrl: env.DW1_EMBEDDING_BASE_URL ?? env.OPENAI_BASE_URL,
      apiKey: env.DW1_EMBEDDING_API_KEY ?? env.OPENAI_API_KEY,
      model: env.DW1_EMBEDDING_MODEL
    });
  }

  if (provider === "ollama") {
    return new OllamaEmbeddingAdapter({
      baseUrl: env.OLLAMA_HOST,
      model: env.DW1_EMBEDDING_MODEL
    });
  }

  return new DeterministicLocalEmbeddingAdapter();
}

export function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length === 0 || right.length === 0 || left.length !== right.length) {
    return 0;
  }

  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const leftValue = left[index] ?? 0;
    const rightValue = right[index] ?? 0;
    dot += leftValue * rightValue;
    leftNorm += leftValue * leftValue;
    rightNorm += rightValue * rightValue;
  }

  if (leftNorm === 0 || rightNorm === 0) {
    return 0;
  }

  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export function embedTextLocally(text: string, dimensions = 256): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = tokenize(text);
  if (tokens.size === 0) {
    return vector;
  }

  for (const token of tokens) {
    const bucket = hashToken(token) % dimensions;
    vector[bucket] = (vector[bucket] ?? 0) + 1;
    const neighbor = (bucket + 1) % dimensions;
    vector[neighbor] = (vector[neighbor] ?? 0) + 0.25;
  }

  return l2Normalize(vector);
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

function hashToken(token: string): number {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function l2Normalize(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) {
    norm += value * value;
  }
  if (norm === 0) {
    return vector;
  }
  const scale = 1 / Math.sqrt(norm);
  return vector.map((value) => value * scale);
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function asNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => (typeof item === "number" && Number.isFinite(item) ? item : 0));
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
