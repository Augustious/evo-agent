import type {
  AgentRecord,
  EvolutionCertificate,
  EvolutionEvidence
} from "./agentRecord.js";
import type { GrowthRunRecord } from "./growthLoopTypes.js";
import type { GrowthProofState } from "./growthProof.js";

/**
 * Evolution Certificate ("学习证书"): gates the EVO stage badge on evidence of
 * real training. Three conditions must ALL hold (measured since the previous
 * certificate, so each new stage requires fresh training):
 *
 * 1. Real training: >= 1 completed growth run that actually ingested facts.
 * 2. Task Delta:   growth-proof comparison exists (latest snapshot newer than
 *    the previous certificate) with >= 1 question statusImproved or citations up.
 * 3. Curriculum:   done items >= max(1, ceil(total * EVOLUTION_CURRICULUM_MIN_RATIO)).
 */
export const EVOLUTION_CURRICULUM_MIN_RATIO = 1 / 3;

export interface EvolutionEligibilityInput {
  record: AgentRecord;
  growthRuns: GrowthRunRecord[];
  proof: GrowthProofState | null;
}

export interface EvolutionEligibility {
  eligible: boolean;
  /** Stage that would be granted on certification, e.g. "evo-1". */
  nextStage: string;
  /** Unmet conditions, human-readable; empty when eligible. */
  reasons: string[];
  evidence: EvolutionEvidence;
  /** Growth-proof latest snapshot id backing this evaluation, when present. */
  proofSnapshotId?: string;
}

export function evaluateEvolutionEligibility(input: EvolutionEligibilityInput): EvolutionEligibility {
  const { record, growthRuns, proof } = input;
  const certifiedAt = record.evolution?.certifiedAt ?? null;

  const qualifyingRuns = growthRuns.filter((run) => {
    if (run.status !== "completed") return false;
    if (factsIngestedBy(run) <= 0) return false;
    if (certifiedAt && (run.finishedAt ?? run.startedAt) <= certifiedAt) return false;
    return true;
  });
  const factsIngested = qualifyingRuns.reduce((sum, run) => sum + factsIngestedBy(run), 0);

  const comparison = proof?.comparison ?? [];
  const latestSnapshotAt = proof?.latest?.createdAt ?? null;
  const proofIsFresh = !certifiedAt || (latestSnapshotAt !== null && latestSnapshotAt > certifiedAt);
  const improvedCount = comparison.filter(
    (item) => item.statusImproved || item.citationsDelta > 0
  ).length;
  const citationsDelta = comparison.reduce((sum, item) => sum + item.citationsDelta, 0);

  const curriculum = record.charter?.curriculum ?? [];
  const curriculumTotal = curriculum.length;
  const curriculumDone = curriculum.filter((item) => item.status === "done").length;
  const curriculumThreshold =
    curriculumTotal === 0
      ? 0
      : Math.max(1, Math.ceil(curriculumTotal * EVOLUTION_CURRICULUM_MIN_RATIO));

  const evidence: EvolutionEvidence = {
    growthRunsCompleted: qualifyingRuns.length,
    factsIngested,
    taskDeltaImproved: proofIsFresh ? improvedCount : 0,
    citationsDelta: proofIsFresh ? citationsDelta : 0,
    curriculumDone,
    curriculumTotal
  };

  const reasons: string[] = [];
  if (qualifyingRuns.length === 0) {
    reasons.push(
      certifiedAt
        ? "自上次认证后没有新的真实训练：需要至少 1 轮完成且有事实入库的成长循环"
        : "缺少真实训练：需要至少 1 轮完成且有事实入库的成长循环"
    );
  }
  if (!proof?.baseline || !proof.latest || comparison.length === 0) {
    reasons.push("缺少任务证明：先在「证明」页记录基线并跑成长对比");
  } else if (!proofIsFresh) {
    reasons.push("证明快照早于上次认证：学习后请重新跑「成长对比」再申请新阶段");
  } else if (improvedCount === 0) {
    reasons.push("任务证明未显示改善：至少 1 道验收题状态提升或引用数增加");
  }
  if (curriculumDone < curriculumThreshold) {
    reasons.push(
      `课程进度不足：已完成 ${curriculumDone}/${curriculumTotal}，认证需至少完成 ${curriculumThreshold} 项`
    );
  }

  return {
    eligible: reasons.length === 0,
    nextStage: nextEvolutionStage(record.evolution),
    reasons,
    evidence,
    proofSnapshotId: proof?.latest?.id
  };
}

export function buildEvolutionCertificate(
  record: AgentRecord,
  eligibility: EvolutionEligibility,
  now = new Date().toISOString()
): EvolutionCertificate {
  if (!eligibility.eligible) {
    throw new Error(`evolution not eligible: ${eligibility.reasons.join("；")}`);
  }
  return {
    stage: eligibility.nextStage,
    certifiedAt: now,
    proofSnapshotId: eligibility.proofSnapshotId,
    evidence: { ...eligibility.evidence }
  };
}

export function nextEvolutionStage(existing?: EvolutionCertificate | null): string {
  const match = existing?.stage?.match(/^evo-(\d+)$/i);
  const current = match ? Number.parseInt(match[1] as string, 10) : 0;
  return `evo-${current + 1}`;
}

/** Display label for the badge, e.g. "EVO-1"; null when never certified. */
export function evoBadgeLabel(evolution?: EvolutionCertificate | null): string | null {
  if (!evolution?.stage) return null;
  return evolution.stage.toUpperCase();
}

/** Defensive parse for registry files and bundle manifests. */
export function normalizeEvolution(value: unknown): EvolutionCertificate | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const stageRaw = typeof record.stage === "string" ? record.stage.trim().toLowerCase() : "";
  const certifiedAt = typeof record.certifiedAt === "string" ? record.certifiedAt : "";
  if (!/^evo-\d+$/.test(stageRaw) || !certifiedAt) {
    return null;
  }
  const evidenceRaw =
    record.evidence && typeof record.evidence === "object" && !Array.isArray(record.evidence)
      ? (record.evidence as Record<string, unknown>)
      : {};
  const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    stage: stageRaw,
    certifiedAt,
    proofSnapshotId:
      typeof record.proofSnapshotId === "string" && record.proofSnapshotId
        ? record.proofSnapshotId
        : undefined,
    evidence: {
      growthRunsCompleted: num(evidenceRaw.growthRunsCompleted),
      factsIngested: num(evidenceRaw.factsIngested),
      taskDeltaImproved: num(evidenceRaw.taskDeltaImproved),
      citationsDelta: num(evidenceRaw.citationsDelta),
      curriculumDone: num(evidenceRaw.curriculumDone),
      curriculumTotal: num(evidenceRaw.curriculumTotal)
    }
  };
}

function factsIngestedBy(run: GrowthRunRecord): number {
  return run.rounds.reduce((sum, round) => sum + (round.newFactCount || 0), 0);
}
