import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HttpFetch, HttpResponse, LlmClient } from "../src/dw1/index.js";
import {
  analyzeSourceWithLlm,
  combineHeuristicAndLlmFacts,
  extractFactsFromSourceWithLlm,
  extractFactsFromSourcesWithLlm,
  OllamaChatAdapter,
  OpenAiCompatibleChatAdapter,
  parseSourceAnalysis
} from "../src/dw1/index.js";

describe("DW-1 LLM adapters", () => {
  it("maps Ollama chat responses to text", async () => {
    const adapter = new OllamaChatAdapter({
      model: "batiai/gemma4-26b:iq4",
      fetcher: jsonFetch({
        message: {
          content: "{\"summary\":\"ok\",\"keyFacts\":[\"fact\"],\"riskNotes\":[]}"
        }
      })
    });
    const content = await adapter.complete({
      json: true,
      messages: [{ role: "user", content: "Summarize" }]
    });

    assert.match(content, /summary/);
  });

  it("falls back to Ollama thinking text when content is empty", async () => {
    const adapter = new OllamaChatAdapter({
      model: "batiai/gemma4-26b:iq4",
      fetcher: jsonFetch({
        message: {
          content: "",
          thinking: "{\"summary\":\"from thinking\",\"keyFacts\":[\"fact\"],\"riskNotes\":[]}"
        }
      })
    });
    const content = await adapter.complete({
      json: true,
      messages: [{ role: "user", content: "Summarize" }]
    });

    assert.match(content, /from thinking/);
  });

  it("maps OpenAI-compatible chat responses to text", async () => {
    const adapter = new OpenAiCompatibleChatAdapter({
      baseUrl: "http://localhost:8000/v1",
      model: "batiai/gemma4-26b:iq4",
      fetcher: jsonFetch({
        choices: [
          {
            message: {
              content: "{\"summary\":\"ok\",\"keyFacts\":[\"fact\"],\"riskNotes\":[\"risk\"]}"
            }
          }
        ]
      })
    });
    const content = await adapter.complete({
      json: true,
      messages: [{ role: "user", content: "Summarize" }]
    });

    assert.match(content, /riskNotes/);
  });

  it("parses structured source analysis from clean or wrapped JSON", () => {
    const analysis = parseSourceAnalysis("prefix {\"summary\":\"Market moved\",\"keyFacts\":[\"Fed held rates\"],\"riskNotes\":[\"single source\"]} suffix");

    assert.equal(analysis.summary, "Market moved");
    assert.deepEqual(analysis.keyFacts, ["Fed held rates"]);
    assert.deepEqual(analysis.riskNotes, ["single source"]);
  });

  it("parses common snake_case LLM JSON aliases", () => {
    const analysis = parseSourceAnalysis("{\"summary\":\"ok\",\"key_facts\":[{\"fact\":\"fact\"}],\"risk_notes\":[{\"text\":\"risk\"}]}");

    assert.deepEqual(analysis.keyFacts, ["fact"]);
    assert.deepEqual(analysis.riskNotes, ["risk"]);
  });

  it("parses markdown-fenced JSON and claim object aliases", () => {
    const analysis = parseSourceAnalysis(`\`\`\`json
{"summary":"Markets reacted","claims":[{"claim":"Fed held rates"}],"caveats":[{"content":"Needs corroboration"}]}
\`\`\``);

    assert.equal(analysis.summary, "Markets reacted");
    assert.deepEqual(analysis.keyFacts, ["Fed held rates"]);
    assert.deepEqual(analysis.riskNotes, ["Needs corroboration"]);
  });

  it("recovers key facts from plain text when JSON parsing fails", () => {
    const analysis = parseSourceAnalysis(
      "The Federal Reserve held rates after mixed inflation data. Asian equities moved as investors reassessed the policy path."
    );

    assert.match(analysis.summary, /Federal Reserve held rates/);
    assert.ok(analysis.keyFacts.length >= 1);
  });

  it("analyzes a source through an injected LLM client", async () => {
    const client: LlmClient = {
      async complete() {
        return JSON.stringify({
          summary: "The Federal Reserve held rates.",
          keyFacts: ["The decision affected Asian equities."],
          riskNotes: ["Market impact requires corroboration."]
        });
      }
    };
    const analysis = await analyzeSourceWithLlm(
      {
        id: "source-1",
        title: "Fed decision",
        url: "https://www.federalreserve.gov/example",
        sourceName: "Federal Reserve",
        tier: "official",
        fetchedAt: "2026-07-28T00:00:00.000Z",
        summary: "Fed held rates.",
        text: "The Federal Reserve held rates and Asian equities moved.",
        regionTags: ["US", "JP"]
      },
      client
    );

    assert.equal(analysis.summary, "The Federal Reserve held rates.");
    assert.equal(analysis.keyFacts.length, 1);
    assert.equal(analysis.riskNotes.length, 1);
  });

  it("converts LLM key facts into standard ExtractedFact objects", async () => {
    const client: LlmClient = {
      async complete() {
        return JSON.stringify({
          summary: "Fed held rates.",
          keyFacts: ["The Federal Reserve held rates at 5.25%."],
          riskNotes: []
        });
      }
    };
    const facts = await extractFactsFromSourceWithLlm(
      {
        id: "source-llm",
        title: "Fed decision",
        url: "https://www.federalreserve.gov/example",
        sourceName: "Federal Reserve",
        tier: "official",
        fetchedAt: "2026-07-28T00:00:00.000Z",
        summary: "Fed held rates.",
        text: "The Federal Reserve held rates at 5.25%.",
        regionTags: ["US"]
      },
      client
    );

    assert.equal(facts.length, 1);
    assert.equal(facts[0]?.sourceDocumentId, "source-llm");
    assert.equal(facts[0]?.confidence, "medium");
    assert.deepEqual(facts[0]?.numericValues, [5.25]);
  });

  it("falls back to summary when LLM omits keyFacts", async () => {
    const client: LlmClient = {
      async complete() {
        return JSON.stringify({
          summary: "The source reports market movement after the Fed decision.",
          keyFacts: [],
          riskNotes: []
        });
      }
    };
    const facts = await extractFactsFromSourceWithLlm(
      {
        id: "source-summary-fallback",
        title: "Fed decision",
        url: "https://example.com/fed",
        sourceName: "Example",
        tier: "financial_media",
        fetchedAt: "2026-07-28T00:00:00.000Z",
        summary: "Market moved.",
        text: "Market moved after the Fed decision.",
        regionTags: ["US"]
      },
      client
    );

    assert.equal(facts.length, 1);
    assert.match(facts[0]?.statement ?? "", /market movement/);
  });

  it("falls back to source summary when LLM returns no usable structure", async () => {
    const client: LlmClient = {
      async complete() {
        return "not json";
      }
    };
    const facts = await extractFactsFromSourceWithLlm(
      {
        id: "source-empty-llm",
        title: "Fed decision",
        url: "https://example.com/fed",
        sourceName: "Example",
        tier: "financial_media",
        fetchedAt: "2026-07-28T00:00:00.000Z",
        summary: "Source summary fallback fact.",
        text: "Market moved after the Fed decision.",
        regionTags: ["US"]
      },
      client
    );

    assert.equal(facts.length, 1);
    assert.equal(facts[0]?.statement, "Source summary fallback fact.");
  });

  it("skips podcast aggregator pages when selecting LLM sources", async () => {
    const seenIds: string[] = [];
    const client: LlmClient = {
      async complete(request) {
        const user = request.messages.find((message) => message.role === "user")?.content ?? "";
        seenIds.push(user.includes("podtail") ? "podcast" : "article");
        return JSON.stringify({
          summary: "Asian shares fell after the Fed held rates.",
          keyFacts: ["Asian shares fell after the Fed held rates."],
          riskNotes: []
        });
      }
    };

    const facts = await extractFactsFromSourcesWithLlm(
      [
        {
          id: "source-podcast",
          title: "Fed Decision Asia Edition – Podcast – Podtail",
          url: "https://podtail.com/podcast/bloomberg-daybreak-asia/fed-decision/",
          sourceName: "Bloomberg",
          tier: "wire",
          fetchedAt: "2026-07-28T00:00:00.000Z",
          summary: "Podcast episode about the Federal Reserve rate decision.",
          text: "Podcast show notes mentioning the Federal Reserve and Asian equities.",
          regionTags: ["US", "Asia"]
        },
        {
          id: "source-article",
          title: "Asian shares fall after Federal Reserve holds rates",
          url: "https://www.reuters.com/markets/asia/fed-rate-decision-2026-07-28/",
          sourceName: "Reuters",
          tier: "wire",
          fetchedAt: "2026-07-28T00:00:00.000Z",
          summary: "Asian shares fall after the Federal Reserve held rates steady.",
          text: "Asian shares fall after the Federal Reserve held rates steady as investors assessed the policy path for the months ahead.",
          regionTags: ["US", "Asia"]
        }
      ],
      client,
      { maxSources: 1 }
    );

    assert.equal(facts.length, 1);
    assert.equal(facts[0]?.sourceDocumentId, "source-article");
    assert.deepEqual(seenIds, ["article"]);
  });

  it("combines heuristic and LLM facts without duplicate statements", () => {
    const baseFact = {
      id: "heuristic-1",
      key: "event:fed-held-rates",
      statement: "The Federal Reserve held rates at 5.25%.",
      type: "policy" as const,
      entities: ["Federal Reserve"],
      regionTags: ["US"],
      numericValues: [5.25],
      sourceDocumentId: "source-1",
      evidence: "The Federal Reserve held rates at 5.25%.",
      confidence: "medium" as const
    };
    const combined = combineHeuristicAndLlmFacts(
      [baseFact],
      [
        { ...baseFact, id: "llm-duplicate", key: "llm:duplicate" },
        { ...baseFact, id: "llm-new", key: "llm:new", statement: "Asian equities moved after the decision.", numericValues: [] }
      ]
    );

    assert.equal(combined.length, 2);
  });
});

function jsonFetch(payload: unknown): HttpFetch {
  return async (): Promise<HttpResponse> => ({
    ok: true,
    status: 200,
    statusText: "OK",
    async json(): Promise<unknown> {
      return payload;
    },
    async text(): Promise<string> {
      return JSON.stringify(payload);
    }
  });
}
