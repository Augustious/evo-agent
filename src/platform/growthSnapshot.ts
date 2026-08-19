import type { AgentLlmBinding, EvolutionCertificate } from "./agentRecord.js";
import type { GrowthCharter } from "./growthCharter.js";
import type {
  AgentDetail,
  AgentOutputSummary,
  AgentRuntimeStatus,
  AgentSummary,
  GrowthMetrics,
  GrowthTimelineEvent
} from "./types.js";
import type { GrowthRunRecord } from "./growthLoopTypes.js";

export interface MemoryChunkLike {
  id: string;
  text: string;
  tags?: string[];
  createdAt?: string;
  factId?: string;
  sourceDocumentId?: string;
}

export interface GraphEntityLike {
  id: string;
  name: string;
  type: string;
  updatedAt?: string;
  createdAt?: string;
}

export interface GraphRelationLike {
  id: string;
  status?: string;
  type?: string;
}

export interface AgentProfileLike {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  persona: string;
  boundaries: string[];
  forbiddenActions: string[];
  reportingPrinciples: string[];
  charter?: GrowthCharter;
  learningGoals?: string[];
  llm?: AgentLlmBinding;
  evolution?: EvolutionCertificate | null;
}

export interface SmokeRunLike {
  id: string;
  generatedAt: string;
  filter?: string;
  summaries: Array<{
    topic: string;
    sourceCount: number;
    factCount: number;
    confidence: string;
    conflictCount?: number;
  }>;
}

export interface QaOutputLike {
  question: string;
  answer: string;
  confidence?: string;
  knowledgeStatus?: string;
  generatedAt?: string;
}

export interface BuildAgentDetailInput {
  profile: AgentProfileLike;
  chunks: MemoryChunkLike[];
  entities: GraphEntityLike[];
  relations: GraphRelationLike[];
  status?: AgentRuntimeStatus;
  smokeHistory?: SmokeRunLike[];
  growthRuns?: GrowthRunRecord[];
  lastQa?: QaOutputLike | null;
  taskStatusCounts?: Record<string, number>;
  activeRunId?: string;
  now?: string;
}

export function computeGrowthMetrics(
  chunks: MemoryChunkLike[],
  entities: GraphEntityLike[],
  relations: GraphRelationLike[]
): GrowthMetrics {
  const sourceChunks = chunks.filter((chunk) => isSourceChunk(chunk)).length;
  const factChunks = chunks.filter((chunk) => isFactChunk(chunk)).length;

  return {
    memoryChunks: chunks.length,
    sourceChunks,
    factChunks,
    graphEntities: entities.length,
    graphRelations: relations.length,
    conflictRelations: relations.filter((relation) => relation.status === "conflict").length
  };
}

function isSourceChunk(chunk: MemoryChunkLike): boolean {
  if (chunk.tags?.includes("source")) {
    return true;
  }
  if (isFactChunk(chunk)) {
    return false;
  }
  return Boolean(chunk.id.startsWith("memory-source-"));
}

function isFactChunk(chunk: MemoryChunkLike): boolean {
  return Boolean(chunk.factId) || Boolean(chunk.tags?.includes("fact")) || chunk.id.startsWith("memory-fact-") || /-fact-\d+$/i.test(chunk.id);
}

export function resolveUpdatedAt(
  chunks: MemoryChunkLike[],
  entities: GraphEntityLike[],
  fallback: string
): string {
  const timestamps = [
    ...chunks.map((chunk) => chunk.createdAt).filter((value): value is string => Boolean(value)),
    ...entities.map((entity) => entity.updatedAt || entity.createdAt).filter((value): value is string => Boolean(value))
  ];
  if (timestamps.length === 0) {
    return fallback;
  }
  return timestamps.reduce((latest, current) => (current > latest ? current : latest));
}

export function buildAgentSummary(input: BuildAgentDetailInput): AgentSummary {
  const now = input.now ?? new Date().toISOString();
  const metrics = computeGrowthMetrics(input.chunks, input.entities, input.relations);
  return {
    id: input.profile.id,
    name: input.profile.name,
    shortName: input.profile.shortName,
    domain: input.profile.domain,
    status: input.status ?? "idle",
    metrics,
    evolution: input.profile.evolution ?? null,
    updatedAt: resolveUpdatedAt(input.chunks, input.entities, now)
  };
}

export function buildAgentDetail(input: BuildAgentDetailInput): AgentDetail {
  const summary = buildAgentSummary(input);
  const growthRuns = [...(input.growthRuns ?? [])].sort((left, right) =>
    right.startedAt.localeCompare(left.startedAt)
  );
  return {
    summary,
    persona: input.profile.persona,
    boundaries: [...input.profile.boundaries],
    forbiddenActions: [...input.profile.forbiddenActions],
    reportingPrinciples: [...input.profile.reportingPrinciples],
    taskStatusCounts: input.taskStatusCounts,
    timeline: buildTimeline(input, growthRuns),
    recentOutputs: buildRecentOutputs(input, growthRuns),
    learningFocus: deriveLearningFocus(input, growthRuns),
    charter: input.profile.charter,
    llm: input.profile.llm,
    activeRunId: input.activeRunId,
    growthRuns: growthRuns.slice(0, 10)
  };
}

