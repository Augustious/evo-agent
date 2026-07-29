import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  InMemoryGraphStore,
  ingestFactsIntoGraphWithLlm,
  parseGraphExtraction
} from "../src/dw1/index.js";
import type { ExtractedFact, LlmClient } from "../src/dw1/index.js";

const facts: ExtractedFact[] = [
  {
    id: "fact-fed",
    key: "policy:fed",
    statement: "The Federal Reserve held rates and Asian equities moved.",
    type: "policy",
    entities: ["Federal Reserve", "Asian equities"],
    regionTags: ["US", "Asia"],
    numericValues: [],
    sourceDocumentId: "source-fed",
    evidence: "The Federal Reserve held rates and Asian equities moved.",
    confidence: "high",
    extractionMethod: "heuristic"
  }
];

describe("DW-1 LLM graph extraction", () => {
  it("parses structured entity/relation JSON and common aliases", () => {
    const parsed = parseGraphExtraction(`\`\`\`json
{
  "entities": [
    {"name":"Federal Reserve","type":"org","description":"US central bank","confidence":"high"},
    {"name":"Asian equities","entity_type":"instrument","summary":"Regional markets"}
  ],
  "relationships": [
    {"source":"Federal Reserve","target":"Asian equities","relation":"impacts","evidence":"Asian equities moved after the decision.","confidence":"medium"}
  ]
}
\`\`\``);

    assert.equal(parsed.entities.length, 2);
    assert.equal(parsed.entities[0]?.type, "org");
    assert.equal(parsed.entities[1]?.type, "instrument");
    assert.equal(parsed.relations.length, 1);
    assert.equal(parsed.relations[0]?.type, "impacts");
    assert.equal(parsed.relations[0]?.from, "Federal Reserve");
  });

  it("enriches the graph with LLM candidates while keeping heuristic baseline", async () => {
    const store = new InMemoryGraphStore();
    const client: LlmClient = {
      async complete() {
        return JSON.stringify({
          entities: [
            { name: "Federal Reserve", type: "org", description: "US central bank", confidence: "high" },
            { name: "Asian equities", type: "instrument", description: "Regional equity markets", confidence: "medium" }
          ],
          relations: [
            {
              from: "Federal Reserve",
              to: "Asian equities",
              type: "impacts",
              evidence: "Asian equities moved after the Federal Reserve decision.",
              confidence: "medium"
            }
          ]
        });
      }
    };

    const result = await ingestFactsIntoGraphWithLlm(store, facts, client);
    assert.equal(result.method, "mixed");
    assert.ok(result.llmEntityCount >= 2);
    assert.ok(result.llmRelationCount >= 1);
    assert.ok(store.listEntities().some((entity) => entity.name === "Federal Reserve"));
    assert.ok(store.listRelations().some((relation) => relation.type === "impacts"));
  });

  it("falls back to heuristic ingest when LLM output is unusable", async () => {
    const store = new InMemoryGraphStore();
    const client: LlmClient = {
      async complete() {
        return "sorry, I cannot help with that";
      }
    };

    const result = await ingestFactsIntoGraphWithLlm(store, facts, client);
    assert.ok(result.method === "llm_fallback" || result.method === "mixed");
    assert.ok(result.entityCount >= 1);
    assert.equal(result.llmEntityCount >= 0, true);
  });

  it("falls back when the LLM client throws", async () => {
    const store = new InMemoryGraphStore();
    const client: LlmClient = {
      async complete() {
        throw new Error("ollama unavailable");
      }
    };

    const result = await ingestFactsIntoGraphWithLlm(store, facts, client);
    assert.equal(result.method, "llm_fallback");
    assert.ok(result.entityCount >= 1);
    assert.equal(result.llmEntityCount, 0);
  });
});
