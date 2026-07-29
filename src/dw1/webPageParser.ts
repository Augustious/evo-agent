import type { HttpFetch } from "./http.js";
import { defaultHttpFetch } from "./http.js";
import type { SearchAdapter, SearchResult } from "./types.js";

export interface ParsedWebPage {
  url: string;
  title: string;
  text: string;
  publishedAt?: string;
}

export interface WebPageParserOptions {
  fetcher?: HttpFetch;
  maxCharacters?: number;
  userAgent?: string;
}

export async function parseWebPage(url: string, options: WebPageParserOptions = {}): Promise<ParsedWebPage> {
  const fetcher = options.fetcher ?? defaultHttpFetch;
  const response = await fetcher(url, {
    method: "GET",
    headers: {
      "User-Agent": options.userAgent ?? "Evo-Agent-DW1/0.1 (+https://local.agent)"
    }
  });

  if (!response.ok) {
    throw new Error(`Page fetch failed with ${response.status} ${response.statusText}: ${url}`);
  }

  const html = await response.text();
  const title = extractTitle(html) ?? url;
  const publishedAt = extractPublishedAt(html);
  const text = extractReadableText(html, options.maxCharacters ?? 12_000);

  return {
    url,
    title,
    text,
    publishedAt
  };
}

export class PageParsingSearchAdapter implements SearchAdapter {
  constructor(
    private readonly baseAdapter: SearchAdapter,
    private readonly parserOptions: WebPageParserOptions = {}
  ) {}

  async search(query: string): Promise<SearchResult[]> {
    const results = await this.baseAdapter.search(query);
    const enriched: SearchResult[] = [];

    for (const result of results) {
      if (result.rawText && result.rawText.trim().length > 0 && !shouldReplaceRawText(result.rawText)) {
        enriched.push(result);
        continue;
      }

      try {
        const page = await parseWebPage(result.url, this.parserOptions);
        enriched.push({
          ...result,
          title: result.title || page.title,
          publishedAt: result.publishedAt ?? page.publishedAt,
          rawText: page.text
        });
      } catch {
        enriched.push(result);
      }
    }

    return enriched;
  }
}

function shouldReplaceRawText(rawText: string): boolean {
  const normalized = rawText.toLowerCase();
  return (
    normalized.includes("skip to main content") ||
    normalized.includes("official websites use .gov") ||
    normalized.includes("expand sub-menu") ||
    normalized.includes("![") ||
    normalized.includes("](")
  );
}

function extractTitle(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1] ? decodeEntities(normalizeWhitespace(stripTags(match[1]))) : undefined;
}

function extractPublishedAt(html: string): string | undefined {
  const patterns = [
    /<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+name=["']date["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<time[^>]+datetime=["']([^"']+)["'][^>]*>/i
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }

  return undefined;
}

function extractReadableText(html: string, maxCharacters: number): string {
  const withoutNoise = stripNoiseElements(html);

  const bodyMatch = withoutNoise.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch?.[1] ?? withoutNoise;
  const mainContent = selectMainContent(body);
  const text = cleanReadableText(mainContent);
  return text.length > maxCharacters ? `${text.slice(0, maxCharacters - 1)}…` : text;
}

function stripNoiseElements(html: string): string {
  const withoutTags = ["script", "style", "noscript", "svg", "header", "nav", "footer", "aside", "form", "button"].reduce(
    (value, tag) => value.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, "gi"), " "),
    html
  );

  return withoutTags.replace(
    /<([a-z0-9]+)\b[^>]*(?:id|class)=["'][^"']*(?:footer|header|nav|navbar|menu|breadcrumb|social|share|subscribe|connect|banner|skip|utility)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi,
    " "
  );
}

function selectMainContent(body: string): string {
  const candidates = extractMainCandidates(body);
  if (candidates.length === 0) {
    return body;
  }

  return candidates
    .map((candidate) => ({
      html: candidate,
      textLength: cleanReadableText(candidate).length
    }))
    .sort((left, right) => right.textLength - left.textLength)[0]?.html ?? body;
}

function extractMainCandidates(body: string): string[] {
  const candidates: string[] = [];
  const patterns = [
    /<article\b[^>]*>([\s\S]*?)<\/article>/gi,
    /<main\b[^>]*>([\s\S]*?)<\/main>/gi,
    /<([a-z0-9]+)\b[^>]*role=["']main["'][^>]*>([\s\S]*?)<\/\1>/gi,
    /<([a-z0-9]+)\b[^>]*(?:id|class)=["'][^"']*(?:content|article|story|post|entry|main)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/gi
  ];

  for (const pattern of patterns) {
    for (const match of body.matchAll(pattern)) {
      const content = match[2] ?? match[1];
      if (content && cleanReadableText(content).length > 120) {
        candidates.push(content);
      }
    }
  }

  return candidates;
}

function cleanReadableText(value: string): string {
  return removeBoilerplatePhrases(cleanMarkdownNoise(decodeEntities(normalizeWhitespace(stripTags(value)))));
}

function stripTags(value: string): string {
  return value.replace(/<[^>]+>/g, " ");
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cleanMarkdownNoise(text: string): string {
  return text
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/[#*_`>]+/g, " ");
}

function removeBoilerplatePhrases(text: string): string {
  return text
    .replace(/\bAn official website of the United States Government\b/gi, " ")
    .replace(/\bSkip to main content\b/gi, " ")
    .replace(/\bOfficial websites use \.gov\b/gi, " ")
    .replace(/\bA \.gov website belongs to an official government organization in the United States\.?/gi, " ")
    .replace(/\bSecure \.gov websites use HTTPS\b/gi, " ")
    .replace(/\bA lock\s*\([^)]*\)\s*or https:\/\/ means you've safely connected to the \.gov website\.?/gi, " ")
    .replace(/\bShare sensitive information only on official, secure websites\.?/gi, " ")
    .replace(/\bFederal Reserve (?:Facebook|Instagram|YouTube|Flickr|LinkedIn|Twitter|X) Page\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
