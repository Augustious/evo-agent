import {
  assessPageQuality,
  isAggregatorSource,
  isDefinitionSource,
  isPodcastOrAudioSource
} from "./pageQuality.js";
import type { NewsTask, SearchAdapter, SearchResult, SourceDocument, SourceTier } from "./types.js";

const SOURCE_PATTERNS: Array<{ tier: SourceTier; patterns: RegExp[] }> = [
  { tier: "official", patterns: [/\.gov\b/i, /ministry/i, /treasury/i, /finance ministry/i] },
  { tier: "regulator", patterns: [/central bank/i, /federalreserve/i, /federal reserve/i, /ecb\b/i, /sec\b/i, /regulator/i] },
  { tier: "exchange", patterns: [/exchange/i, /nasdaq/i, /nyse/i, /hkex/i, /lse\b/i] },
  { tier: "wire", patterns: [/reuters/i, /associated press/i, /\bap news\b/i, /bloomberg/i] },
  { tier: "financial_media", patterns: [/financial times/i, /wsj/i, /cnbc/i, /marketwatch/i, /caixin/i] },
  { tier: "research", patterns: [/\.edu\b/i, /research/i, /institute/i, /think tank/i, /working paper/i] },
  { tier: "social", patterns: [/twitter/i, /x\.com/i, /reddit/i, /weibo/i] }
];

const REGION_PATTERNS: Array<{ tag: string; pattern: RegExp }> = [
  { tag: "US", pattern: /\b(us|u\.s\.|united states|federal reserve|washington)\b/i },
  { tag: "CN", pattern: /\b(china|beijing|pboc|people's bank of china|中国|央行)\b/i },
  { tag: "EU", pattern: /\b(eu|europe|eurozone|ecb|brussels)\b/i },
  { tag: "JP", pattern: /\b(japan|tokyo|boj|bank of japan)\b/i },
  { tag: "UK", pattern: /\b(uk|britain|london|bank of england)\b/i }
];

export class StaticSearchAdapter implements SearchAdapter {
  private readonly resultsByQuery: ReadonlyMap<string, SearchResult[]>;

  constructor(resultsByQuery: Record<string, SearchResult[]>) {
    this.resultsByQuery = new Map(Object.entries(resultsByQuery));
  }

  async search(query: string): Promise<SearchResult[]> {
    return this.resultsByQuery.get(query) ?? [];
  }
}

export function classifySource(result: SearchResult): SourceTier {
  if (isSocialUrl(result.url)) {
    return "social";
  }

  const haystack = `${result.sourceName ?? ""} ${safeHostname(result.url)} ${result.url}`;
  const match = SOURCE_PATTERNS.find(({ patterns }) => patterns.some((pattern) => pattern.test(haystack)));
  return match?.tier ?? "unknown";
}

export function extractRegionTags(text: string): string[] {
  return REGION_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ tag }) => tag);
}

export function summarizeText(text: string, maxLength = 320): string {
  const normalized = cleanMarkdownNoise(text).replace(/\s+/g, " ").trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 1)}…`;
}

export async function collectSources(task: NewsTask, adapter: SearchAdapter): Promise<SourceDocument[]> {
  const fetchedAt = new Date().toISOString();
  const seenUrls = new Set<string>();
  const documents: SourceDocument[] = [];

  for (const query of task.queries) {
    const results = await adapter.search(query);

    for (const result of results) {
      const normalizedUrl = normalizeUrl(result.url);
      if (seenUrls.has(normalizedUrl)) {
        continue;
      }

      seenUrls.add(normalizedUrl);
      const text = result.rawText ?? `${result.title}. ${result.snippet}`;
      const sourceName = result.sourceName ?? deriveSourceName(result.url);

      documents.push({
        id: createStableId("source", normalizedUrl),
        title: result.title,
        url: result.url,
        sourceName,
        tier: classifySource({ ...result, sourceName }),
        publishedAt: result.publishedAt,
        fetchedAt,
        summary: summarizeText(text),
        text,
        regionTags: extractRegionTags(`${result.title} ${result.snippet} ${text}`)
      });
    }
  }

  return documents.sort((left, right) => sourceRank(right, task) - sourceRank(left, task));
}

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    parsed.searchParams.sort();
    return parsed.toString();
  } catch {
    return url.trim().toLowerCase();
  }
}

function deriveSourceName(url: string): string {
  try {
    return extractHostname(url);
  } catch {
    return "unknown";
  }
}

function extractHostname(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

function safeHostname(url: string): string {
  try {
    return extractHostname(url);
  } catch {
    return "";
  }
}

function isSocialUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return ["facebook.com", "x.com", "twitter.com", "reddit.com", "weibo.com", "youtube.com", "youtu.be"].some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

function cleanMarkdownNoise(text: string): string {
  return text
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/[#*_`>]+/g, " ");
}

