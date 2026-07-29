import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildObservationSnapshot,
  buildSystemPrompt,
  collectSources,
  createNewsTaskPlan,
  dreamwestOneProfile,
  extractFactsFromSources,
  generateNewsReport,
  InMemoryRagStore,
  StaticSearchAdapter,
  verifyFacts
} from "../src/dw1/index.js";

describe("DW-1 acceptance flow", () => {
  it("plans finance news tasks with explicit boundaries", () => {
    const tasks = createNewsTaskPlan({
      topic: "美联储利率决议对亚洲股市影响",
      region: "Asia",
      timeRange: "latest",
      reportType: "impact_analysis"
    });

    assert.equal(dreamwestOneProfile.shortName, "DW-1");
    assert.match(buildSystemPrompt(), /不得输出确定性买入/);
    assert.equal(tasks.length, 4);
    assert.ok(tasks.every((task) => task.completionCriteria.length >= 3));
  });

  it("collects, ranks, deduplicates, verifies, stores, reports, and observes news evidence", async () => {
    const tasks = createNewsTaskPlan({
      topic: "Federal Reserve rate decision impact on Asian equities",
      region: "Asia",
      timeRange: "latest",
      reportType: "impact_analysis"
    });
    const eventTask = tasks[0];

    if (!eventTask) {
      throw new Error("Expected at least one DW-1 task.");
    }

    const adapter = new StaticSearchAdapter({
      [eventTask.queries[0] ?? ""]: [
        {
          title: "Federal Reserve holds rates as inflation eases",
          url: "https://www.federalreserve.gov/news-events/pressreleases/monetary20260728.htm",
          sourceName: "Federal Reserve",
          snippet: "The Federal Reserve held rates at 5.25% and said inflation has eased.",
          rawText:
            "The Federal Reserve held rates at 5.25% and said inflation has eased. Officials said future policy depends on incoming data."
        },
        {
          title: "Federal Reserve holds rates as inflation eases",
          url: "https://www.federalreserve.gov/news-events/pressreleases/monetary20260728.htm",
          sourceName: "Federal Reserve",
          snippet: "Duplicate copy should be removed."
        }
      ],
      [eventTask.queries[1] ?? ""]: [
        {
          title: "Reuters: Fed holds rates, Asian shares rise",
          url: "https://www.reuters.com/markets/fed-holds-rates-asian-shares-rise-2026-07-28/",
          sourceName: "Reuters",
          snippet: "Asian shares rose after the Federal Reserve held rates at 5.25%.",
          rawText:
            "Asian shares rose after the Federal Reserve held rates at 5.25%. Bond yields were little changed as investors assessed the policy statement."
        }
      ],
      [eventTask.queries[2] ?? ""]: [
        {
          title: "Market reaction: Asian equities advance after Fed decision",
          url: "https://www.marketwatch.com/story/asian-equities-advance-after-fed-decision",
          sourceName: "MarketWatch",
          snippet: "Stocks in Asia advanced after the rate decision.",
          rawText:
            "Stocks in Asia advanced after the rate decision. Traders said the policy path remains dependent on inflation and employment data."
        }
      ]
    });

    const sources = await collectSources(eventTask, adapter);
    const facts = extractFactsFromSources(sources);
    const verificationResults = verifyFacts(facts);
    const memory = new InMemoryRagStore();
    memory.addMany(sources, facts);
    const report = generateNewsReport({
      facts,
      task: {
        topic: "Federal Reserve rate decision impact on Asian equities",
        region: "Asia",
        reportType: "impact_analysis"
      },
      sources,
      verificationResults
    });
    const snapshot = buildObservationSnapshot({
      tasks: [{ ...eventTask, status: "completed" }],
      sources,
      facts,
      verificationResults
    });

    assert.equal(sources.length, 3);
    assert.equal(sources[0]?.tier, "official");
    assert.ok(facts.length >= 3);
    assert.ok(verificationResults.length >= 1);
    assert.ok(memory.retrieve("Federal Reserve rates Asian shares").length > 0);
    assert.ok(report.citations.length >= 3);
    assert.match(report.body, /引用来源/);
    assert.match(report.body, /事实抽取通道/);
    assert.match(report.body, /启发式/);
    assert.equal(snapshot.taskStatus.completed, 1);
    assert.equal(snapshot.sourceCount, 3);
  });

  it("surfaces LLM and fallback fact channels in generated reports", () => {
    const facts = [
      {
        id: "fact-heuristic",
        key: "event:fed",
        statement: "The Federal Reserve held rates.",
        type: "policy" as const,
        entities: ["Federal Reserve"],
        regionTags: ["US"],
        numericValues: [],
        sourceDocumentId: "source-a",
        evidence: "The Federal Reserve held rates.",
        confidence: "medium" as const,
        extractionMethod: "heuristic" as const
      },
      {
        id: "fact-llm",
        key: "event:asia",
        statement: "Asian equities moved after the decision.",
        type: "market_move" as const,
        entities: ["Asian"],
        regionTags: ["Asia"],
        numericValues: [],
        sourceDocumentId: "source-b",
        evidence: "Asian equities moved after the decision.",
        confidence: "low" as const,
        extractionMethod: "llm" as const
      },
      {
        id: "fact-fallback",
        key: "event:fallback",
        statement: "Fallback summary fact.",
        type: "event" as const,
        entities: [],
        regionTags: ["Asia"],
        numericValues: [],
        sourceDocumentId: "source-c",
        evidence: "Fallback summary fact.",
        confidence: "low" as const,
        extractionMethod: "llm_fallback" as const
      }
    ];
    const report = generateNewsReport({
      facts,
      task: {
        topic: "Federal Reserve rate decision impact on Asian equities",
        region: "Asia",
        reportType: "impact_analysis"
      },
      sources: [
        {
          id: "source-a",
          title: "Official statement",
          url: "https://example.gov/a",
          sourceName: "Example Gov",
          tier: "official",
          fetchedAt: "2026-07-28T00:00:00.000Z",
          summary: "Fed held rates.",
          text: "Fed held rates.",
          regionTags: ["US"]
        },
        {
          id: "source-b",
          title: "Market report",
          url: "https://example.com/b",
          sourceName: "Reuters",
          tier: "wire",
          fetchedAt: "2026-07-28T00:00:00.000Z",
          summary: "Markets moved.",
          text: "Markets moved.",
          regionTags: ["Asia"]
        },
        {
          id: "source-c",
          title: "Fallback report",
          url: "https://example.com/c",
          sourceName: "Example",
          tier: "financial_media",
          fetchedAt: "2026-07-28T00:00:00.000Z",
          summary: "Fallback.",
          text: "Fallback.",
          regionTags: ["Asia"]
        }
      ],
      verificationResults: verifyFacts(facts)
    });

    assert.match(report.body, /LLM 1 条/);
    assert.match(report.body, /LLM fallback 1 条/);
    assert.equal(report.riskNotes.some((note) => /fallback/.test(note)), true);
  });

  it("marks materially different numeric claims as conflicts", () => {
    const facts = extractFactsFromSources([
      {
        id: "source-a",
        title: "Official statement",
        url: "https://example.gov/a",
        sourceName: "Example Government",
        tier: "official",
        fetchedAt: "2026-07-28T00:00:00.000Z",
        summary: "The finance ministry reported GDP growth at 2.0%.",
        text: "The finance ministry reported GDP growth at 2.0%.",
        regionTags: ["US"]
      },
      {
        id: "source-b",
        title: "Wire report",
        url: "https://example.com/b",
        sourceName: "Reuters",
        tier: "wire",
        fetchedAt: "2026-07-28T00:00:00.000Z",
        summary: "The finance ministry reported GDP growth at 3.0%.",
        text: "The finance ministry reported GDP growth at 3.0%.",
        regionTags: ["US"]
      }
    ]);

    const results = verifyFacts(facts);
    assert.equal(results.some((result) => result.status === "conflicting"), true);
  });
});
