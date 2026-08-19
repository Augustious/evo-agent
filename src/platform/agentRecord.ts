import type { GrowthCharter } from "./growthCharter.js";
import type { EvalQuestion } from "./growthProof.js";
import type { AgentRuntimeStatus } from "./types.js";

export type AgentGrowthKind = "news_research" | "general_research";

export type AgentLlmProvider = "env_default" | "ollama" | "openai_compatible";

export interface AgentLlmBinding {
  provider: AgentLlmProvider;
  model?: string;
  baseUrl?: string;
  /** Name of env var holding API key; never store raw secrets in registry. */
  apiKeyEnv?: string;
}

/** Evidence captured at certification time; proves the training was real. */
export interface EvolutionEvidence {
  /** Completed growth runs with fact ingestion (since previous certificate). */
  growthRunsCompleted: number;
  /** Total new facts ingested by those runs. */
  factsIngested: number;
  /** Eval questions with statusImproved or positive citations delta. */
  taskDeltaImproved: number;
  /** Sum of per-question citation deltas in the latest comparison. */
  citationsDelta: number;
  curriculumDone: number;
  curriculumTotal: number;
}

/** Stage certificate ("learning diploma"). Badge only — never renames the agent id. */
export interface EvolutionCertificate {
  /** Lowercase stage id, e.g. "evo-1", "evo-2". */
  stage: string;
  certifiedAt: string;
  /** Growth-proof latest snapshot backing this certificate. */
  proofSnapshotId?: string;
  evidence: EvolutionEvidence;
}

export interface AgentRecord {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  persona: string;
  boundaries: string[];
  forbiddenActions: string[];
  reportingPrinciples: string[];
  learningGoals: string[];
  /** Per-agent acceptance questions for Task Delta growth proof (VC-6). */
  evalSuite: EvalQuestion[];
  /** Executable growth charter compiled from definition (VC-7). */
  charter: GrowthCharter;
  growthKind: AgentGrowthKind;
  llm: AgentLlmBinding;
  /** Latest earned evolution certificate; null until first real training is certified. */
  evolution?: EvolutionCertificate | null;
  memoryFile: string;
  graphFile: string;
  growthRunsFile: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAgentInput {
  id?: string;
  name: string;
  shortName: string;
  domain: string;
  persona: string;
  boundaries?: string[];
  forbiddenActions?: string[];
  reportingPrinciples?: string[];
  learningGoals?: string[];
  evalSuite?: EvalQuestion[];
  charter?: GrowthCharter;
  /** UI/API must set true after user reviews the drafted charter. */
  charterConfirmed?: boolean;
  growthKind?: AgentGrowthKind;
  llm?: AgentLlmBinding;
  /** Bundle import carries the source asset's certificate (provenance). */
  evolution?: EvolutionCertificate | null;
}

export interface AgentRuntimeView {
  record: AgentRecord;
  status: AgentRuntimeStatus;
  activeRunId?: string;
}
