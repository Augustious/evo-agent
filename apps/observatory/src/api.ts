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
  status: "running" | "completed" | "failed";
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
  report?: {
    id: string;
    title: string;
    preview: string;
    confidence: string;
    generatedAt: string;
  };
  error?: string;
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
  activeRunId?: string;
  growthRuns: GrowthRunRecord[];
}

export async function fetchAgents(): Promise<AgentSummary[]> {
  const response = await fetch("/api/agents");
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { agents: AgentSummary[] };
  return data.agents;
}

export async function fetchAgentDetail(agentId: string): Promise<AgentDetail> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { agent: AgentDetail };
  return data.agent;
}

export async function startGrowthRun(
  agentId: string,
  input: { topic: string; region?: string; maxRounds?: number; useLlm?: boolean }
): Promise<GrowthRunRecord> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/growth/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { run: GrowthRunRecord };
  return data.run;
}

export async function fetchGrowthRun(agentId: string, runId: string): Promise<GrowthRunRecord> {
  const response = await fetch(
    `/api/agents/${encodeURIComponent(agentId)}/growth/runs/${encodeURIComponent(runId)}`
  );
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { run: GrowthRunRecord };
  return data.run;
}

export async function createAgent(input: {
  name: string;
  shortName: string;
  domain: string;
  persona: string;
  learningGoals?: string[];
}): Promise<unknown> {
  const response = await fetch("/api/agents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return response.json();
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}
