import { runDw1GrowthCycle, type PersistableGraph, type PersistableMemory } from "../dw1/growthLoop.js";
import type { SearchAdapter } from "../dw1/types.js";
import { assertCapabilityAllowed } from "./capabilities.js";
import type { AgentRecord } from "./agentRecord.js";
import { upsertGrowthRun } from "./growthRunStore.js";
import type { CollaborationJob, CollaborationParticipantResult } from "./phase4Types.js";
import { createLlmClientFromBinding } from "./llmBinding.js";

export interface CollaborationRuntime {
  record: AgentRecord;
  memory: PersistableMemory;
  graph: PersistableGraph;
}

export interface RunCollaborationInput {
  goal: string;
  region?: string;
  evidenceAgent: CollaborationRuntime;
  contextAgent: CollaborationRuntime;
  searchAdapter: SearchAdapter;
  useLlm?: boolean;
  maxRoundsPerAgent?: number;
}

/**
 * Lightweight multi-agent collaboration:
 * 1) evidence agent learns/gathers on the goal
 * 2) context agent learns related macro/background framing
 * 3) synthesize a combined briefing (no external publish)
 */
export async function runCollaborationJob(input: RunCollaborationInput): Promise<CollaborationJob> {
  assertCapabilityAllowed("collaborate");
  assertCapabilityAllowed("learn");
  assertCapabilityAllowed("search");

  const startedAt = new Date().toISOString();
  const id = `collab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const participants: CollaborationParticipantResult[] = [];
  const job: CollaborationJob = {
    id,
    goal: input.goal.trim(),
    region: input.region,
    status: "running",
    participantAgentIds: [input.evidenceAgent.record.id, input.contextAgent.record.id],
    startedAt,
    participants
  };

  if (!job.goal) {
    return {
      ...job,
      status: "failed",
      finishedAt: new Date().toISOString(),
      error: "goal is required"
    };
  }

  try {
    const evidence = await runParticipant({
      runtime: input.evidenceAgent,
      role: "evidence",
      topic: input.goal,
      region: input.region,
      searchAdapter: input.searchAdapter,
      useLlm: input.useLlm,
      maxRounds: input.maxRoundsPerAgent ?? 1
    });
    participants.push(evidence);

    const contextTopic = input.region
      ? `${input.goal} macroeconomic policy context ${input.region}`
      : `${input.goal} macroeconomic policy context`;
    const context = await runParticipant({
      runtime: input.contextAgent,
      role: "context",
      topic: contextTopic,
      region: input.region,
      searchAdapter: input.searchAdapter,
      useLlm: input.useLlm,
      maxRounds: input.maxRoundsPerAgent ?? 1
    });
    participants.push(context);

    job.synthesis = {
      title: `协作简报：${input.goal}`,
      confidence: deriveConfidence(participants),
      body: [
        `目标：${input.goal}`,
        input.region ? `区域：${input.region}` : undefined,
        "",
        `【证据 Agent · ${input.evidenceAgent.record.shortName}】`,
        evidence.summary,
        "",
        `【背景 Agent · ${input.contextAgent.record.shortName}】`,
        context.summary,
        "",
        "说明：本简报由平台协作编排合成，不构成投资建议，不得自动对外发稿。"
      ]
        .filter((line): line is string => Boolean(line))
        .join("\n")
    };

    job.status = participants.every((item) => item.status === "completed") ? "completed" : "failed";
    job.finishedAt = new Date().toISOString();
    if (job.status === "failed") {
      job.error = participants
        .filter((item) => item.status === "failed")
        .map((item) => `${item.agentId}: ${item.error || "failed"}`)
        .join("; ");
    }
    return job;
  } catch (error) {
    job.status = "failed";
    job.finishedAt = new Date().toISOString();
    job.error = error instanceof Error ? error.message : String(error);
    return job;
  }
}

async function runParticipant(input: {
  runtime: CollaborationRuntime;
  role: CollaborationParticipantResult["role"];
  topic: string;
  region?: string;
  searchAdapter: SearchAdapter;
  useLlm?: boolean;
  maxRounds: number;
}): Promise<CollaborationParticipantResult> {
  const llmResolved =
    input.useLlm === false ? undefined : createLlmClientFromBinding(input.runtime.record.llm);
  const beforeChunks = input.runtime.memory.list().length;
  const beforeEntities = input.runtime.graph.listEntities().length;

  const run = await runDw1GrowthCycle({
    charter: input.runtime.record.charter,
    growthKind: input.runtime.record.growthKind,    agentId: input.runtime.record.id,
    topic: input.topic,
    region: input.region,
    memory: input.runtime.memory,
    graph: input.runtime.graph,
    searchAdapter: input.searchAdapter,
    llm: llmResolved
      ? {
          client: llmResolved.client,
          provider: llmResolved.provider,
          model: llmResolved.model,
          useForFacts: true
        }
      : undefined,
    options: {
      maxRounds: input.maxRounds,
      maxSourcesPerRound: 3,
      timeoutMs: 90_000
    }
  });
  await upsertGrowthRun(input.runtime.record.growthRunsFile, run);

  return {
    agentId: input.runtime.record.id,
    role: input.role,
    growthRunId: run.id,
    status: run.status === "completed" ? "completed" : "failed",
    summary: run.report?.preview || run.rounds.map((round) => `${round.taskTitle}: +${round.newFactCount} facts`).join("；") || run.error || "no output",
    metricsDelta: {
      memoryChunks: run.finalMetrics.memoryChunks - beforeChunks,
      graphEntities: run.finalMetrics.graphEntities - beforeEntities
    },
    error: run.error
  };
}

function deriveConfidence(participants: CollaborationParticipantResult[]): string {
  if (participants.some((item) => item.status !== "completed")) {
    return "low";
  }
  return "medium";
}
