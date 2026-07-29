import type { SourceDocument } from "./types.js";

export interface ContextDistillationOptions {
  focus?: string;
  maxCharacters?: number;
  maxSentences?: number;
}

const FINANCE_KEYWORDS = new Set([
  "bank",
  "banks",
  "central",
  "rate",
  "rates",
  "inflation",
  "market",
  "markets",
  "shares",
  "stocks",
  "bond",
  "bonds",
  "yield",
  "currency",
  "oil",
  "gold",
  "policy",
  "trade",
  "gdp",
  "manufacturing",
  "energy",
  "reserve",
  "requirement"
]);

export function distillSourceForContext(source: SourceDocument, options: ContextDistillationOptions = {}): string {
  const maxCharacters = options.maxCharacters ?? 1_400;
  const maxSentences = options.maxSentences ?? 8;
  const focusTokens = tokenize(`${options.focus ?? ""} ${source.title}`);
  const sentences = splitSentences(source.text);
  const selectedSentences = sentences
    .map((sentence, index) => ({
      sentence,
      index,
      score: scoreSentence(sentence, focusTokens)
    }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, maxSentences)
    .sort((left, right) => left.index - right.index)
    .map((item) => item.sentence);

  const evidence = selectedSentences.length > 0 ? selectedSentences.join(" ") : source.summary;
  const distilled = [
    `Title: ${source.title}`,
    `Source: ${source.sourceName}`,
    `Tier: ${source.tier}`,
    `URL: ${source.url}`,
    `Summary: ${source.summary}`,
    `Evidence: ${evidence}`
  ].join("\n");

  return distilled.length > maxCharacters ? `${distilled.slice(0, maxCharacters - 1)}…` : distilled;
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?。！？])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 24 && !isBoilerplate(sentence));
}

function scoreSentence(sentence: string, focusTokens: Set<string>): number {
  const sentenceTokens = tokenize(sentence);
  let score = 0;

  for (const token of focusTokens) {
    if (sentenceTokens.has(token)) {
      score += 2;
    }
  }

  for (const token of sentenceTokens) {
    if (FINANCE_KEYWORDS.has(token)) {
      score += 1;
    }
  }

  if (/\d/.test(sentence)) {
    score += 2;
  }
  if (/\b(20\d{2}|19\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(sentence)) {
    score += 1;
  }

  return score;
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

function isBoilerplate(sentence: string): boolean {
  return /\b(cookie|privacy policy|terms of use|subscribe|sign in|all rights reserved|advertisement)\b/i.test(sentence);
}
