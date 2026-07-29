import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DeterministicLocalEmbeddingAdapter,
  InMemoryRagStore,
  OllamaEmbeddingAdapter,
  answerFromMemorySemantic,
  cosineSimilarity
} from "../src/dw1/index.js";

describe("DW-1 lightweight vector retrieval", () => {
  it("produces deterministic local embeddings with stable cosine similarity", async () => {
    const embedder = new DeterministicLocalEmbeddingAdapter({ dimensions: 128 });
    const [leftA, leftB, right] = await embedder.embed([
      "Federal Reserve held interest rates",
      "Federal Reserve held interest rates",
      "unrelated cricket tournament scores"
    ]);

    assert.ok(leftA);
    assert.ok(leftB);
    assert.ok(right);
    assert.equal(leftA.length, 128);
    assert.ok(cosineSimilarity(leftA, leftB) > 0.99);
    assert.ok(cosineSimilarity(leftA, right) < cosineSimilarity(leftA, leftB));
  });

  it("hybrid retrieval ranks semantically related facts above weak keyword-only noise", async () => {
    const memory = new InMemoryRagStore();
    memory.addFact({
      id: "fact-policy",
      key: "policy:fed",
      statement: "The central bank kept the policy rate unchanged.",
      type: "policy",
      entities: ["central bank"],
      regionTags: ["US"],
      numericValues: [],
      sourceDocumentId: "source-1",
      evidence: "The central bank kept the policy rate unchanged.",
      confidence: "high",
      extractionMethod: "heuristic"
    });
    memory.addFact({
      id: "fact-noise",
      key: "market:noise",
      statement: "Commodity traders watched warehouse inventories.",
      type: "market_move",
      entities: ["commodity"],
      regionTags: ["Global"],
      numericValues: [],
      sourceDocumentId: "source-2",
      evidence: "Commodity traders watched warehouse inventories.",
      confidence: "low",
      extractionMethod: "heuristic"
    });

    // Controllable embedder: paraphrase query and policy fact share one vector direction.
    const embedder = {
      async embed(texts: string[]) {
        return texts.map((text) => {
          const normalized = text.toLowerCase();
          if (
            normalized.includes("federal reserve interest rates") ||
            normalized.includes("central bank kept the policy rate")
          ) {
            return [1, 0, 0];
          }
          return [0, 1, 0];
        });
      }
    };

    const query = "Federal Reserve interest rates";
    const keywordHits = memory.retrieve(query, 2, { mode: "keyword" });
    const hybridHits = await memory.retrieveSemantic(query, embedder, 2, { mode: "hybrid" });

    assert.equal(keywordHits.length, 0, "keyword path should miss paraphrase-only query");
    assert.ok(hybridHits.length > 0);
    assert.equal(hybridHits[0]?.chunk.factId, "fact-policy");
    assert.ok((hybridHits[0]?.vectorScore ?? 0) > 0.9);
  });

  it("persists embeddings through upsert when text is unchanged", async () => {
    const memory = new InMemoryRagStore();
    memory.addFact({
      id: "fact-persist",
      key: "policy:persist",
      statement: "The Federal Reserve held rates.",
      type: "policy",
      entities: ["Federal Reserve"],
      regionTags: ["US"],
      numericValues: [],
      sourceDocumentId: "source-persist",
      evidence: "The Federal Reserve held rates.",
      confidence: "medium",
      extractionMethod: "heuristic"
    });

    const embedder = new DeterministicLocalEmbeddingAdapter();
    const embeddedCount = await memory.ensureEmbeddings(embedder);
    assert.equal(embeddedCount, 1);

    memory.addFact({
      id: "fact-persist",
      key: "policy:persist",
      statement: "The Federal Reserve held rates.",
      type: "policy",
      entities: ["Federal Reserve"],
      regionTags: ["US"],
      numericValues: [],
      sourceDocumentId: "source-persist",
      evidence: "The Federal Reserve held rates.",
      confidence: "medium",
      extractionMethod: "heuristic"
    });

    const secondPass = await memory.ensureEmbeddings(embedder);
    assert.equal(secondPass, 0);
    assert.ok((memory.list()[0]?.embedding?.length ?? 0) > 0);
  });

  it("answerFromMemorySemantic uses hybrid retrieval citations", async () => {
    const memory = new InMemoryRagStore();
    memory.addFact({
      id: "fact-asia",
      key: "market:asia",
      statement: "Asian equities moved after the rate decision.",
      type: "market_move",
      entities: ["Asian equities"],
      regionTags: ["Asia"],
      numericValues: [],
      sourceDocumentId: "source-asia",
      evidence: "Asian equities moved after the rate decision.",
      confidence: "medium",
      extractionMethod: "heuristic"
    });
    memory.addFact({
      id: "fact-fed",
      key: "policy:fed",
      statement: "The Federal Reserve held rates.",
      type: "policy",
      entities: ["Federal Reserve"],
      regionTags: ["US"],
      numericValues: [],
      sourceDocumentId: "source-fed",
      evidence: "The Federal Reserve held rates.",
      confidence: "high",
      extractionMethod: "heuristic"
    });

    const answer = await answerFromMemorySemantic({
      question: "Federal Reserve Asian equities",
      memory,
      embedder: new DeterministicLocalEmbeddingAdapter()
    });

    assert.ok(answer.retrievedCount >= 1);
    assert.ok(answer.citations.length >= 1);
    assert.notEqual(answer.knowledgeStatus, "gap");
  });

  it("maps Ollama embed responses through an injected fetcher", async () => {
    const adapter = new OllamaEmbeddingAdapter({
      model: "nomic-embed-text",
      fetcher: async () =>
        new Response(
          JSON.stringify({
            embeddings: [
              [0.1, 0.2, 0.3],
              [0.4, 0.5, 0.6]
            ]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    });

    const vectors = await adapter.embed(["one", "two"]);
    assert.deepEqual(vectors, [
      [0.1, 0.2, 0.3],
      [0.4, 0.5, 0.6]
    ]);
  });
});
