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
  curriculumItemId?: string;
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
  report?: {
    id: string;
    title: string;
    preview: string;
    confidence: string;
    generatedAt: string;
  };
  error?: string;
}

export interface CurriculumItem {
  id: string;
  topic: string;
  priority: number;
  doneWhen: string;
  status: "pending" | "in_progress" | "done";
}

export interface GrowthCharter {
  version: 1;
  valueOutcomes: string[];
  curriculum: CurriculumItem[];
  evalSuite: Array<{ id: string; question: string; tag: string }>;
  strategyHints: {
    outputStyle?: string;
    sourcePreferences?: string[];
    notes?: string[];
  };
  compiledFrom: "seed" | "draft" | "user" | "legacy";
  confirmedAt?: string;
}

export interface AgentLlmBinding {
  provider: "env_default" | "ollama" | "openai_compatible";
  model?: string;
  baseUrl?: string;
  apiKeyEnv?: string;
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
  charter?: GrowthCharter;
  llm?: AgentLlmBinding;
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

export async function draftGrowthCharter(input: {
  domain: string;
  persona?: string;
  learningGoals?: string[];
  valueOutcomes?: string[];
  evalSuite?: Array<{ id: string; question: string; tag: string }>;
}): Promise<GrowthCharter> {
  const response = await fetch("/api/agents/charter/draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { charter: GrowthCharter };
  return data.charter;
}

export async function createAgent(input: {
  name: string;
  shortName: string;
  domain: string;
  persona: string;
  learningGoals?: string[];
  evalSuite?: Array<{ id: string; question: string; tag: string }>;
  charter?: GrowthCharter;
  charterConfirmed?: boolean;
  growthKind?: "news_research" | "general_research";
  llm?: AgentLlmBinding;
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

export async function updateAgentLlm(
  agentId: string,
  llm: AgentLlmBinding
): Promise<{ llm: AgentLlmBinding; resolved: { provider: string; model: string } }> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/llm`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ llm })
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as {
    agent: { llm: AgentLlmBinding };
    resolved: { provider: string; model: string };
  };
  return { llm: data.agent.llm, resolved: data.resolved };
}

export async function exportAgentBundle(agentId: string): Promise<{
  bundle: unknown;
  storage: {
    compute: AgentLlmBinding;
    asset: {
      memoryFile: string;
      graphFile: string;
      growthRunsFile: string;
      proofFile: string;
    };
    note: string;
  };
}> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/bundle`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return response.json() as Promise<{
    bundle: unknown;
    storage: {
      compute: AgentLlmBinding;
      asset: {
        memoryFile: string;
        graphFile: string;
        growthRunsFile: string;
        proofFile: string;
      };
      note: string;
    };
  }>;
}

export async function importAgentBundle(input: {
  bundle: unknown;
  shortName?: string;
  id?: string;
}): Promise<{ agent: { id: string; shortName: string }; imported: { memoryChunks: number; entities: number } }> {
  const response = await fetch("/api/agents/bundle/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return response.json() as Promise<{
    agent: { id: string; shortName: string };
    imported: { memoryChunks: number; entities: number };
  }>;
}

export async function runCrossModelCheck(
  agentId: string,
  input?: { question?: string; alternateLlm?: AgentLlmBinding }
): Promise<{
  ok: boolean;
  note: string;
  primary: { provider: string; model: string; knowledgeStatus: string; citations: number };
  alternate: { provider: string; model: string; knowledgeStatus: string; citations: number };
}> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/cross-model-check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input ?? {})
  });
  const data = (await response.json()) as {
    ok?: boolean;
    note?: string;
    error?: string;
    primary?: { provider: string; model: string; knowledgeStatus: string; citations: number };
    alternate?: { provider: string; model: string; knowledgeStatus: string; citations: number };
  };
  if (!data.primary || !data.alternate) {
    throw new Error(data.error || data.note || (await readError(response)));
  }
  return {
    ok: Boolean(data.ok),
    note: data.note || "",
    primary: data.primary,
    alternate: data.alternate
  };
}

export async function probeAgentLlm(
  agentId: string,
  llm?: AgentLlmBinding
): Promise<{
  ok: boolean;
  provider: string;
  model: string;
  latencyMs: number;
  preview?: string;
  error?: string;
}> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/llm/probe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(llm ? { llm } : {})
  });
  const data = (await response.json()) as {
    probe?: {
      ok: boolean;
      provider: string;
      model: string;
      latencyMs: number;
      preview?: string;
      error?: string;
    };
    error?: string;
  };
  if (!data.probe) {
    throw new Error(data.error || (await readError(response)));
  }
  return data.probe;
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}
