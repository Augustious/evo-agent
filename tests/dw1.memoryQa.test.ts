import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  InMemoryGraphStore,
  InMemoryRagStore,
  answerFromMemory,
  ingestFactsIntoGraph
} from "../src/dw1/index.js";
import type { ExtractedFact, SourceDocument } from "../src/dw1/index.js";

const sourceFed: SourceDocument = {
  id: "source-fed",
  title: "Federal Reserve holds rates",
  url: "https://www.federalreserve.gov/example",
  sourceName: "Federal Reserve",
  tier: "official",
  fetchedAt: "2026-07-28T00:00:00.000Z",
  summary: "The Federal Reserve held rates and Asian equities moved.",
  text: "The Federal Reserve held rates and Asian equities moved.",
  regionTags: ["US", "Asia"]
};

const factFed: ExtractedFact = {
  id: "fact-fed",
  key: "policy:fed-rates",
  statement: "The Federal Reserve held rates.",
  type: "policy",
  entities: ["Federal Reserve"],
  regionTags: ["US"],
  numericValues: [],
  sourceDocumentId: "source-fed",
  evidence: "The Federal Reserve held rates.",
  confidence: "high",
  extractionMethod: "heuristic"
};

const factAsia: ExtractedFact = {
  id: "fact-asia",
  key: "market:asia-equities",
  statement: "Asian equities moved after the Federal Reserve decision.",
  type: "market_move",
  entities: ["Asian equities", "Federal Reserve"],
  regionTags: ["Asia"],
  numericValues: [],
  sourceDocumentId: "source-fed",
  evidence: "Asian equities moved after the Federal Reserve decision.",
  confidence: "medium",
  extractionMethod: "heuristic"
};

describe("DW-1 memory-first Q&A", () => {
  it("returns a knowledge gap when memory has no relevant chunks", () => {
    const memory = new InMemoryRagStore();
    const answer = answerFromMemory({
      question: "What did the ECB announce today?",
      memory
    });

    assert.equal(answer.knowledgeStatus, "gap");
    assert.equal(answer.confidence, "low");
    assert.equal(answer.retrievedCount, 0);
    assert.equal(answer.knownFromMemory.length, 0);
    assert.ok(answer.knowledgeGaps.length >= 1);
    assert.ok(answer.suggestedLearningQueries.length >= 1);
    assert.match(answer.answer, /已知知识库结论/);
    assert.match(answer.answer, /知识缺口/);
  });

  it("answers from memory facts with source citations", () => {
    const memory = new InMemoryRagStore();
    memory.addMany([sourceFed], [factFed, factAsia]);

    const answer = answerFromMemory({
      question: "Federal Reserve rates Asian equities",
      memory,
      sources: [sourceFed]
    });

    assert.equal(answer.knowledgeStatus, "sufficient");
    assert.ok(answer.confidence === "medium" || answer.confidence === "high");
    assert.ok(answer.retrievedCount >= 2);
    assert.ok(answer.knownFromMemory.some((item) => item.includes("Federal Reserve held rates")));
    assert.equal(answer.knowledgeGaps.length, 0);
    assert.equal(answer.suggestedLearningQueries.length, 0);

    const factCitation = answer.citations.find((citation) => citation.kind === "fact");
    assert.ok(factCitation);
    assert.equal(factCitation?.url, sourceFed.url);
    assert.equal(factCitation?.sourceName, sourceFed.sourceName);
    assert.match(answer.answer, /仅来自当前 RAG 记忆检索/);
  });

  it("marks partial knowledge when only a thin source summary matches", () => {
    const memory = new InMemoryRagStore();
    memory.addSource({
      id: "source-thin",
      title: "Brief FX note",
      url: "https://example.com/fx",
      sourceName: "Example",
      tier: "secondary",
      fetchedAt: "2026-07-28T00:00:00.000Z",
      summary: "Yen weakened slightly.",
      text: "Yen weakened slightly.",
      regionTags: ["Japan"]
    });

    const answer = answerFromMemory({
      question: "Yen weakened",
      memory,
      options: { minScore: 0.1 }
    });

    assert.equal(answer.knowledgeStatus, "partial");
    assert.equal(answer.confidence, "low");
    assert.ok(answer.knownFromMemory.length >= 1);
    assert.ok(answer.knowledgeGaps.length >= 1);
    assert.ok(answer.suggestedLearningQueries.includes("Yen weakened"));
  });

  it("does not invent an answer for an empty question", () => {
    const memory = new InMemoryRagStore();
    memory.addMany([sourceFed], [factFed]);

    const answer = answerFromMemory({
      question: "   ",
      memory
    });

    assert.equal(answer.knowledgeStatus, "gap");
    assert.equal(answer.retrievedCount, 0);
    assert.equal(answer.confidence, "low");
    assert.equal(answer.graphEvidence.length, 0);
  });

  it("includes graph evidence in the answer body when a graph store is provided", () => {
    const memory = new InMemoryRagStore();
    const graph = new InMemoryGraphStore();
    ingestFactsIntoGraph(graph, [factFed, factAsia]);

    const answer = answerFromMemory({
      question: "Federal Reserve Asian equities",
      memory,
      graph,
      sources: [sourceFed]
    });

    assert.ok(answer.graphEvidence.length >= 1);
    assert.match(answer.answer, /图谱证据/);
    assert.match(answer.answer, /Federal Reserve|Asian equities/);
    assert.ok(answer.answer.includes("图谱命中数："));
  });

  it("uses graph hits to soften a pure memory gap into partial", () => {
    const memory = new InMemoryRagStore();
    const graph = new InMemoryGraphStore();
    ingestFactsIntoGraph(graph, [factFed]);

    const answer = answerFromMemory({
      question: "Federal Reserve",
      memory,
      graph
    });

    assert.equal(answer.knowledgeStatus, "partial");
    assert.equal(answer.knownFromMemory.length, 0);
    assert.ok(answer.graphEvidence.length >= 1);
    assert.ok(answer.knowledgeGaps.some((gap) => gap.includes("图谱")));
  });
});
