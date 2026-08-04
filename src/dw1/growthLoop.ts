import { extractFactsFromSources, verifyFacts } from "./factVerification.js";
import { ingestFactsIntoGraph } from "./graphExtraction.js";
import type { FileGraphStore, InMemoryGraphStore } from "./graphStore.js";
import { combineHeuristicAndLlmFacts, extractFactsFromSourcesWithLlm } from "./llmFactExtraction.js";
import type { LlmClient } from "./llm.js";
import type { WritableMemoryStore } from "./memoryResearch.js";
import { dreamwestOneProfile } from "./profile.js";
import { generateNewsReport } from "./reporting.js";
import { reviewFactsForIngestWithOptionalLlm, summarizeReviewReport } from "./reviewer.js";
import { collectSources } from "./sourcePipeline.js";
import type { ExtractedFact, NewsTask, SearchAdapter, SourceDocument } from "./types.js";
import type { AgentGrowthKind } from "../platform/agentRecord.js";
import { assertCapabilityAllowed } from "../platform/capabilities.js";
import type { GrowthCharter } from "../platform/growthCharter.js";
import { computeGrowthMetrics } from "../platform/growthSnapshot.js";
import type {
  GrowthLoopOptions,
  GrowthRoundRecord,
  GrowthRunRecord,
  StartGrowthRunInput
} from "../platform/growthLoopTypes.js";
import {
  planLearningTasks,
  type PlannedLearningTask
} from "../platform/planLearningTasks.js";
import type { Neo4jGraphStore } from "./neo4jGraphStore.js";

const HARD_MAX_ROUNDS = 3;
const HARD_MAX_SOURCES = 8;
const DEFAULT_TIMEOUT_MS = 120_000;

export type PersistableMemory = WritableMemoryStore & {
  list(): Array<{ id: string; text: string; tags?: string[]; createdAt?: string; factId?: string }>;
  persist?: () => Promise<void>;
};

export type PersistableGraph = (InMemoryGraphStore | FileGraphStore | Neo4jGraphStore) & {
  persist?: () => Promise<void>;
};

export interface Dw1GrowthLoopInput extends StartGrowthRunInput {
  agentId?: string;
  runId?: string;
  memory: PersistableMemory;
  graph: PersistableGraph;
  searchAdapter: SearchAdapter;
  knownSources?: SourceDocument[];
  knownFacts?: ExtractedFact[];
  /** VC-7/8: when present, unfinished curriculum drives task planning. */
  charter?: GrowthCharter | null;
  growthKind?: AgentGrowthKind;
  llm?: {
    client: LlmClient;
    provider: string;
    model: string;
    /** Default true when client provided. */
    useForFacts?: boolean;
  };
}

/**
 * One schedulable DW-1 growth cycle:
 * plan tasks → explore selected learning tasks → ingest memory/graph → emit report.
 * Hard-capped rounds/sources/timeout. Does not run unbounded crawls.
 */
