import type { HttpFetch } from "./http.js";
import { defaultHttpFetch } from "./http.js";
import type { SearchAdapter, SearchResult } from "./types.js";

export interface SearchAdapterOptions {
  fetcher?: HttpFetch;
  maxResults?: number;
}

export class TavilySearchAdapter implements SearchAdapter {
  private readonly fetcher: HttpFetch;
  private readonly maxResults: number;

  constructor(
    private readonly apiKey: string,
    options: SearchAdapterOptions = {}
  ) {
    this.fetcher = options.fetcher ?? defaultHttpFetch;
    this.maxResults = options.maxResults ?? 8;
  }

  async search(query: string): Promise<SearchResult[]> {
    const response = await this.fetcher("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        api_key: this.apiKey,
        query,
        max_results: this.maxResults,
        include_raw_content: true
      })
    });

    await assertOk(response.status, response.statusText, response.ok, "Tavily");
    const payload = await response.json();
    return parseTavilyResults(payload);
  }
}

export class SerperSearchAdapter implements SearchAdapter {
  private readonly fetcher: HttpFetch;
  private readonly maxResults: number;

  constructor(
    private readonly apiKey: string,
    options: SearchAdapterOptions = {}
  ) {
    this.fetcher = options.fetcher ?? defaultHttpFetch;
    this.maxResults = options.maxResults ?? 8;
  }

  async search(query: string): Promise<SearchResult[]> {
    const response = await this.fetcher("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": this.apiKey
      },
      body: JSON.stringify({
        q: query,
        num: this.maxResults
      })
    });

    await assertOk(response.status, response.statusText, response.ok, "Serper");
    const payload = await response.json();
    return parseSerperResults(payload);
  }
}

export function createSearchAdapterFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  options: SearchAdapterOptions = {}
): SearchAdapter {
  const tavilyKey = env.TAVILY_API_KEY;
  if (tavilyKey) {
    return new TavilySearchAdapter(tavilyKey, options);
  }

  const serperKey = env.SERPER_API_KEY;
  if (serperKey) {
    return new SerperSearchAdapter(serperKey, options);
  }

  throw new Error("Missing search API key. Set TAVILY_API_KEY or SERPER_API_KEY.");
}

function parseTavilyResults(payload: unknown): SearchResult[] {
  const root = asRecord(payload);
  const results = asRecordArray(root.results);

  return results.map((item) => ({
    title: asString(item.title, "Untitled"),
    url: asString(item.url, ""),
    snippet: asString(item.content, ""),
    publishedAt: asOptionalString(item.published_date),
    sourceName: asOptionalString(item.source),
    rawText: asOptionalString(item.raw_content)
  }));
}

function parseSerperResults(payload: unknown): SearchResult[] {
  const root = asRecord(payload);
  const results = asRecordArray(root.organic);

  return results.map((item) => ({
    title: asString(item.title, "Untitled"),
    url: asString(item.link, ""),
    snippet: asString(item.snippet, ""),
    publishedAt: asOptionalString(item.date),
    sourceName: asOptionalString(item.source)
  }));
}

async function assertOk(status: number, statusText: string, ok: boolean, provider: string): Promise<void> {
  if (!ok) {
    throw new Error(`${provider} search failed with ${status} ${statusText}`);
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asRecordArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.map(asRecord) : [];
}

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
