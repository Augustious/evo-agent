import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import type { AgentRecord, EvolutionCertificate } from "../src/platform/agentRecord.js";
import { buildAgentBundle, parseAgentBundle, toCreateInputFromBundle } from "../src/platform/agentBundle.js";
import { FileAgentRegistry } from "../src/platform/agentRegistry.js";
import {
  buildEvolutionCertificate,
  evaluateEvolutionEligibility,
  evoBadgeLabel,
  nextEvolutionStage,
  normalizeEvolution
} from "../src/platform/evolution.js";
import { compileGrowthCharter, confirmGrowthCharter } from "../src/platform/growthCharter.js";
import type { GrowthRunRecord } from "../src/platform/growthLoopTypes.js";
import type { GrowthProofState, GrowthProofSnapshot } from "../src/platform/growthProof.js";
import type { GrowthMetrics } from "../src/platform/types.js";

const METRICS: GrowthMetrics = {
  memoryChunks: 0,
  sourceChunks: 0,
  factChunks: 0,
  graphEntities: 0,
  graphRelations: 0,
  conflictRelations: 0
};

function makeRun(overrides: Partial<GrowthRunRecord> = {}): GrowthRunRecord {
  return {
    id: "run-1",
    agentId: "agent-1",
    topic: "央行政策跟踪",
    status: "completed",
    startedAt: "2026-08-01T00:00:00.000Z",
    finishedAt: "2026-08-01T00:10:00.000Z",
    rounds: [
      {
        index: 1,
        taskId: "task-1",
        taskTitle: "探索",
        status: "completed",
        queriesUsed: ["q"],
        newSourceCount: 2,
        newFactCount: 5,
        metricsBefore: METRICS,
        metricsAfter: METRICS,
        notes: [],
        startedAt: "2026-08-01T00:00:00.000Z",
        finishedAt: "2026-08-01T00:05:00.000Z"
      }
    ],
    initialMetrics: METRICS,
    finalMetrics: METRICS,
    ...overrides
  };
}

function makeSnapshot(
  id: string,
  kind: "baseline" | "latest",
  createdAt: string,
  answered: number
): GrowthProofSnapshot {
  return {
    id,
    agentId: "agent-1",
    kind,
    createdAt,
    answers: [],
    metrics: { answered, partial: 0, gap: 0, avgCitations: 1 }
  };
}

function makeProof(overrides: Partial<GrowthProofState> = {}): GrowthProofState {
  return {
    agentId: "agent-1",
    baseline: makeSnapshot("proof-baseline-1", "baseline", "2026-08-01T00:20:00.000Z", 1),
    latest: makeSnapshot("proof-latest-1", "latest", "2026-08-01T00:30:00.000Z", 2),
    comparison: [
      {
        questionId: "q1",
        question: "央行政策如何传导？",
        statusImproved: true,
        citationsDelta: 2,
        note: "status partial→sufficient"
      },
      {
        questionId: "q2",
        question: "哪些机构塑造政策可信度？",
        statusImproved: false,
        citationsDelta: 0,
        note: "no_material_change"
      }
    ],
    updatedAt: "2026-08-01T00:30:00.000Z",
    ...overrides
  };
}

function makeRecord(curriculumDone: number, evolution?: EvolutionCertificate | null): AgentRecord {
  const curriculum = [
    { id: "c1", topic: "主题一", priority: 1, doneWhen: "done", status: "pending" as const },
    { id: "c2", topic: "主题二", priority: 2, doneWhen: "done", status: "pending" as const },
    { id: "c3", topic: "主题三", priority: 3, doneWhen: "done", status: "pending" as const }
  ].map((item, index) => ({
    ...item,
    status: (index < curriculumDone ? "done" : "pending") as "done" | "pending"
  }));
  const charter = confirmGrowthCharter(
    compileGrowthCharter({
      agentId: "agent-1",
      domain: "macro research",
      persona: "test persona",
      learningGoals: ["目标"],
      curriculum,
      compiledFrom: "user"
    })
  );
  return {
    id: "agent-1",
    name: "Agent One",
    shortName: "AG-1",
    domain: "macro research",
    persona: "test persona",
    boundaries: [],
    forbiddenActions: [],
    reportingPrinciples: [],
    learningGoals: ["目标"],
    evalSuite: charter.evalSuite,
    charter,
    growthKind: "general_research",
    llm: { provider: "env_default" },
    evolution: evolution ?? null,
    memoryFile: "m.json",
    graphFile: "g.json",
    growthRunsFile: "r.json",
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z"
  };
}