function buildTimeline(input: BuildAgentDetailInput, growthRuns: GrowthRunRecord[]): GrowthTimelineEvent[] {
  const events: GrowthTimelineEvent[] = [];

  for (const run of growthRuns) {
    const deltaChunks = run.finalMetrics.memoryChunks - run.initialMetrics.memoryChunks;
    const deltaEntities = run.finalMetrics.graphEntities - run.initialMetrics.graphEntities;
    events.push({
      id: `growth-${run.id}`,
      at: run.finishedAt ?? run.startedAt,
      kind: "learning",
      title: `成长循环：${run.topic}`,
      summary: `状态 ${run.status} · ${run.rounds.length} 轮 · 记忆 Δ${deltaChunks} · 实体 Δ${deltaEntities}`
    });
  }

  for (const run of input.smokeHistory ?? []) {
    const topicPreview = run.summaries
      .slice(0, 2)
      .map((item) => item.topic)
      .join(" · ");
    const totalSources = run.summaries.reduce((sum, item) => sum + item.sourceCount, 0);
    const totalFacts = run.summaries.reduce((sum, item) => sum + item.factCount, 0);
    events.push({
      id: `smoke-${run.id}`,
      at: run.generatedAt,
      kind: "smoke_run",
      title: run.filter ? `学习运行（过滤：${run.filter}）` : "扩展主题学习运行",
      summary: `${run.summaries.length} 个场景 · 来源 ${totalSources} · 事实 ${totalFacts}${topicPreview ? ` · ${topicPreview}` : ""}`
    });
  }

  if (input.lastQa) {
    events.push({
      id: `qa-${input.lastQa.generatedAt ?? "latest"}`,
      at: input.lastQa.generatedAt ?? input.now ?? new Date().toISOString(),
      kind: "qa",
      title: "记忆问答",
      summary: truncate(input.lastQa.question, 120)
    });
  }

  return events.sort((left, right) => right.at.localeCompare(left.at)).slice(0, 20);
}

function buildRecentOutputs(input: BuildAgentDetailInput, growthRuns: GrowthRunRecord[]): AgentOutputSummary[] {
  const outputs: AgentOutputSummary[] = [];

  for (const run of growthRuns) {
    if (run.report) {
      outputs.push({
        id: run.report.id,
        kind: "report",
        title: run.report.title,
        preview: run.report.preview,
        confidence: run.report.confidence,
        generatedAt: run.report.generatedAt
      });
    }
  }

  if (input.lastQa) {
    outputs.push({
      id: `qa-latest`,
      kind: "qa",
      title: truncate(input.lastQa.question, 80),
      preview: truncate(input.lastQa.answer, 280),
      confidence: input.lastQa.confidence,
      knowledgeStatus: input.lastQa.knowledgeStatus,
      generatedAt: input.lastQa.generatedAt ?? input.now ?? new Date().toISOString()
    });
  }

  for (const run of [...(input.smokeHistory ?? [])].reverse().slice(0, 3)) {
    for (const scenario of run.summaries.slice(0, 2)) {
      outputs.push({
        id: `smoke-${run.id}-${scenario.topic}`,
        kind: "briefing",
        title: scenario.topic,
        preview: `来源 ${scenario.sourceCount} · 事实 ${scenario.factCount} · 置信度 ${scenario.confidence}`,
        confidence: scenario.confidence,
        generatedAt: run.generatedAt
      });
    }
  }

  return outputs.slice(0, 8);
}

function deriveLearningFocus(input: BuildAgentDetailInput, growthRuns: GrowthRunRecord[]): string[] {
  const fromCharter = (input.profile.charter?.curriculum ?? [])
    .filter((item) => item.status !== "done")
    .sort((left, right) => left.priority - right.priority)
    .map((item) => item.topic)
    .filter(Boolean);
  const fromGrowth = growthRuns.map((run) => run.topic).filter(Boolean);
  const fromSmoke = (input.smokeHistory ?? [])
    .flatMap((run) => run.summaries.map((summary) => summary.topic))
    .filter(Boolean);
  const fromGoals = input.profile.learningGoals ?? [];
  const unique = [...new Set([...fromCharter, ...fromGrowth, ...fromSmoke, ...fromGoals])];
  if (unique.length > 0) {
    return unique.slice(0, 6);
  }

  return input.entities
    .slice(0, 6)
    .map((entity) => entity.name)
    .filter(Boolean);
}

function truncate(text: string, max: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) {
    return normalized;
  }
  return `${normalized.slice(0, max - 1)}…`;
}