export async function runDw1GrowthCycle(input: Dw1GrowthLoopInput): Promise<GrowthRunRecord> {
  assertCapabilityAllowed("learn");
  assertCapabilityAllowed("search");
  const topic = input.topic.trim();
  if (!topic) {
    throw new Error("topic is required");
  }

  const options = normalizeOptions(input.options);
  const startedAt = new Date().toISOString();
  const runId =
    input.runId?.trim() ||
    `growth-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const initialMetrics = snapshotMetrics(input.memory, input.graph);
  const accumulatedSources = [...(input.knownSources ?? [])];
  const accumulatedFacts = [...(input.knownFacts ?? [])];
  const deadline = Date.now() + options.timeoutMs;
  const useLlmFacts = Boolean(input.llm?.client) && input.llm?.useForFacts !== false;
  const reviewFlags: NonNullable<GrowthRunRecord["reviewFlags"]> = [];

  const run: GrowthRunRecord = {
    id: runId,
    agentId: input.agentId?.trim() || dreamwestOneProfile.id,
    topic,
    region: input.region,
    status: "running",
    startedAt,
    rounds: [],
    initialMetrics,
    finalMetrics: initialMetrics,
    llm: input.llm
      ? {
          provider: input.llm.provider,
          model: input.llm.model,
          usedForFacts: useLlmFacts
        }
      : undefined,
    reviewFlags
  };

  try {
    const learningPlan = planLearningTasks({
      topic,
      region: input.region,
      charter: input.charter,
      growthKind: input.growthKind,
      maxRounds: options.maxRounds
    });
    run.learningPlan = {
      strategy: learningPlan.strategy,
      source: learningPlan.source,
      focusCurriculumIds: learningPlan.focusCurriculumIds
    };
    const learningTasks = learningPlan.tasks;

    for (const [index, task] of learningTasks.entries()) {
      if (Date.now() > deadline) {
        run.rounds.push(timeoutSkippedRound(index, task, snapshotMetrics(input.memory, input.graph)));
        break;
      }

      const round = await executeLearningRound({
        index,
        task,
        memory: input.memory,
        graph: input.graph,
        searchAdapter: input.searchAdapter,
        maxSources: options.maxSourcesPerRound,
        accumulatedSources,
        accumulatedFacts,
        deadline,
        llm: useLlmFacts && input.llm ? input.llm.client : undefined,
        reviewFlags
      });
      run.rounds.push(round);
    }

    const verificationResults = accumulatedFacts.length > 0 ? verifyFacts(accumulatedFacts) : [];
    if (accumulatedSources.length > 0) {
      const report = generateNewsReport({
        task: { topic, region: input.region, timeRange: "latest", reportType: "impact_analysis" },
        facts: accumulatedFacts,
        sources: accumulatedSources,
        verificationResults
      });
      run.report = {
        id: report.id,
        title: report.title,
        preview: `${report.lead}\n\n${report.body}`.slice(0, 400),
        confidence: report.confidence,
        generatedAt: report.generatedAt
      };
    }

    if (input.memory.persist) {
      await input.memory.persist();
    }
    if (input.graph.persist) {
      await input.graph.persist();
    }

    run.status = "completed";
    run.finishedAt = new Date().toISOString();
    run.finalMetrics = snapshotMetrics(input.memory, input.graph);
    return run;
  } catch (error) {
    run.status = "failed";
    run.finishedAt = new Date().toISOString();
    run.finalMetrics = snapshotMetrics(input.memory, input.graph);
    run.error = error instanceof Error ? error.message : String(error);
    return run;
  }
}

async function executeLearningRound(input: {
  index: number;
  task: PlannedLearningTask;
  memory: PersistableMemory;
  graph: PersistableGraph;
  searchAdapter: SearchAdapter;
  maxSources: number;
  accumulatedSources: SourceDocument[];
  accumulatedFacts: ExtractedFact[];
  deadline: number;
  llm?: LlmClient;
  reviewFlags: NonNullable<GrowthRunRecord["reviewFlags"]>;
}): Promise<GrowthRoundRecord> {
  const startedAt = new Date().toISOString();
  const metricsBefore = snapshotMetrics(input.memory, input.graph);
  const notes: string[] = [];
  const queriesUsed = input.task.queries.slice(0, 2);
  const curriculumItemId = input.task.curriculumItemId;

  try {
    if (Date.now() > input.deadline) {
      return {
        index: input.index,
        taskId: input.task.id,
        taskTitle: input.task.title,
        status: "skipped",
        queriesUsed,
        newSourceCount: 0,
        newFactCount: 0,
        metricsBefore,
        metricsAfter: metricsBefore,
        notes: ["skipped due to run timeout"],
        startedAt,
        finishedAt: new Date().toISOString(),
        curriculumItemId
      };
    }

    const limitedTask: NewsTask = {
      ...input.task,
      queries: queriesUsed,
      status: "in_progress"
    };

    const collected = await collectSources(limitedTask, input.searchAdapter);
    const existingUrls = new Set(input.accumulatedSources.map((source) => source.url));
    const freshSources = collected.filter((source) => !existingUrls.has(source.url)).slice(0, input.maxSources);
    notes.push(`collected=${collected.length}`, `fresh=${freshSources.length}`);

    const heuristicFacts = freshSources.length > 0 ? extractFactsFromSources(freshSources) : [];
    let freshFacts = heuristicFacts;
    if (input.llm && freshSources.length > 0) {
      try {
        const llmFacts = await extractFactsFromSourcesWithLlm(freshSources, input.llm, { maxSources: 2 });
        freshFacts = combineHeuristicAndLlmFacts(heuristicFacts, llmFacts);
        notes.push(`llm_facts=${llmFacts.length}`, `combined_facts=${freshFacts.length}`);
      } catch (error) {
        notes.push(`llm_facts_failed=${error instanceof Error ? error.message : String(error)}`);
        freshFacts = heuristicFacts;
      }
    }

    const verificationResults = freshFacts.length > 0 ? verifyFacts(freshFacts) : [];
    const review = await reviewFactsForIngestWithOptionalLlm({
      facts: freshFacts,
      sources: freshSources,
      verificationResults,
      llm: input.llm,
      maxLlmChecks: 2
    });
    notes.push(...summarizeReviewReport(review));
    if (review.rejected.length > 0) {
      notes.push(`rejected_ids=${review.rejected.map((item) => item.fact.id).slice(0, 5).join(",")}`);
    }
    for (const flagged of review.flagged) {
      input.reviewFlags.push({
        factId: flagged.fact.id,
        statement: flagged.fact.statement,
        reasons: flagged.reasons
      });
    }

    const ingestFacts = review.accepted;
    if (freshSources.length > 0 || ingestFacts.length > 0) {
      input.memory.addMany(freshSources, ingestFacts);
      if (ingestFacts.length > 0) {
        const ingestVerifications = verifyFacts(ingestFacts);
        ingestFactsIntoGraph(input.graph, ingestFacts, {
          sources: freshSources,
          verificationResults: ingestVerifications
        });
      }
      input.accumulatedSources.push(...freshSources);
      input.accumulatedFacts.push(...ingestFacts);
    } else {
      notes.push("no fresh sources ingested");
    }

    return {
      index: input.index,
      taskId: input.task.id,
      taskTitle: input.task.title,
      status: "completed",
      queriesUsed,
      newSourceCount: freshSources.length,
      newFactCount: ingestFacts.length,
      metricsBefore,
      metricsAfter: snapshotMetrics(input.memory, input.graph),
      notes,
      startedAt,
      finishedAt: new Date().toISOString(),
      curriculumItemId
    };
  } catch (error) {
    return {
      index: input.index,
      taskId: input.task.id,
      taskTitle: input.task.title,
      status: "failed",
      queriesUsed,
      newSourceCount: 0,
      newFactCount: 0,
      metricsBefore,
      metricsAfter: snapshotMetrics(input.memory, input.graph),
      notes,
      startedAt,
      finishedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : String(error),
      curriculumItemId
    };
  }
}

function snapshotMetrics(memory: PersistableMemory, graph: PersistableGraph) {
  return computeGrowthMetrics(memory.list(), graph.listEntities(), graph.listRelations());
}

function normalizeOptions(options: GrowthLoopOptions | undefined) {
  return {
    maxRounds: clamp(options?.maxRounds ?? 2, 1, HARD_MAX_ROUNDS),
    maxSourcesPerRound: clamp(options?.maxSourcesPerRound ?? 4, 1, HARD_MAX_SOURCES),
    timeoutMs: Math.max(5_000, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function timeoutSkippedRound(
  index: number,
  task: PlannedLearningTask,
  metrics: ReturnType<typeof snapshotMetrics>
): GrowthRoundRecord {
  const now = new Date().toISOString();
  return {
    index,
    taskId: task.id,
    taskTitle: task.title,
    status: "skipped",
    queriesUsed: [],
    newSourceCount: 0,
    newFactCount: 0,
    metricsBefore: metrics,
    metricsAfter: metrics,
    notes: ["skipped due to run timeout"],
    startedAt: now,
    finishedAt: now,
    curriculumItemId: task.curriculumItemId
  };
}
