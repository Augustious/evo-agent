import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildAgentCatalogCard } from "../src/platform/agentCatalog.js";
import { compileGrowthCharter, confirmGrowthCharter } from "../src/platform/growthCharter.js";
import {
  DEFAULT_EVAL_QUESTIONS,
  MACRO_EVAL_QUESTIONS,
  compareProofSnapshots,
  resolveEvalSuite,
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
      evalSuite: DEFAULT_EVAL_QUESTIONS.map((item) => ({ ...item })),
      charter: confirmGrowthCharter(
        compileGrowthCharter({
          agentId: "dw-1",
          domain: "financial news",
          learningGoals: ["跟踪主要央行与宏观政策动态", "核验经济金融新闻事实并沉淀图谱"],
          evalSuite: DEFAULT_EVAL_QUESTIONS.map((item) => ({ ...item })),
          compiledFrom: "seed"
        })
      ),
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

describe("per-agent eval suite resolution", () => {
  it("keeps DW-1 and MACRO-1 suites distinct", () => {
    const dw1 = resolveEvalSuite({ agentId: "dw-1" });
    const macro = resolveEvalSuite({ agentId: "macro-1" });
    assert.equal(dw1[0]?.id, DEFAULT_EVAL_QUESTIONS[0]?.id);
    assert.equal(macro[0]?.id, MACRO_EVAL_QUESTIONS[0]?.id);
    assert.notEqual(dw1[0]?.question, macro[0]?.question);
  });

  it("prefers persisted suite over agent id defaults", () => {
    const suite = resolveEvalSuite({
      agentId: "dw-1",
      evalSuite: [{ id: "custom-a", question: "Custom acceptance question", tag: "custom" }]
    });
    assert.equal(suite.length, 1);
    assert.equal(suite[0]?.id, "custom-a");
  });

  it("builds suite from learning goals for new agents", () => {
    const suite = resolveEvalSuite({
      agentId: "semi-1",
      learningGoals: ["Map foundries", "Track EUV equipment"],
      domain: "semiconductors"
    });
    assert.equal(suite.length, 2);
    assert.equal(suite[0]?.question, "Map foundries");
    assert.equal(suite[1]?.tag, "learning-goal");
  });
});
