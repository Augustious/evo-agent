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
  /** VC-8: curriculum item advanced by this round, when planned from Charter. */
  curriculumItemId?: string;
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
  /** VC-8 planning metadata */
  learningPlan?: {
    strategy: "news_research" | "general_research";
    source: "curriculum" | "news_fallback" | "general_fallback";
    focusCurriculumIds: string[];
  };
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
