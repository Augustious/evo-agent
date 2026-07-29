import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LlmClient, SourceDocument } from "../src/dw1/index.js";
import {
  DeterministicContextOptimizer,
  distillSourceForContext,
  LlmContextOptimizer
} from "../src/dw1/index.js";

describe("DW-1 context optimization", () => {
  it("distills relevant financial evidence within a character budget", () => {
    const distilled = distillSourceForContext(sampleSource(), {
      focus: "Federal Reserve Asian equities rate decision",
      maxCharacters: 500,
      maxSentences: 3
    });

    assert.ok(distilled.length <= 500);
    assert.match(distilled, /Federal Reserve/);
    assert.match(distilled, /5\.25%/);
    assert.doesNotMatch(distilled, /privacy policy/i);
  });

  it("uses external LLM optimizer output when it is useful", async () => {
    const client: LlmClient = {
      async complete() {
        return "Evidence packet: Fed held rates at 5.25%; Asian equities moved as investors repriced policy expectations.";
      }
    };
    const optimizer = new LlmContextOptimizer(client);
    const optimized = await optimizer.optimize(sampleSource(), {
      focus: "Fed rates Asia",
      maxCharacters: 300
    });

    assert.match(optimized, /Evidence packet/);
    assert.ok(optimized.length <= 300);
  });

  it("falls back to deterministic distillation when external optimizer fails", async () => {
    const client: LlmClient = {
      async complete() {
        throw new Error("provider unavailable");
      }
    };
    const optimizer = new LlmContextOptimizer(client);
    const fallback = await optimizer.optimize(sampleSource(), {
      focus: "Fed rates Asia",
      maxCharacters: 600
    });
    const deterministic = await new DeterministicContextOptimizer().optimize(sampleSource(), {
      focus: "Fed rates Asia",
      maxCharacters: 600
    });

    assert.equal(fallback, deterministic);
  });
});

function sampleSource(): SourceDocument {
  return {
    id: "source-context",
    title: "Federal Reserve holds rates as Asian equities move",
    url: "https://example.com/fed-asia",
    sourceName: "Example Markets",
    tier: "financial_media",
    fetchedAt: "2026-07-28T00:00:00.000Z",
    summary: "The Federal Reserve held rates and Asian equities moved.",
    text:
      "Privacy policy and cookie settings are available on this website. The Federal Reserve held rates at 5.25% after its latest decision. Asian equities moved as investors assessed the policy outlook. Energy prices were not the main driver in this report.",
    regionTags: ["US", "Asia"]
  };
}
