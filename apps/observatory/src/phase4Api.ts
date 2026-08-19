export interface CollaborationJob {
  id: string;
  goal: string;
  region?: string;
  status: "pending" | "running" | "completed" | "failed";
  participantAgentIds: string[];
  startedAt: string;
  finishedAt?: string;
  participants: Array<{
    agentId: string;
    role: string;
    status: string;
    summary: string;
    growthRunId?: string;
    error?: string;
  }>;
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
  autoReviewMode: "human_only" | "hybrid" | "autonomy_preferred";
  lastTickAt?: string;
  lastJobIds: string[];
  updatedAt: string;
}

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
  confidence?: number;
  signals?: string[];
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

export async function startCollaboration(input: {
  goal: string;
  region?: string;
  evidenceAgentId?: string;
  contextAgentId?: string;
  maxRoundsPerAgent?: number;
}): Promise<CollaborationJob> {
  const response = await fetch("/api/collaboration/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { job: CollaborationJob };
  return data.job;
}

export async function fetchCollaborationJob(jobId: string): Promise<CollaborationJob> {
  const response = await fetch(`/api/collaboration/jobs/${encodeURIComponent(jobId)}`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { job: CollaborationJob };
  return data.job;
}

export async function fetchCollaborationJobs(): Promise<CollaborationJob[]> {
  const response = await fetch("/api/collaboration/jobs");
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { jobs: CollaborationJob[] };
  return data.jobs;
}

export async function fetchAutonomy(): Promise<AutonomyState> {
  const response = await fetch("/api/autonomy");
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { state: AutonomyState };
  return data.state;
}

export async function updateAutonomy(input: {
  enabled?: boolean;
  intervalMinutes?: number;
  maxAgentsPerTick?: number;
  autoReviewMode?: AutonomyState["autoReviewMode"];
}): Promise<AutonomyState> {
  const response = await fetch("/api/autonomy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { state: AutonomyState };
  return data.state;
}

export async function triggerAutonomyTick(force = false): Promise<{
  state: AutonomyState;
  triggeredAgentIds?: string[];
  skippedReason?: string;
}> {
  const response = await fetch("/api/autonomy/tick", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ force })
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return response.json() as Promise<{
    state: AutonomyState;
    triggeredAgentIds?: string[];
    skippedReason?: string;
  }>;
}

export async function fetchReviewQueue(
  status?: ReviewQueueItem["status"]
): Promise<ReviewQueueItem[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  const response = await fetch(`/api/review-queue${query}`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { items: ReviewQueueItem[] };
  return data.items;
}

export async function resolveReviewItem(
  itemId: string,
  status: "accepted" | "rejected"
): Promise<ReviewQueueItem> {
  const response = await fetch(`/api/review-queue/${encodeURIComponent(itemId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status })
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const data = (await response.json()) as { item: ReviewQueueItem };
  return data.item;
}
