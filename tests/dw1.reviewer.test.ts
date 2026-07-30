import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { reviewFactsForIngest } from "../src/dw1/reviewer.js";
import type { ExtractedFact, SourceDocument } from "../src/dw1/types.js";

function fact(partial: Partial<ExtractedFact> & Pick<ExtractedFact, "id" | "statement">): ExtractedFact {
  return {
    key: partial.id,
    sourceDocumentId: "source-1",
    type: "policy",
    entities: ["Fed"],
    numericValues: [],
    regionTags: ["US"],
    evidence: partial.statement,
    confidence: "medium",
    extractionMethod: "heuristic",
    ...partial
  };
}

function source(partial: Partial<SourceDocument> & Pick<SourceDocument, "id" | "tier">): SourceDocument {
  return {
    title: "Sample",
    url: "https://www.federalreserve.gov/example",
    sourceName: "Federal Reserve",
    publishedAt: "2026-07-30",
    fetchedAt: "2026-07-30T00:00:00.000Z",
    summary: "summary",
    text: "text",
    regionTags: ["US"],
    ...partial
  };
}

describe("DW-1 ingest reviewer", () => {
  it("rejects empty or unsourced facts and accepts clean ones", () => {
    const sources = [source({ id: "source-1", tier: "official" })];
    const report = reviewFactsForIngest({
      facts: [
        fact({ id: "f1", statement: "Fed held rates steady." }),
        fact({ id: "f2", statement: "   " }),
        fact({ id: "f3", statement: "Claim without source", sourceDocumentId: "" })
      ],
      sources
    });

    assert.equal(report.accepted.length, 1);
    assert.equal(report.accepted[0]?.id, "f1");
    assert.equal(report.rejected.length, 2);
  });

  it("flags low-confidence and weak-tier facts but still accepts them", () => {
    const sources = [source({ id: "source-social", tier: "social", url: "https://x.com/someone/status/1" })];
    const report = reviewFactsForIngest({
      facts: [
        fact({
          id: "f-low",
          statement: "Rumor about rate cut.",
          sourceDocumentId: "source-social",
          confidence: "low"
        })
      ],
      sources,
      verificationResults: [
        {
          factKey: "f-low",
          status: "conflicting",
          confidence: "low",
          supportingFactIds: ["f-low"],
          conflictingFactIds: ["f-other"],
          rationale: "conflict"
        }
      ]
    });

    assert.equal(report.accepted.length, 1);
    assert.equal(report.flagged.length, 1);
    assert.ok(report.flagged[0]?.reasons.includes("low_confidence"));
    assert.ok(report.flagged[0]?.reasons.some((reason) => reason.startsWith("weak_tier:")));
    assert.equal(report.rejected.length, 0);
  });
});