describe("evolution certificate", () => {
  it("rejects when no real training run exists", () => {
    const result = evaluateEvolutionEligibility({
      record: makeRecord(3),
      growthRuns: [],
      proof: makeProof()
    });
    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("真实训练")));
    assert.equal(result.nextStage, "evo-1");
  });

  it("rejects runs that completed without ingesting facts (empty training)", () => {
    const emptyRun = makeRun({
      rounds: [
        {
          index: 1,
          taskId: "task-1",
          taskTitle: "空转",
          status: "completed",
          queriesUsed: [],
          newSourceCount: 0,
          newFactCount: 0,
          metricsBefore: METRICS,
          metricsAfter: METRICS,
          notes: [],
          startedAt: "2026-08-01T00:00:00.000Z",
          finishedAt: "2026-08-01T00:05:00.000Z"
        }
      ]
    });
    const failedRun = makeRun({ id: "run-2", status: "failed" });
    const result = evaluateEvolutionEligibility({
      record: makeRecord(3),
      growthRuns: [emptyRun, failedRun],
      proof: makeProof()
    });
    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("真实训练")));
    assert.equal(result.evidence.growthRunsCompleted, 0);
  });

  it("rejects when growth proof comparison is missing", () => {
    const result = evaluateEvolutionEligibility({
      record: makeRecord(3),
      growthRuns: [makeRun()],
      proof: null
    });
    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("任务证明")));
  });

  it("rejects when proof shows no task delta improvement", () => {
    const flatProof = makeProof({
      comparison: [
        {
          questionId: "q1",
          question: "Q",
          statusImproved: false,
          citationsDelta: 0,
          note: "no_material_change"
        }
      ]
    });
    const result = evaluateEvolutionEligibility({
      record: makeRecord(3),
      growthRuns: [makeRun()],
      proof: flatProof
    });
    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("未显示改善")));
  });

  it("rejects when curriculum progress is below threshold", () => {
    const result = evaluateEvolutionEligibility({
      record: makeRecord(0),
      growthRuns: [makeRun()],
      proof: makeProof()
    });
    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("课程进度不足")));
  });

  it("grants evo-1 with full evidence when all conditions hold", () => {
    const record = makeRecord(1);
    const proof = makeProof();
    const eligibility = evaluateEvolutionEligibility({
      record,
      growthRuns: [makeRun()],
      proof
    });
    assert.equal(eligibility.eligible, true);
    assert.equal(eligibility.reasons.length, 0);
    assert.equal(eligibility.nextStage, "evo-1");
    assert.equal(eligibility.evidence.growthRunsCompleted, 1);
    assert.equal(eligibility.evidence.factsIngested, 5);
    assert.equal(eligibility.evidence.taskDeltaImproved, 1);
    assert.equal(eligibility.evidence.citationsDelta, 2);
    assert.equal(eligibility.evidence.curriculumDone, 1);
    assert.equal(eligibility.evidence.curriculumTotal, 3);
    assert.equal(eligibility.proofSnapshotId, "proof-latest-1");

    const certificate = buildEvolutionCertificate(record, eligibility, "2026-08-01T01:00:00.000Z");
    assert.equal(certificate.stage, "evo-1");
    assert.equal(certificate.certifiedAt, "2026-08-01T01:00:00.000Z");
    assert.equal(certificate.proofSnapshotId, "proof-latest-1");
    assert.equal(evoBadgeLabel(certificate), "EVO-1");
  });

  it("throws when building a certificate from ineligible evaluation", () => {
    const record = makeRecord(0);
    const eligibility = evaluateEvolutionEligibility({ record, growthRuns: [], proof: null });
    assert.throws(() => buildEvolutionCertificate(record, eligibility), /evolution not eligible/);
  });

  it("requires fresh training and fresh proof for the next stage (evo-1 → evo-2)", () => {
    const existing: EvolutionCertificate = {
      stage: "evo-1",
      certifiedAt: "2026-08-01T01:00:00.000Z",
      proofSnapshotId: "proof-latest-1",
      evidence: {
        growthRunsCompleted: 1,
        factsIngested: 5,
        taskDeltaImproved: 1,
        citationsDelta: 2,
        curriculumDone: 1,
        curriculumTotal: 3
      }
    };
    const record = makeRecord(3, existing);
    assert.equal(nextEvolutionStage(record.evolution), "evo-2");

    const stale = evaluateEvolutionEligibility({
      record,
      growthRuns: [makeRun()],
      proof: makeProof()
    });
    assert.equal(stale.eligible, false);
    assert.ok(stale.reasons.some((reason) => reason.includes("自上次认证后没有新的真实训练")));
    assert.ok(stale.reasons.some((reason) => reason.includes("证明快照早于上次认证")));

    const freshRun = makeRun({
      id: "run-2",
      startedAt: "2026-08-01T02:00:00.000Z",
      finishedAt: "2026-08-01T02:10:00.000Z"
    });
    const freshProof = makeProof({
      latest: makeSnapshot("proof-latest-2", "latest", "2026-08-01T02:30:00.000Z", 3)
    });
    const renewed = evaluateEvolutionEligibility({
      record,
      growthRuns: [makeRun(), freshRun],
      proof: freshProof
    });
    assert.equal(renewed.eligible, true);
    assert.equal(renewed.nextStage, "evo-2");
    assert.equal(renewed.evidence.growthRunsCompleted, 1);
  });

  it("normalizes defensive input and formats badge labels", () => {
    assert.equal(normalizeEvolution(null), null);
    assert.equal(normalizeEvolution({ stage: "nope", certifiedAt: "x" }), null);
    assert.equal(normalizeEvolution({ stage: "evo-1" }), null);
    const normalized = normalizeEvolution({
      stage: "EVO-2",
      certifiedAt: "2026-08-01T01:00:00.000Z",
      evidence: { growthRunsCompleted: 2 }
    });
    assert.equal(normalized?.stage, "evo-2");
    assert.equal(normalized?.evidence.growthRunsCompleted, 2);
    assert.equal(normalized?.evidence.factsIngested, 0);
    assert.equal(evoBadgeLabel(normalized), "EVO-2");
    assert.equal(evoBadgeLabel(null), null);
    assert.equal(evoBadgeLabel(undefined), null);
  });

  it("persists certificates through the registry and bundle round-trip", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-evolution-"));
    try {
      const registry = await FileAgentRegistry.open(join(dir, "agents.json"));
      const record = makeRecord(1);
      const eligibility = evaluateEvolutionEligibility({
        record,
        growthRuns: [makeRun()],
        proof: makeProof()
      });
      const certificate = buildEvolutionCertificate(record, eligibility, "2026-08-01T01:00:00.000Z");

      const updated = await registry.updateEvolution("dw-1", certificate);
      assert.equal(updated.evolution?.stage, "evo-1");

      const reopened = await FileAgentRegistry.open(join(dir, "agents.json"));
      assert.equal(reopened.get("dw-1")?.evolution?.stage, "evo-1");
      assert.equal(reopened.get("dw-1")?.evolution?.evidence.factsIngested, 5);

      const source = reopened.get("dw-1");
      assert.ok(source);
      const bundle = buildAgentBundle({
        record: source,
        memoryChunks: [],
        entities: [],
        relations: []
      });
      assert.equal(bundle.manifest.evolution?.stage, "evo-1");
      assert.ok(bundle.notes.some((note) => note.includes("evo-1")));

      const parsed = parseAgentBundle(JSON.parse(JSON.stringify(bundle)));
      assert.equal(parsed.manifest.evolution?.stage, "evo-1");
      const imported = toCreateInputFromBundle(parsed, { shortName: "DW1-IMP" });
      const created = await reopened.create(imported.createInput);
      assert.equal(created.evolution?.stage, "evo-1");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
