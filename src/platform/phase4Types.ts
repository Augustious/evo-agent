import type { GrowthMetrics } from "./types.js";

export type CollaborationStatus = "pending" | "running" | "completed" | "failed";

export interface CollaborationParticipantResult {
  agentId: string;
  role: "evidence" | "context" | "synthesis";
  growthRunId?: string;
  status: "completed" | "failed" | "skipped";
  summary: string;
  metricsDelta?: {
    memoryChunks: number;
    graphEntities: number;
  };
  error?: string;
}

export interface CollaborationJob {
  id: string;
  goal: string;
  region?: string;
  status: CollaborationStatus;
  participantAgentIds: string[];
  startedAt: string;
  finishedAt?: string;
  participants: CollaborationParticipantResult[];
  synthesis?: {
    title: string;
    body: string;
    confidence: string;
  };
  error?: string;
}

export interface AutonomyState {
  enabled: boolean;
  intervalMinutes: number;
  maxAgentsPerTick: number;
  /** human_only | hybrid (default) | autonomy_preferred */
  autoReviewMode: AutoReviewMode;
  lastTickAt?: string;
  lastJobIds: string[];
  updatedAt: string;
}

export type AutoReviewMode = "human_only" | "hybrid" | "autonomy_preferred";

export interface ReviewQueueItem {
  id: string;
  agentId: string;
  factId: string;
  statement: string;
  reasons: string[];
  createdAt: string;
  status: "needs_review" | "accepted" | "rejected";
  resolvedBy?: "human" | "autonomy";
  resolvedAt?: string;
  resolutionNote?: string;
  /** Autonomous (or mirrored) confidence 0..1 when adjudicated. */
  confidence?: number;
  signals?: string[];
}
