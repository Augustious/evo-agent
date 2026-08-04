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
}

export interface AgentRuntimeView {
  record: AgentRecord;
  status: AgentRuntimeStatus;
  activeRunId?: string;
}
