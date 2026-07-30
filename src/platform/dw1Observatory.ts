import { dreamwestOneProfile } from "../dw1/profile.js";
import type { ControlledResearchAnswer } from "../dw1/memoryResearch.js";
import type { MemoryAnswer } from "../dw1/types.js";
import type { SmokeRunRecord } from "../dw1/smokeHistory.js";
import type { GraphEntity, GraphRelation, MemoryChunk } from "../dw1/types.js";
import { buildAgentDetail, buildAgentSummary, type QaOutputLike } from "./growthSnapshot.js";
import type { GrowthRunRecord } from "./growthLoopTypes.js";
import type { AgentDetail, AgentRuntimeStatus, AgentSummary } from "./types.js";

export interface Dw1ObservatoryStores {
  chunks: MemoryChunk[];
  entities: GraphEntity[];
  relations: GraphRelation[];
  smokeHistory?: SmokeRunRecord[];
  growthRuns?: GrowthRunRecord[];
  lastAnswer?: MemoryAnswer | ControlledResearchAnswer | null;
  status?: AgentRuntimeStatus;
  activeRunId?: string;
  taskStatusCounts?: Record<string, number>;
}

export function listDw1AgentSummary(stores: Dw1ObservatoryStores): AgentSummary {
  return buildAgentSummary({
    profile: dreamwestOneProfile,
    chunks: stores.chunks,
    entities: stores.entities,
    relations: stores.relations,
    status: stores.status ?? deriveStatus(stores),
    smokeHistory: stores.smokeHistory,
    growthRuns: stores.growthRuns,
    lastQa: toQaOutput(stores.lastAnswer),
    activeRunId: stores.activeRunId
  });
}

export function getDw1AgentDetail(stores: Dw1ObservatoryStores): AgentDetail {
  return buildAgentDetail({
    profile: dreamwestOneProfile,
    chunks: stores.chunks,
    entities: stores.entities,
    relations: stores.relations,
    status: stores.status ?? deriveStatus(stores),
    smokeHistory: stores.smokeHistory,
    growthRuns: stores.growthRuns,
    lastQa: toQaOutput(stores.lastAnswer),
    taskStatusCounts: stores.taskStatusCounts,
    activeRunId: stores.activeRunId
  });
}

export function listRegisteredAgentSummaries(stores: Dw1ObservatoryStores): AgentSummary[] {
  return [listDw1AgentSummary(stores)];
}

function deriveStatus(stores: Dw1ObservatoryStores): AgentRuntimeStatus {
  if (stores.activeRunId || stores.growthRuns?.some((run) => run.status === "running")) {
    return "learning";
  }
  return "idle";
}

function toQaOutput(
  answer: MemoryAnswer | ControlledResearchAnswer | null | undefined
): QaOutputLike | null {
  if (!answer) {
    return null;
  }
  return {
    question: answer.question,
    answer: answer.answer,
    confidence: answer.confidence,
    knowledgeStatus: answer.knowledgeStatus,
    generatedAt: answer.generatedAt
  };
}
