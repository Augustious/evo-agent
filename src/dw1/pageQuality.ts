import type { SourceDocument } from "./types.js";

export type PageQualityFlag =
  | "short_text"
  | "navigation_noise"
  | "boilerplate_heavy"
  | "weak_summary"
  | "podcast_or_audio"
  | "aggregator_page"
  | "definition_page";

export interface PageQualityAssessment {
  sourceDocumentId: string;
  score: number;
  flags: PageQualityFlag[];
  rationale: string;
}

const NAVIGATION_PATTERNS = [
  /\b(skip to main content|expand sub-menu|back to home|stay connected)\b/i,
  /\b(menu|navigation|breadcrumb|footer|header)\b/i
];

const BOILERPLATE_PATTERNS = [
  /\b(cookie|privacy policy|terms of use|subscribe|sign in|all rights reserved|advertisement)\b/i,
  /\bshare sensitive information|official websites use \.gov\b/i
];

const PODCAST_OR_AUDIO_PATTERNS = [
  /\b(podcast|podtail|spotify|apple podcasts|listen notes|overcast|pocket casts|audioboom|soundcloud)\b/i,
  /\b(episode|listen now|play episode|audio episode)\b/i
];

const AGGREGATOR_HOSTS = ["podtail.com", "listennotes.com", "player.fm", "podcasts.apple.com", "open.spotify.com"];

const DEFINITION_PATTERNS = [
  /\b(what is|what does it mean|definition|define|glossary|encyclopedia|dictionary|meaning of)\b/i,
  /\b(wiki|wikipedia)\b/i
];

const LLM_SKIP_FLAGS: ReadonlySet<PageQualityFlag> = new Set([
  "podcast_or_audio",
  "aggregator_page",
  "definition_page"
]);

export function assessPageQuality(source: SourceDocument): PageQualityAssessment {
  const flags: PageQualityFlag[] = [];
  const text = `${source.title} ${source.summary} ${source.text}`;
  let score = 100;

  if (source.text.trim().length < 500) {
    flags.push("short_text");
    score -= 25;
  }

  if (NAVIGATION_PATTERNS.some((pattern) => pattern.test(text))) {
    flags.push("navigation_noise");
    score -= 25;
  }

  if (BOILERPLATE_PATTERNS.some((pattern) => pattern.test(text))) {
    flags.push("boilerplate_heavy");
    score -= 20;
  }

  if (source.summary.trim().length < 80) {
    flags.push("weak_summary");
    score -= 10;
  }

  if (isPodcastOrAudioSource(source)) {
    flags.push("podcast_or_audio");
    score -= 35;
  }

  if (isAggregatorSource(source)) {
    flags.push("aggregator_page");
    score -= 30;
  }

  if (isDefinitionSource(source)) {
    flags.push("definition_page");
    score -= 30;
  }

  return {
    sourceDocumentId: source.id,
    score: Math.max(0, score),
    flags,
    rationale: flags.length > 0 ? `Detected ${flags.join(", ")}.` : "Readable source text with no major parser quality flags."
  };
}

export function assessSourcesQuality(sources: SourceDocument[]): PageQualityAssessment[] {
  return sources.map(assessPageQuality);
}

export function isPodcastOrAudioSource(source: Pick<SourceDocument, "title" | "url" | "sourceName" | "summary">): boolean {
  const haystack = `${source.title} ${source.sourceName} ${source.url} ${source.summary}`;
  return PODCAST_OR_AUDIO_PATTERNS.some((pattern) => pattern.test(haystack));
}

export function isAggregatorSource(source: Pick<SourceDocument, "url" | "sourceName">): boolean {
  const hostname = safeHostname(source.url);
  return AGGREGATOR_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

export function isDefinitionSource(source: Pick<SourceDocument, "title" | "url" | "sourceName" | "summary">): boolean {
  const haystack = `${source.title} ${source.sourceName} ${source.url} ${source.summary}`;
  return DEFINITION_PATTERNS.some((pattern) => pattern.test(haystack));
}

export function shouldSkipSourceForLlm(assessment: PageQualityAssessment): boolean {
  return assessment.flags.some((flag) => LLM_SKIP_FLAGS.has(flag)) || assessment.score < 55;
}

export function selectSourcesForLlm(sources: SourceDocument[], maxSources: number): SourceDocument[] {
  const limit = Math.max(0, maxSources);
  if (limit === 0 || sources.length === 0) {
    return [];
  }

  const assessed = sources.map((source) => ({
    source,
    assessment: assessPageQuality(source)
  }));
  const preferred = assessed.filter(({ assessment }) => !shouldSkipSourceForLlm(assessment));
  const pool = preferred.length > 0 ? preferred : assessed;
  return pool.slice(0, limit).map(({ source }) => source);
}

function safeHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}
