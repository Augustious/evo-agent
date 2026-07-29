import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  InMemoryRagStore,
  StaticSearchAdapter,
  answerWithControlledResearch
} from "../src/dw1/index.js";

describe("DW-1 controlled research supplement", () => {
  it("skips search when memory already answers the question", async () => {
    const memory = new InMemoryRagStore();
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
    memory.addFact({
      id: "fact-asia",
      key: "market:asia",
      statement: "Asian equities moved after the Federal Reserve decision.",
      type: "market_move",
      entities: ["Asian equities", "Federal Reserve"],
      regionTags: ["Asia"],
      numericValues: [],
      sourceDocumentId: "source-fed",
      evidence: "Asian equities moved after the Federal Reserve decision.",
      confidence: "medium",
      extractionMethod: "heuristic"
    });

    let searchCalls = 0;
    const adapter = {
      async search(query: string) {
        searchCalls += 1;
        return [
          {
            title: `Should not run ${query}`,
            url: "https://example.com/skip",
            snippet: "unused"
          }
        ];
      }
    };

    const answer = await answerWithControlledResearch({
      question: "Federal Reserve rates Asian equities",
      memory,
      searchAdapter: adapter,
      options: { useSemanticMemory: false }
    });

    assert.equal(answer.researchPerformed, false);
    assert.equal(answer.researchRounds, 0);
    assert.equal(searchCalls, 0);
    assert.equal(answer.initialKnowledgeStatus, "sufficient");
    assert.match(answer.answer, /跳过补搜/);
  });

  it("supplements gap answers with capped search and writes memory", async () => {
    const memory = new InMemoryRagStore();
    const adapter = new StaticSearchAdapter({
      "ECB digital euro": [
        {
          title: "ECB updates digital euro timeline",
          url: "https://www.ecb.europa.eu/press/digital-euro",
          snippet: "The European Central Bank restated its digital euro preparation timeline for markets.",
          sourceName: "European Central Bank",
          rawText:
            "The European Central Bank restated its digital euro preparation timeline for markets. Officials said wholesale settlement pilots remain under review."
        },
        {
          title: "Extra result should be capped",
          url: "https://www.ecb.europa.eu/press/extra",
          snippet: "Extra",
          sourceName: "European Central Bank",
          rawText: "Extra result body that should be cut by maxResultsPerQuery."
        }
      ],
      "ECB digital euro official regulator exchange": [
        {
          title: "ECB digital euro briefing",
          url: "https://www.ecb.europa.eu/press/briefing",
          snippet: "The ECB published a digital euro briefing for banks and payment firms.",
          sourceName: "European Central Bank",
          rawText:
            "The ECB published a digital euro briefing for banks and payment firms. The note emphasized risk controls and phased testing."
        }
      ]
    });

    const answer = await answerWithControlledResearch({
      question: "ECB digital euro",
      memory,
      searchAdapter: adapter,
      options: {
        useSemanticMemory: false,
        maxRounds: 1,
        maxQueries: 2,
        maxResultsPerQuery: 1,
        maxSources: 2
      }
    });

    assert.equal(answer.initialKnowledgeStatus, "gap");
    assert.equal(answer.researchPerformed, true);
    assert.equal(answer.researchRounds, 1);
    assert.ok(answer.queriesUsed.length >= 1);
    assert.ok(answer.newSourceIds.length >= 1);
    assert.ok(answer.newFactIds.length >= 1);
    assert.ok(memory.list().length >= 2);
    assert.ok(answer.newSourceIds.length <= 2);
    assert.match(answer.answer, /本轮补搜补充/);
    assert.notEqual(answer.knowledgeStatus, "gap");
  });

  it("stops gracefully when search returns nothing", async () => {
    const memory = new InMemoryRagStore();
    const adapter = new StaticSearchAdapter({});

    const answer = await answerWithControlledResearch({
      question: "obscure policy event with no coverage",
      memory,
      searchAdapter: adapter,
      options: { useSemanticMemory: false, maxRounds: 1 }
    });

    assert.equal(answer.initialKnowledgeStatus, "gap");
    assert.equal(answer.researchPerformed, true);
    assert.equal(answer.newSourceIds.length, 0);
    assert.equal(answer.knowledgeStatus, "gap");
    assert.ok(answer.researchNotes.some((note) => note.includes("未采集到可用来源")));
  });
});
