import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { InMemoryGraphStore } from "../src/dw1/graphStore.js";
import { runDw1GrowthCycle } from "../src/dw1/growthLoop.js";
import { InMemoryRagStore } from "../src/dw1/memory.js";
import { StaticSearchAdapter } from "../src/dw1/sourcePipeline.js";

describe("DW-1 growth loop", () => {
  it("runs capped learning rounds, ingests memory/graph, and emits a report", async () => {
    const memory = new InMemoryRagStore();
    const graph = new InMemoryGraphStore();
    const adapter = new StaticSearchAdapter({
      "Federal Reserve rate decision Asia latest official statement": [
        {
          title: "Fed holds policy rate",
          url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20260730a.htm",
          snippet: "The Federal Reserve kept the target range for the federal funds rate unchanged at 4.25% to 4.50%.",
          sourceName: "Federal Reserve",
          rawText:
            "The Federal Reserve kept the target range for the federal funds rate unchanged at 4.25% to 4.50%. Officials cited inflation progress and labor market cooling across Asia-linked demand."
        }
      ],
      "Federal Reserve rate decision Asia latest central bank regulator ministry": [
        {
          title: "Asian markets watch Fed",
          url: "https://www.reuters.com/markets/asia-fed-watch-2026-07-30",
          snippet: "Asian equities rose after the Federal Reserve held rates steady.",
          sourceName: "Reuters",
          rawText:
            "Asian equities rose after the Federal Reserve held rates steady. The Nikkei gained 1.2% while the won strengthened."
        }
      ],
      "Federal Reserve rate decision Asia latest timeline facts": [
        {
          title: "Timeline of Fed decision",
          url: "https://www.bloomberg.com/news/fed-timeline-2026",
          snippet: "Markets priced a hold ahead of the decision.",
          sourceName: "Bloomberg",
          rawText: "Markets priced a hold ahead of the decision. Treasury yields slipped after the announcement."
        }
      ],
      "Federal Reserve rate decision Asia latest market reaction equities bonds FX commodities": [
        {
          title: "FX reaction to Fed hold",
          url: "https://www.ft.com/content/fed-asia-fx",
          snippet: "The dollar softened versus Asian currencies.",
          sourceName: "Financial Times",
          rawText: "The dollar softened versus Asian currencies after the Federal Reserve held rates."
        }
      ],
      "Federal Reserve rate decision Asia latest financial market impact": [],
      "Federal Reserve rate decision Asia latest analysts market response": []
    });

    // collectSources uses task.queries as-is; map all queries from planner loosely via fallback empty.
    // Provide a catch-all by wrapping adapter.
    const looseAdapter = {
      async search(query: string) {
        const exact = await adapter.search(query);
        if (exact.length > 0) {
          return exact;
        }
        if (/official|regulator|timeline|market|equities|impact|analysts/i.test(query)) {
          return adapter.search(
            query.includes("market")
              ? "Federal Reserve rate decision Asia latest market reaction equities bonds FX commodities"
              : "Federal Reserve rate decision Asia latest official statement"
          );
        }
        return [];
      }
    };

    const run = await runDw1GrowthCycle({
      topic: "Federal Reserve rate decision",
      region: "Asia",
      memory,
      graph,
      searchAdapter: looseAdapter,
      options: { maxRounds: 2, maxSourcesPerRound: 3, timeoutMs: 15_000 }
    });

    assert.equal(run.status, "completed");
    assert.equal(run.agentId, "dw-1");
    assert.ok(run.rounds.length >= 1);
    assert.ok(run.finalMetrics.memoryChunks > run.initialMetrics.memoryChunks);
    assert.ok(run.finalMetrics.graphEntities >= 1);
    assert.ok(run.report);
    assert.match(run.report?.title ?? "", /Federal Reserve rate decision/);
  });

  it("rejects empty topic", async () => {
    await assert.rejects(
      () =>
        runDw1GrowthCycle({
          topic: "  ",
          memory: new InMemoryRagStore(),
          graph: new InMemoryGraphStore(),
          searchAdapter: new StaticSearchAdapter({})
        }),
      /topic is required/
    );
  });
});
