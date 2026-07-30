import type { GrowthMetrics } from "./types.js";

export type GrowthRunStatus = "running" | "completed" | "failed";

export interface GrowthRoundRecord {
  index: number;
  taskId: string;
  taskTitle: string;
  status: "completed" | "failed" | "skipped";
  queriesUsed: string[];
  newSourceCount: number;
  newFactCount: number;
  metricsBefore: GrowthMetrics;
  metricsAfter: GrowthMetrics;
  notes: string[];
  startedAt: string;
  finishedAt: string;
  error?: string;
}

export interface GrowthRunRecord {
  id: string;
  agentId: string;
  topic: string;
  region?: string;
  status: GrowthRunStatus;
  startedAt: string;
  finishedAt?: string;
  rounds: GrowthRoundRecord[];
  initialMetrics: GrowthMetrics;
  finalMetrics: GrowthMetrics;
  llm?: {
    provider: string;
    model: string;
    usedForFacts: boolean;
  };
  reviewFlags?: Array<{
    factId: string;
    statement: string;
    reasons: string[];
  }>;
  report?: {
    id: string;
    title: string;
    preview: string;
    confidence: string;
    generatedAt: string;
  };
  error?: string;
}

export interface GrowthLoopOptions {
  /** Learning task rounds before final report. Default 2. Hard ceiling 3. */
  maxRounds?: number;
  /** Max sources kept per round after collection. Default 4. Hard ceiling 8. */
  maxSourcesPerRound?: number;
  /** Whole run budget in ms. Default 120000. */
  timeoutMs?: number;
}

export interface StartGrowthRunInput {
  topic: string;
  region?: string;
  options?: GrowthLoopOptions;
}
