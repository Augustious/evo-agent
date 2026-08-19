import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  CapabilityDeniedError,
  appendJudgmentExample,
  assertCapabilityAllowed,
  defaultLearningTopic,
  enqueueReviewFlags,
  findJudgmentPrecedents,
  isCapabilityAllowed,
  listReviewQueue,
  planAutonomyTick,
  runCollaborationJob,
  updateReviewQueueItem
} from "../src/platform/index.js";
import { InMemoryGraphStore } from "../src/dw1/graphStore.js";
import { InMemoryRagStore } from "../src/dw1/memory.js";
import type { AgentRecord } from "../src/platform/agentRecord.js";
import { compileGrowthCharter, confirmGrowthCharter } from "../src/platform/growthCharter.js";

function sampleAgent(id: string, name: string): AgentRecord {
  const learningGoals = [`Learn about ${name}`];
  const evalSuite = [{ id: "goal-1", question: `Learn about ${name}`, tag: "learning-goal" }];
  const charter = confirmGrowthCharter(
    compileGrowthCharter({
      agentId: id,
      domain: "test",
      persona: "tester",
      learningGoals,
      evalSuite,
      compiledFrom: "seed"
    })
  );
  return {
    id,
    name,
    shortName: name,
    domain: "test",
    persona: "tester",
    boundaries: [],
    forbiddenActions: [],
    reportingPrinciples: [],
    learningGoals,
    evalSuite,
    charter,
    growthKind: "news_research",
    llm: { provider: "env_default" },
    memoryFile: `data/test-${id}-memory.json`,
    graphFile: `data/test-${id}-graph.json`,
    growthRunsFile: `data/test-${id}-growth.json`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

describe("Phase 4 capabilities", () => {
  it("allows learn/search/collaborate and denies publish/trade", () => {
    assert.equal(isCapabilityAllowed("learn"), true);
    assert.equal(isCapabilityAllowed("collaborate"), true);
    assert.equal(isCapabilityAllowed("publish"), false);
    assert.throws(() => assertCapabilityAllowed("trade"), CapabilityDeniedError);
  });
});

describe("Phase 4 autonomy planner", () => {
  it("skips when disabled and respects interval", () => {
    const agents = [sampleAgent("a", "A"), sampleAgent("b", "B")];
    const disabled = planAutonomyTick({
      state: {
        enabled: false,
        intervalMinutes: 60,
        maxAgentsPerTick: 2,
        autoReviewMode: "hybrid",
        lastJobIds: [],
        updatedAt: new Date().toISOString()
      },
      agents
    });
    assert.deepEqual(disabled.triggeredAgentIds, []);
    assert.match(disabled.skippedReason || "", /disabled/);

    const gated = planAutonomyTick({
      state: {
        enabled: true,
        intervalMinutes: 60,
        maxAgentsPerTick: 2,
        autoReviewMode: "hybrid",
        lastTickAt: new Date().toISOString(),
        lastJobIds: [],
        updatedAt: new Date().toISOString()
      },
      agents,
      now: new Date()
    });
    assert.deepEqual(gated.triggeredAgentIds, []);
    assert.match(gated.skippedReason || "", /interval/);

    const fired = planAutonomyTick({
      state: {
        enabled: true,
        intervalMinutes: 1,
        maxAgentsPerTick: 2,
        autoReviewMode: "hybrid",
        lastJobIds: [],
        updatedAt: new Date().toISOString()
      },
      agents
    });
    assert.deepEqual(fired.triggeredAgentIds, ["a", "b"]);
    assert.equal(defaultLearningTopic(agents[0]!), "Learn about A");
  });
});

describe("Phase 4 review queue", () => {
  it("enqueues flagged facts and updates status", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-review-"));
    const file = join(dir, "queue.json");
    try {
      const created = await enqueueReviewFlags(
        file,
        "dw-1",
        [{ factId: "f1", statement: "Rates held steady.", reasons: ["low_confidence"] }],
        { autoReviewMode: "human_only" }
      );
      assert.equal(created.length, 1);
      assert.equal(created[0]?.status, "needs_review");
      const listed = await listReviewQueue(file);
      assert.equal(listed[0]?.status, "needs_review");
      const updated = await updateReviewQueueItem(file, created[0]!.id, "accepted", "human");
      assert.equal(updated?.status, "accepted");
      assert.equal(updated?.resolvedBy, "human");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("auto-accepts mild flags in hybrid mode and defers conflicts", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-review-auto-"));
    const file = join(dir, "queue.json");
    try {
      const mild = await enqueueReviewFlags(
        file,
        "dw-1",
        [{ factId: "f2", statement: "The Fed held rates.", reasons: ["low_confidence"] }],
        { autoReviewMode: "hybrid" }
      );
      assert.equal(mild[0]?.status, "accepted");
      assert.equal(mild[0]?.resolvedBy, "autonomy");
      assert.ok((mild[0]?.confidence ?? 0) >= 0.6);

      const conflict = await enqueueReviewFlags(
        file,
        "dw-1",
        [{ factId: "f3", statement: "Conflicting claim.", reasons: ["verification_conflict"] }],
        { autoReviewMode: "autonomy_preferred" }
      );
      assert.equal(conflict[0]?.status, "needs_review");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("uses human judgment precedents for later autonomous decisions", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-judgment-"));
    const queue = join(dir, "queue.json");
    const memory = join(dir, "judgment.json");
    try {
      await appendJudgmentExample(memory, {
        agentId: "dw-1",
        statement: "The Federal Reserve held the policy rate unchanged at 4.25% to 4.50%.",
        reasons: ["low_confidence"],
        decision: "accepted",
        source: "human"
      });
      const precedents = findJudgmentPrecedents({
        statement: "Federal Reserve held the policy rate unchanged at 4.25% to 4.50%",
        reasons: ["low_confidence"],
        memory: [
          {
            id: "jg-1",
            agentId: "dw-1",
            statement: "The Federal Reserve held the policy rate unchanged at 4.25% to 4.50%.",
            reasons: ["low_confidence"],
            decision: "accepted",
            source: "human",
            createdAt: new Date().toISOString(),
            tokens: [
              "the",
              "federal",
              "reserve",
              "held",
              "the",
              "policy",
              "rate",
              "unchanged",
              "at",
              "4.25%",
              "to",
              "4.50%",
              "low_confidence"
            ]
          }
        ],
        agentId: "dw-1"
      });
      assert.ok(precedents[0] && precedents[0].score >= 0.45);

      const created = await enqueueReviewFlags(
        queue,
        "dw-1",
        [
          {
            factId: "f4",
            statement: "The Federal Reserve held the policy rate unchanged at 4.25% to 4.50%.",
            reasons: ["llm_fallback"]
          }
        ],
        { autoReviewMode: "autonomy_preferred", judgmentFile: memory }
      );
      assert.equal(created[0]?.resolvedBy, "autonomy");
      assert.match(created[0]?.resolutionNote || "", /precedent:/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("Phase 4 collaboration", () => {
  it("runs evidence+context agents with static search and synthesizes briefing", async () => {
    const adapter = {
      async search() {
        return [
          {
            title: "Policy note",
            url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary-test.htm",
            snippet: "The Federal Reserve kept rates unchanged.",
            sourceName: "Federal Reserve",
            rawText:
              "The Federal Reserve kept the target range for the federal funds rate unchanged. Markets in Asia watched closely."
          }
        ];
      }
    };

    const evidence = {
      record: sampleAgent("dw-1", "DW-1"),
      memory: new InMemoryRagStore(),
      graph: new InMemoryGraphStore()
    };
    const context = {
      record: sampleAgent("macro-1", "MACRO-1"),
      memory: new InMemoryRagStore(),
      graph: new InMemoryGraphStore()
    };

    const job = await runCollaborationJob({
      goal: "Fed policy signal",
      region: "Asia",
      evidenceAgent: evidence,
      contextAgent: context,
      searchAdapter: adapter,
      useLlm: false,
      maxRoundsPerAgent: 1
    });

    assert.equal(job.status, "completed");
    assert.equal(job.participants.length, 2);
    assert.ok(job.synthesis?.title.includes("协作简报"));
    assert.ok(job.synthesis?.body.includes("不得自动对外发稿"));
  });
});