function tierRank(tier: SourceTier): number {
  const order: SourceTier[] = [
    "official",
    "regulator",
    "exchange",
    "wire",
    "financial_media",
    "research",
    "secondary",
    "social",
    "unknown"
  ];
  return order.indexOf(tier);
}

function sourceRank(source: SourceDocument, task: NewsTask): number {
  const trustScore = Math.max(0, 9 - tierRank(source.tier)) * 2;
  const freshnessScore = temporalScore(source, task);
  const qualityScore = assessPageQuality(source).score / 10;
  const taskTokens = tokenize(`${task.title} ${task.objective} ${task.queries.join(" ")}`);
  const titleTokens = tokenize(source.title);
  const bodyTokens = tokenize(`${source.summary} ${source.sourceName} ${source.url}`);
  let relevanceScore = 0;

  for (const token of taskTokens) {
    if (titleTokens.has(token)) {
      relevanceScore += 2;
    } else if (bodyTokens.has(token)) {
      relevanceScore += 1;
    }
  }

  return trustScore + freshnessScore + relevanceScore + qualityScore;
}

function temporalScore(source: SourceDocument, task: NewsTask): number {
  const taskText = `${task.title} ${task.objective} ${task.queries.join(" ")}`.toLowerCase();
  const sourceText = `${source.title} ${source.summary} ${source.url}`.toLowerCase();
  const expectsRecent = /\b(latest|current|today|breaking|recent|近期|最新)\b/i.test(taskText);
  let score = 0;

  if (expectsRecent) {
    score -= source.publishedAt ? 0 : 1;
  }

  if (source.publishedAt) {
    const publishedAt = Date.parse(source.publishedAt);
    if (Number.isFinite(publishedAt)) {
      const ageDays = (Date.now() - publishedAt) / 86_400_000;
      if (ageDays >= 0 && ageDays <= 45) {
        score += 8;
      } else if (ageDays > 45 && ageDays <= 370) {
        score += 4;
      } else if (expectsRecent && ageDays > 370) {
        score -= 4;
      }
    }
  }

  if (expectsRecent && /\b(history|historical|archive|archives|retrospective|timeline|1997|1998|2007|2008)\b/i.test(sourceText)) {
    score -= 8;
  }

  if (expectsRecent && /\b(home|homepage|overview|index|about us|about the)\b/i.test(source.title)) {
    score -= 6;
  }

  if (expectsRecent && isRootHomePage(source.url)) {
    score -= 12;
  }

  if (source.tier === "social") {
    score -= 18;
  }

  if (isPodcastOrAudioSource(source)) {
    score -= 16;
  }

  if (isAggregatorSource(source)) {
    score -= 14;
  }

  if (isDefinitionSource(source)) {
    score -= 14;
  }

  return score;
}

function isRootHomePage(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.pathname === "/" || parsed.pathname === "";
  } catch {
    return false;
  }
}

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 3)
  );
}

function createStableId(prefix: string, value: string): string {
  const hash = Array.from(value).reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) >>> 0, 0);
  return `${prefix}-${hash.toString(16)}`;
}
