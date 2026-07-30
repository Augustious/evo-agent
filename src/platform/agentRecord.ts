import type { AgentRuntimeStatus } from "./types.js";

export type AgentGrowthKind = "news_research";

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
  growthKind?: AgentGrowthKind;
  llm?: AgentLlmBinding;
}

export interface AgentRuntimeView {
  record: AgentRecord;
  status: AgentRuntimeStatus;
  activeRunId?: string;
}
