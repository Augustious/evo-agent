import { FileRagStore } from "../dw1/memory.js";
import { FileGraphStore } from "../dw1/graphStore.js";
import type { AgentRecord } from "./agentRecord.js";
import { buildAgentDetail, buildAgentSummary } from "./growthSnapshot.js";
import { readGrowthRuns } from "./growthRunStore.js";
import type { AgentDetail, AgentRuntimeStatus, AgentSummary } from "./types.js";
import type { GrowthRunRecord } from "./growthLoopTypes.js";

export async function loadAgentSummary(
  record: AgentRecord,
  options: { status?: AgentRuntimeStatus; activeRunId?: string } = {}
): Promise<AgentSummary> {
  const { chunks, entities, relations, growthRuns } = await loadAgentStores(record);
  return buildAgentSummary({
    profile: record,
    chunks,
    entities,
    relations,
    growthRuns,
    status: options.status ?? "idle",
    activeRunId: options.activeRunId
  });
}

export async function loadAgentDetail(
  record: AgentRecord,
  options: {
    status?: AgentRuntimeStatus;
    activeRunId?: string;
    lastQa?: {
      question: string;
      answer: string;
      confidence?: string;
      knowledgeStatus?: string;
      generatedAt?: string;
    } | null;
  } = {}
): Promise<AgentDetail> {
  const { chunks, entities, relations, growthRuns } = await loadAgentStores(record);
  return buildAgentDetail({
    profile: record,
    chunks,
    entities,
    relations,
    growthRuns,
    status: options.status ?? "idle",
    activeRunId: options.activeRunId,
    lastQa: options.lastQa ?? null
  });
}

export async function listAgentSummaries(
  records: AgentRecord[],
  active: { agentId?: string; runId?: string } = {}
): Promise<AgentSummary[]> {
  const summaries: AgentSummary[] = [];
  for (const record of records) {
    const isActive = active.agentId === record.id;
    summaries.push(
      await loadAgentSummary(record, {
        status: isActive ? "learning" : "idle",
        activeRunId: isActive ? active.runId : undefined
      })
    );
  }
  return summaries;
}

async function loadAgentStores(record: AgentRecord): Promise<{
  chunks: Awaited<ReturnType<FileRagStore["list"]>>;
  entities: ReturnType<FileGraphStore["listEntities"]>;
  relations: ReturnType<FileGraphStore["listRelations"]>;
  growthRuns: GrowthRunRecord[];
}> {
  const memory = await FileRagStore.open(record.memoryFile);
  const graph = await FileGraphStore.open(record.graphFile);
  const growthRuns = await readGrowthRuns(record.growthRunsFile);
  return {
    chunks: memory.list(),
    entities: graph.listEntities(),
    relations: graph.listRelations(),
    growthRuns
  };
}
