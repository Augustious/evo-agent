import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildAgentDetail,
  buildAgentSummary,
  computeGrowthMetrics
} from "../src/platform/growthSnapshot.js";
import { getDw1AgentDetail, listRegisteredAgentSummaries } from "../src/platform/dw1Observatory.js";
import { dreamwestOneProfile } from "../src/dw1/profile.js";

describe("platform growth snapshot", () => {
  it("computes growth metrics from chunks and graph", () => {
    const metrics = computeGrowthMetrics(
      [
        { id: "memory-source-1", text: "src", tags: ["source"] },
        { id: "memory-source-1-fact-1", text: "fact", tags: ["fact"], factId: "f1" },
        { id: "memory-other", text: "other", tags: [] }
      ],
      [{ id: "e1", name: "Fed", type: "org" }],
      [
        { id: "r1", status: "active" },
        { id: "r2", status: "conflict" }
      ]
    );

    assert.equal(metrics.memoryChunks, 3);
    assert.equal(metrics.sourceChunks, 1);
    assert.equal(metrics.factChunks, 1);
    assert.equal(metrics.graphEntities, 1);
    assert.equal(metrics.graphRelations, 2);
    assert.equal(metrics.conflictRelations, 1);
  });

  it("builds agent summary and detail without DW-1 domain imports in the model", () => {
    const input = {
      profile: {
        id: "demo",
        name: "Demo Agent",
        shortName: "DEMO",
        domain: "general research",
        persona: "A careful researcher.",
        boundaries: ["stay on topic"],
        forbiddenActions: ["no trading"],
        reportingPrinciples: ["cite sources"]
      },
      chunks: [
        { id: "memory-source-a", text: "A", tags: ["source"], createdAt: "2026-07-29T10:00:00.000Z" },
        { id: "memory-fact-b", text: "B", tags: ["fact"], factId: "f", createdAt: "2026-07-29T11:00:00.000Z" }
      ],
      entities: [{ id: "e1", name: "ECB", type: "org", updatedAt: "2026-07-29T12:00:00.000Z" }],
      relations: [{ id: "r1", status: "active" }],
      smokeHistory: [
        {
          id: "run-1",
          generatedAt: "2026-07-28T08:00:00.000Z",
          summaries: [{ topic: "Rates", sourceCount: 3, factCount: 10, confidence: "medium" }]
        }
      ],
      lastQa: {
        question: "What did the Fed do?",
        answer: "Known from memory: rate decision context.",
        confidence: "high",
        knowledgeStatus: "sufficient",
        generatedAt: "2026-07-29T13:00:00.000Z"
      }
    };

    const summary = buildAgentSummary(input);
    assert.equal(summary.id, "demo");
    assert.equal(summary.status, "idle");
    assert.equal(summary.metrics.memoryChunks, 2);
    assert.equal(summary.updatedAt, "2026-07-29T12:00:00.000Z");

    const detail = buildAgentDetail(input);
    assert.equal(detail.recentOutputs[0]?.kind, "qa");
    assert.ok(detail.timeline.some((event) => event.kind === "smoke_run"));
    assert.ok(detail.learningFocus.includes("Rates"));
    assert.equal(detail.persona, "A careful researcher.");
    assert.deepEqual(detail.growthRuns, []);
  });

  it("lists DW-1 as the registered Phase 2A agent", () => {
    const summaries = listRegisteredAgentSummaries({
      chunks: [
        {
          id: "memory-source-1",
          text: "s",
          tags: ["source"],
          sourceDocumentId: "s1",
          createdAt: "2026-07-29T10:00:00.000Z"
        }
      ],
      entities: [],
      relations: []
    });
    assert.equal(summaries.length, 1);
    assert.equal(summaries[0]?.id, dreamwestOneProfile.id);
    assert.equal(summaries[0]?.shortName, "DW-1");

    const detail = getDw1AgentDetail({
      chunks: [],
      entities: [
        {
          id: "e1",
          name: "USD",
          type: "instrument",
          description: "US dollar",
          sourceDocumentIds: [],
          factIds: [],
          confidence: "medium",
          createdAt: "2026-07-29T10:00:00.000Z",
          updatedAt: "2026-07-29T10:00:00.000Z"
        }
      ],
      relations: [],
      status: "learning"
    });
    assert.equal(detail.summary.status, "learning");
    assert.equal(detail.summary.metrics.graphEntities, 1);
  });
});
