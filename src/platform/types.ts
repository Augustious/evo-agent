/**
 * Platform-level observatory types.
 * Vertical agents (e.g. DW-1) adapt into these shapes; UI must not depend on news-domain types.
 */

import type { AgentLlmBinding, EvolutionCertificate } from "./agentRecord.js";
import type { GrowthCharter } from "./growthCharter.js";
import type { GrowthRunRecord } from "./growthLoopTypes.js";

export type AgentRuntimeStatus = "idle" | "learning" | "blocked" | "failed";

export interface GrowthMetrics {
  memoryChunks: number;
  sourceChunks: number;
  factChunks: number;
  graphEntities: number;
  graphRelations: number;
  conflictRelations: number;
}

export interface AgentSummary {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  status: AgentRuntimeStatus;
  metrics: GrowthMetrics;
  /** Evolution certificate badge; null until real training is certified. */
  evolution?: EvolutionCertificate | null;
  updatedAt: string;
}

export interface GrowthTimelineEvent {
  id: string;
  at: string;
  kind: "smoke_run" | "qa" | "learning" | "report";
  title: string;
  summary: string;
}

export interface AgentOutputSummary {
  id: string;
  kind: "report" | "qa" | "briefing";
  title: string;
  preview: string;
  confidence?: string;
  knowledgeStatus?: string;
  generatedAt: string;
}

export interface AgentDetail {
  summary: AgentSummary;
  persona: string;
  boundaries: string[];
  forbiddenActions: string[];
  reportingPrinciples: string[];
  taskStatusCounts?: Record<string, number>;
  timeline: GrowthTimelineEvent[];
  recentOutputs: AgentOutputSummary[];
  learningFocus: string[];
  /** VC-7 Growth Charter when available on the agent record. */
  charter?: GrowthCharter;
  /** VC-8 Compute binding (no secrets). */
  llm?: AgentLlmBinding;
  activeRunId?: string;
  growthRuns: GrowthRunRecord[];
}
