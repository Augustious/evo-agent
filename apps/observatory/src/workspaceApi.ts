export type AgentRuntimeStatus = "idle" | "learning" | "blocked" | "failed";

export interface GrowthMetrics {
  memoryChunks: number;
  sourceChunks: number;
  factChunks: number;
  graphEntities: number;
  graphRelations: number;
  conflictRelations: number;
}

export interface EvolutionCertificate {
  stage: string;
  certifiedAt: string;
  proofSnapshotId?: string;
  evidence: {
    growthRunsCompleted: number;
    factsIngested: number;
    taskDeltaImproved: number;
    citationsDelta: number;
    curriculumDone: number;
    curriculumTotal: number;
  };
}

export interface AgentCatalogCard {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  personaSummary: string;
  scenarios: string[];
  capabilities: Array<"ask" | "report" | "collaborate" | "auto_review">;
  boundaries: string[];
  forbiddenSummary: string[];
  status: AgentRuntimeStatus;
  metrics: GrowthMetrics;
  growthBadge: string;
  evolution?: EvolutionCertificate | null;
  latestOutputTitle?: string;
  updatedAt: string;
}

export interface AskCitation {
  chunkId: string;
  text: string;
  score: number;
  kind: string;
  title?: string;
  url?: string;
  sourceName?: string;
}

export interface AskResult {
  agentId: string;
  question: string;
  knowledgeStatus: string;
  confidence: string;
  answer: string;
  knownFromMemory: string[];
  knowledgeGaps: string[];
  citations: AskCitation[];
  graphEvidence: Array<{ type?: string; summary?: string; text?: string }>;
  suggestedLearningQueries: string[];
  researchPerformed: boolean;
  learning: boolean;
  memoryChunks: number;
  graphEntities: number;
  llm?: {
    provider: string;
    model: string;
  };
}

export interface GrowthProofComparison {
  questionId: string;
  question: string;
  before?: {
    knowledgeStatus: string;
    confidence: string;
    citationCount: number;
    answerPreview: string;
  };
  after?: {
    knowledgeStatus: string;
    confidence: string;
    citationCount: number;
    answerPreview: string;
  };
  statusImproved: boolean;
  citationsDelta: number;
  note: string;
}

export interface EvalQuestion {
  id: string;
  question: string;
  tag: string;
}

export interface GrowthProofState {
  agentId: string;
  baseline?: {
    createdAt: string;
    metrics: { answered: number; partial: number; gap: number; avgCitations: number };
  };
  latest?: {
    createdAt: string;
    metrics: { answered: number; partial: number; gap: number; avgCitations: number };
  };
  comparison?: GrowthProofComparison[];
  judgmentStats?: {
    pendingReview: number;
    autonomyResolved: number;
    humanResolved: number;
    humanOverrides: number;
  };
  updatedAt: string;
}

export interface GrowthProofResponse {
  proof: GrowthProofState | null;
  evalSuite: EvalQuestion[];
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

export async function fetchCatalog(): Promise<AgentCatalogCard[]> {
  const response = await fetch("/api/workspace/catalog");
  if (!response.ok) throw new Error(await readError(response));
  const data = (await response.json()) as { agents: AgentCatalogCard[] };
  return data.agents;
}

export async function askAgent(
  agentId: string,
  input: { question: string; research?: boolean }
): Promise<AskResult> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json() as Promise<AskResult>;
}

export async function fetchGrowthProof(agentId: string): Promise<GrowthProofResponse> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/growth-proof`);
  if (!response.ok) throw new Error(await readError(response));
  const data = (await response.json()) as {
    proof: GrowthProofState | null;
    evalSuite?: EvalQuestion[];
  };
  return { proof: data.proof, evalSuite: data.evalSuite ?? [] };
}

export async function runGrowthProof(
  agentId: string,
  action: "baseline" | "compare"
): Promise<{ proof: GrowthProofState; evalSuite: EvalQuestion[] }> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/growth-proof`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action })
  });
  if (!response.ok) throw new Error(await readError(response));
  const data = (await response.json()) as {
    proof: GrowthProofState;
    evalSuite?: EvalQuestion[];
  };
  return { proof: data.proof, evalSuite: data.evalSuite ?? [] };
}
