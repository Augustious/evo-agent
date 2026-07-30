import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildAgentCatalogCard } from "../src/platform/agentCatalog.js";
import {
  DEFAULT_EVAL_QUESTIONS,
  compareProofSnapshots,
  snapshotFromMemoryAnswers
} from "../src/platform/growthProof.js";
import type { MemoryAnswer } from "../src/dw1/types.js";
import type { AgentRecord } from "../src/platform/agentRecord.js";

function sampleAnswer(status: "sufficient" | "partial" | "gap", citations: number): MemoryAnswer {
  return {
    id: "a1",
    question: "q",
    answer: "sample answer body with enough text for preview truncation checks if needed.",
    confidence: status === "sufficient" ? "high" : "low",
    knowledgeStatus: status,
    knownFromMemory: [],
    knowledgeGaps: status === "gap" ? ["missing"] : [],
    citations: Array.from({ length: citations }, (_, index) => ({
      chunkId: `c${index}`,
      text: "fact",
      score: 1,
      kind: "fact" as const
    })),
    suggestedLearningQueries: [],
    retrievedCount: citations,
    graphEvidence: [],
    generatedAt: new Date().toISOString()
  };
}

describe("workspace catalog cards", () => {
  it("builds scenario-first agent cards", () => {
    const record: AgentRecord = {
      id: "dw-1",
      name: "Dreamwest-One",
      shortName: "DW-1",
      domain: "financial news",
      persona: "A financial news expert focused on evidence.",
      boundaries: ["cite sources"],
      forbiddenActions: ["不得输出确定性买入、卖出或持有建议", "不得自动对外发稿"],
      reportingPrinciples: ["来源透明"],
      learningGoals: ["跟踪主要央行与宏观政策动态", "核验经济金融新闻事实并沉淀图谱"],
      growthKind: "news_research",
      llm: { provider: "env_default" },
      memoryFile: "m.json",
      graphFile: "g.json",
      growthRunsFile: "r.json",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const card = buildAgentCatalogCard({
      record,
      summary: {
        id: "dw-1",
        name: record.name,
        shortName: "DW-1",
        domain: record.domain,
        status: "idle",
        metrics: {
          memoryChunks: 10,
          sourceChunks: 4,
          factChunks: 6,
          graphEntities: 8,
          graphRelations: 5,
          conflictRelations: 1
        },
        updatedAt: record.updatedAt
      }
    });
    assert.equal(card.scenarios.length, 2);
    assert.ok(card.forbiddenSummary[0]?.includes("不"));
    assert.ok(card.capabilities.includes("ask"));
  });
});

describe("growth proof comparison", () => {
  it("marks status improvements and citation deltas", () => {
    const questions = DEFAULT_EVAL_QUESTIONS.slice(0, 2);
    const before = snapshotFromMemoryAnswers(
      "dw-1",
      "baseline",
      questions.map((question) => ({
        question,
        answer: sampleAnswer("gap", 0)
      }))
    );
    const after = snapshotFromMemoryAnswers(
      "dw-1",
      "latest",
      questions.map((question, index) => ({
        question,
        answer: sampleAnswer(index === 0 ? "partial" : "gap", index === 0 ? 3 : 0)
      }))
    );
    const comparison = compareProofSnapshots(before, after);
    assert.equal(comparison[0]?.statusImproved, true);
    assert.equal(comparison[0]?.citationsDelta, 3);
    assert.equal(comparison[1]?.statusImproved, false);
  });
});
