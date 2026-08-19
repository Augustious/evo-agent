import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import {
  FileGraphStore,
  FileRagStore,
  PageParsingSearchAdapter,
  answerFromMemory,
  answerWithControlledResearch,
  buildReviewDashboard,
  createLlmClientFromEnv,
  createSearchAdapterFromEnv,
  ingestFactsIntoGraph,
  ingestFactsIntoGraphWithLlm,
  openGraphStoreFromEnv,
  renderReviewDashboardHtml,
  reviewFactsForIngest,
  runDw1GrowthCycle,
  toReviewMemoryQaSnapshot,
  verifyFacts
} from "../dist/src/dw1/index.js";
import {
  FileAgentRegistry,
  FileApiTokenStore,
  FileBundleMarketStore,
  advanceCurriculumAfterRun,
  appendApiUsage,
  assertAssetIndependentOfCompute,
  buildAgentBundle,
  buildAgentCatalogCard,
  buildEvolutionCertificate,
  buildOpenApiSpec,
  compareProofSnapshots,
  compileGrowthCharter,
  createLlmClientFromBinding,
  defaultLearningTopic,
  enqueueReviewFlags,
  evaluateEvolutionEligibility,
  extractBearerToken,
  isCollaborationJob,
  listAgentSummaries,
  listReviewQueue,
  loadAgentDetail,
  planAutonomyTick,
  probeLlmBinding,
  readApiUsage,
  readAutonomyState,
  readGrowthProofState,
  readGrowthRuns,
  readJudgmentMemory,
  readJsonArrayFile,
  resolveEvalSuite,
  resolveGrowthTopic,
  runCollaborationJob,
  snapshotFromMemoryAnswers,
  summarizeApiUsage,
  summarizeCharterProgress,
  toCreateInputFromBundle,
  updateReviewQueueItem,
  upsertById,
  upsertGrowthRun,
  writeAutonomyState,
  writeGraphFile,
  writeGrowthProofState,
  writeMemoryFile
} from "../dist/src/platform/index.js";
import { computeGrowthMetrics } from "../dist/src/platform/growthSnapshot.js";

loadLocalEnv();

const host = process.env.DW1_QA_HOST || "127.0.0.1";
const port = Number.parseInt(process.env.DW1_QA_PORT || "8787", 10);
const registryFile = process.env.DW1_AGENT_REGISTRY_FILE || "data/agents/registry.json";
const reviewFile = process.env.DW1_QA_REVIEW_FILE || "data/dw1-qa-review.html";
const collaborationJobsFile = process.env.DW1_COLLAB_JOBS_FILE || "data/phase4/collaboration-jobs.json";
const autonomyStateFile = process.env.DW1_AUTONOMY_FILE || "data/phase4/autonomy.json";
const reviewQueueFile = process.env.DW1_REVIEW_QUEUE_FILE || "data/phase4/review-queue.json";
const judgmentMemoryFile = process.env.DW1_JUDGMENT_FILE || "data/phase4/judgment-memory.json";
const apiTokensFile = process.env.DW1_API_TOKENS_FILE || "data/agents/api-tokens.json";
const apiUsageFile = process.env.DW1_API_USAGE_FILE || "data/agents/api-usage.jsonl";
const bundleMarketFile = process.env.DW1_BUNDLE_MARKET_FILE || "data/agents/bundle-market.json";
const allowResearch = process.env.DW1_QA_ALLOW_RESEARCH !== "false";
const corsOrigin = process.env.DW1_OBSERVATORY_ORIGIN || "http://127.0.0.1:5173";

if (host !== "127.0.0.1" && host !== "localhost") {
  console.error("Refusing to bind non-local host. Set DW1_QA_HOST=127.0.0.1");
  process.exit(1);
}

const registry = await FileAgentRegistry.open(registryFile);
const apiTokenStore = await FileApiTokenStore.open(apiTokensFile);
const bundleMarket = await FileBundleMarketStore.open(bundleMarketFile);
const parsePages = process.env.DW1_QA_PARSE_PAGES === "true";
const searchAdapter = allowResearch && (process.env.TAVILY_API_KEY || process.env.SERPER_API_KEY)
  ? parsePages
    ? new PageParsingSearchAdapter(createSearchAdapterFromEnv(process.env, { maxResults: 2 }), {
        maxCharacters: 2_500
      })
    : createSearchAdapterFromEnv(process.env, { maxResults: 2 })
  : undefined;

/** @type {Map<string, any>} */
const runtimes = new Map();
/** @type {{ agentId: string, runId: string } | null} */
let activeGrowth = null;
/** @type {string | null} */
let activeCollabId = null;
/** @type {boolean} */
let autonomyTickRunning = false;
/** @type {ReturnType<typeof setInterval> | null} */
let autonomyScheduler = null;
const autonomyPollMs = Math.max(
  5_000,
  Number.parseInt(process.env.DW1_AUTONOMY_POLL_MS || "15000", 10)
);

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${host}:${port}`);

    if (req.method === "OPTIONS") {
      return sendCors(res, 204);
    }

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, {
        ok: true,
        host,
        registryFile,
        agents: registry.list().length,
        researchEnabled: Boolean(searchAdapter),
        activeGrowth,
        activeCollabId,
        autonomyTickRunning
      });
    }

    // ===== Public commercial surface (/v1): bearer auth + usage metering =====

    if (req.method === "GET" && url.pathname === "/v1/openapi.json") {
      return sendJson(res, 200, buildOpenApiSpec());
    }

    const v1AgentMatch = url.pathname.match(/^\/v1\/agents\/([^/]+)\/(ask|card)$/);
    if (v1AgentMatch && (req.method === "POST" || req.method === "GET")) {
      const agentId = decodeURIComponent(v1AgentMatch[1]);
      const action = v1AgentMatch[2];
      const record = registry.get(agentId);
      if (!record) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const check = apiTokenStore.check(agentId, extractBearerToken(req.headers.authorization));
      if (!check.ok) {
        return sendJson(res, check.status, { error: check.error });
      }

      if (action === "card" && req.method === "GET") {
        const runtime = await getRuntime(agentId);
        const detail = await loadAgentDetail(record, {
          status: activeGrowth?.agentId === agentId ? "learning" : "idle",
          activeRunId: activeGrowth?.agentId === agentId ? activeGrowth.runId : undefined,
          lastQa: runtime?.lastAnswer
            ? {
                question: runtime.lastAnswer.question,
                answer: runtime.lastAnswer.answer,
                confidence: runtime.lastAnswer.confidence,
                knowledgeStatus: runtime.lastAnswer.knowledgeStatus,
                generatedAt: runtime.lastAnswer.generatedAt
              }
            : null
        });
        return sendJson(res, 200, {
          agentId,
          shortName: record.shortName,
          name: record.name,
          domain: record.domain ?? "",
          status: detail.summary.status,
          evolution: record.evolution ?? null,
          assets: {
            memoryChunks: detail.summary.metrics?.memoryChunks ?? 0,
            graphEntities: detail.summary.metrics?.graphEntities ?? 0,
            curriculumDone: detail.summary.metrics?.curriculumDone ?? 0,
            curriculumTotal: detail.summary.metrics?.curriculumTotal ?? 0
          },
          generatedAt: new Date().toISOString()
        });
      }

      if (action === "ask" && req.method === "POST") {
        const startedAt = Date.now();
        const runtime = await getRuntime(agentId);
        if (!runtime) {
          return sendJson(res, 404, { error: `agent not found: ${agentId}` });
        }
        const body = await readJsonBody(req);
        const question = typeof body.question === "string" ? body.question.trim() : "";
        const research = body.research === true;
        if (!question) {
          return sendJson(res, 400, { error: "question is required" });
        }
        if (research && !searchAdapter) {
          return sendJson(res, 503, {
            error: "Controlled research is unavailable. Configure TAVILY_API_KEY or SERPER_API_KEY, or set research=false."
          });
        }
        const answer = await runAgentAsk(runtime, question, research);
        runtime.lastAnswer = answer;
        const llmResolved = createLlmClientFromBinding(runtime.record.llm);
        apiTokenStore.markUsed(check.record.id);
        await Promise.all([
          apiTokenStore.persist(),
          appendApiUsage(apiUsageFile, {
            ts: new Date().toISOString(),
            tokenId: check.record.id,
            agentId,
            endpoint: "ask",
            ms: Date.now() - startedAt,
            questionChars: question.length,
            research,
            knowledgeStatus: answer.knowledgeStatus,
            status: 200
          })
        ]);
        return sendJson(res, 200, {
          agentId,
          question: answer.question,
          knowledgeStatus: answer.knowledgeStatus,
          confidence: answer.confidence,
          answer: answer.answer,
          knownFromMemory: answer.knownFromMemory,
          knowledgeGaps: answer.knowledgeGaps,
          citations: answer.citations,
          graphEvidence: answer.graphEvidence ?? [],
          researchPerformed: "researchPerformed" in answer ? answer.researchPerformed : false,
          llm: {
            provider: llmResolved.provider,
            model: llmResolved.model
          },
          generatedAt: new Date().toISOString()
        });
      }

      return sendJson(res, 405, { error: `method not allowed: ${req.method} ${url.pathname}` });
    }

    if (req.method === "GET" && url.pathname === "/api/agents") {
      const agents = await listAgentSummaries(registry.list(), {
        agentId: activeGrowth?.agentId,
        runId: activeGrowth?.runId
      });
      return sendJson(res, 200, { agents, generatedAt: new Date().toISOString() });
    }

    if (req.method === "POST" && url.pathname === "/api/agents/bundle/import") {
      const body = await readJsonBody(req);
      try {
        const imported = toCreateInputFromBundle(body.bundle ?? body, {
          id: typeof body.id === "string" ? body.id : undefined,
          shortName: typeof body.shortName === "string" ? body.shortName : undefined
        });
        const created = await registry.create(imported.createInput);
        await writeMemoryFile(created.memoryFile, imported.memoryChunks);
        await writeGraphFile(created.graphFile, imported.graph);
        if (imported.growthProof) {
          await writeGrowthProofState(proofFileFor(created.id), {
            ...imported.growthProof,
            agentId: created.id,
            updatedAt: new Date().toISOString()
          });
        }
        runtimes.delete(created.id);
        return sendJson(res, 201, {
          agent: created,
          imported: {
            memoryChunks: imported.memoryChunks.length,
            entities: imported.graph.entities.length,
            relations: imported.graph.relations.length,
            sourceAgentId: imported.sourceAgentId
          },
          generatedAt: new Date().toISOString()
        });
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/agents/charter/draft") {
      const body = await readJsonBody(req);
      try {
        const domain = String(body.domain || "").trim();
        const persona = String(body.persona || "").trim();
        const learningGoals = Array.isArray(body.learningGoals)
          ? body.learningGoals.map(String)
          : typeof body.learningGoals === "string"
            ? body.learningGoals.split("\n").map((line) => line.trim()).filter(Boolean)
            : undefined;
        const charter = compileGrowthCharter({
          domain,
          persona,
          learningGoals,
          valueOutcomes: Array.isArray(body.valueOutcomes) ? body.valueOutcomes.map(String) : undefined,
          evalSuite: parseEvalSuiteInput(body.evalSuite),
          compiledFrom: "draft"
        });
        return sendJson(res, 200, {
          charter,
          progress: summarizeCharterProgress(charter),
          generatedAt: new Date().toISOString()
        });
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/agents") {
      const body = await readJsonBody(req);
      try {
        const created = await registry.create({
          id: typeof body.id === "string" ? body.id : undefined,
          name: String(body.name || ""),
          shortName: String(body.shortName || ""),
          domain: String(body.domain || ""),
          persona: String(body.persona || ""),
          boundaries: Array.isArray(body.boundaries) ? body.boundaries.map(String) : undefined,
          forbiddenActions: Array.isArray(body.forbiddenActions) ? body.forbiddenActions.map(String) : undefined,
          reportingPrinciples: Array.isArray(body.reportingPrinciples)
            ? body.reportingPrinciples.map(String)
            : undefined,
          learningGoals: Array.isArray(body.learningGoals) ? body.learningGoals.map(String) : undefined,
          evalSuite: parseEvalSuiteInput(body.evalSuite),
          charter: body.charter && typeof body.charter === "object" ? body.charter : undefined,
          charterConfirmed: body.charterConfirmed === true,
          growthKind: body.growthKind === "general_research" ? "general_research" : undefined,
          llm: parseLlmBindingInput(body.llm)
        });
        return sendJson(res, 201, { agent: created, generatedAt: new Date().toISOString() });
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }

    const growthRunMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/growth\/runs\/([^/]+)$/);
    if (req.method === "GET" && growthRunMatch) {
      const agentId = decodeURIComponent(growthRunMatch[1]);
      const runId = decodeURIComponent(growthRunMatch[2]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const runs = await readGrowthRuns(runtime.record.growthRunsFile);
      const run = runs.find((item) => item.id === runId);
      if (!run) {
        return sendJson(res, 404, { error: `growth run not found: ${runId}` });
      }
      return sendJson(res, 200, { run, generatedAt: new Date().toISOString() });
    }

    const growthListMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/growth\/runs$/);
    if (req.method === "GET" && growthListMatch) {
      const agentId = decodeURIComponent(growthListMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const runs = await readGrowthRuns(runtime.record.growthRunsFile);
      return sendJson(res, 200, {
        runs: runs.slice().reverse(),
        activeRunId: activeGrowth?.agentId === agentId ? activeGrowth.runId : null,
        generatedAt: new Date().toISOString()
      });
    }

    if (req.method === "POST" && growthListMatch) {
      const agentId = decodeURIComponent(growthListMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      if (!searchAdapter) {
        return sendJson(res, 503, {
          error: "Growth loop requires TAVILY_API_KEY or SERPER_API_KEY for exploration."
        });
      }
      if (activeGrowth || activeCollabId || autonomyTickRunning) {
        return sendJson(res, 409, {
          error: "A growth, collaboration, or autonomy job is already in progress",
          activeGrowth,
          activeCollabId,
          autonomyTickRunning
        });
      }

      const body = await readJsonBody(req);
      const topic = resolveGrowthTopic({
        requestedTopic: typeof body.topic === "string" ? body.topic : "",
        charter: runtime.record.charter
      });
      if (!topic) {
        return sendJson(res, 400, {
          error: "topic is required (or provide a Growth Charter with pending curriculum)"
        });
      }
      const region = typeof body.region === "string" && body.region.trim() ? body.region.trim() : undefined;
      const maxRounds = typeof body.maxRounds === "number" ? body.maxRounds : undefined;
      const useLlm = body.useLlm !== false;

      const runId = `growth-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const initialMetrics = computeGrowthMetrics(
        runtime.memory.list(),
        runtime.graph.listEntities(),
        runtime.graph.listRelations()
      );
      const llmResolved = useLlm ? createLlmClientFromBinding(runtime.record.llm) : undefined;
      const pendingRun = {
        id: runId,
        agentId,
        topic,
        region,
        status: "running",
        startedAt: new Date().toISOString(),
        rounds: [],
        initialMetrics,
        finalMetrics: initialMetrics,
        llm: llmResolved
          ? {
              provider: llmResolved.provider,
              model: llmResolved.model,
              usedForFacts: true
            }
          : undefined
      };
      await upsertGrowthRun(runtime.record.growthRunsFile, pendingRun);
      activeGrowth = { agentId, runId };

      void (async () => {
        try {
          const run = await runDw1GrowthCycle({
            agentId,
            runId,
            topic,
            region,
            memory: runtime.memory,
            graph: runtime.graph,
            searchAdapter,
            knownSources: runtime.sources,
            knownFacts: runtime.facts,
            charter: runtime.record.charter,
            growthKind: runtime.record.growthKind,
            llm: llmResolved
              ? {
                  client: llmResolved.client,
                  provider: llmResolved.provider,
                  model: llmResolved.model,
                  useForFacts: true
                }
              : undefined,
            options: {
              maxRounds,
              maxSourcesPerRound: 4,
              timeoutMs: Number.parseInt(process.env.DW1_GROWTH_TIMEOUT_MS || "120000", 10)
            }
          });
          await upsertGrowthRun(runtime.record.growthRunsFile, run);
          if (run.status === "completed" && runtime.record.charter) {
            const advanced = advanceCurriculumAfterRun(runtime.record.charter, run.rounds);
            const updated = await registry.updateCharter(agentId, advanced);
            runtime.record = updated;
          }
          if (Array.isArray(run.reviewFlags) && run.reviewFlags.length > 0) {
            await enqueueFlagsForAgent(agentId, run.reviewFlags);
          }
        } catch (error) {
          await upsertGrowthRun(runtime.record.growthRunsFile, {
            ...pendingRun,
            status: "failed",
            finishedAt: new Date().toISOString(),
            error: error instanceof Error ? error.message : String(error),
            finalMetrics: computeGrowthMetrics(
              runtime.memory.list(),
              runtime.graph.listEntities(),
              runtime.graph.listRelations()
            )
          });
        } finally {
          if (activeGrowth?.runId === runId) {
            activeGrowth = null;
          }
        }
      })();

      return sendJson(res, 202, { run: pendingRun, generatedAt: new Date().toISOString() });
    }

    // --- Phase 4: collaboration ---
    if (req.method === "GET" && url.pathname === "/api/collaboration/jobs") {
      const jobs = await readJsonArrayFile(collaborationJobsFile, isCollaborationJob);
      return sendJson(res, 200, {
        jobs: jobs.slice().reverse(),
        activeCollabId,
        generatedAt: new Date().toISOString()
      });
    }

    const collabJobMatch = url.pathname.match(/^\/api\/collaboration\/jobs\/([^/]+)$/);
    if (req.method === "GET" && collabJobMatch) {
      const jobId = decodeURIComponent(collabJobMatch[1]);
      const jobs = await readJsonArrayFile(collaborationJobsFile, isCollaborationJob);
      const job = jobs.find((item) => item.id === jobId);
      if (!job) {
        return sendJson(res, 404, { error: `collaboration job not found: ${jobId}` });
      }
      return sendJson(res, 200, { job, generatedAt: new Date().toISOString() });
    }

    if (req.method === "POST" && url.pathname === "/api/collaboration/jobs") {
      if (!searchAdapter) {
        return sendJson(res, 503, {
          error: "Collaboration requires TAVILY_API_KEY or SERPER_API_KEY for exploration."
        });
      }
      if (activeGrowth || activeCollabId) {
        return sendJson(res, 409, {
          error: "Another growth or collaboration job is already in progress",
          activeGrowth,
          activeCollabId
        });
      }

      const body = await readJsonBody(req);
      const goal = typeof body.goal === "string" ? body.goal.trim() : "";
      if (!goal) {
        return sendJson(res, 400, { error: "goal is required" });
      }
      const evidenceAgentId = typeof body.evidenceAgentId === "string" ? body.evidenceAgentId : "dw-1";
      const contextAgentId = typeof body.contextAgentId === "string" ? body.contextAgentId : "macro-1";
      const region = typeof body.region === "string" && body.region.trim() ? body.region.trim() : undefined;
      const useLlm = body.useLlm !== false;
      const maxRoundsPerAgent =
        typeof body.maxRoundsPerAgent === "number" ? body.maxRoundsPerAgent : 1;

      const evidenceRuntime = await getRuntime(evidenceAgentId);
      const contextRuntime = await getRuntime(contextAgentId);
      if (!evidenceRuntime || !contextRuntime) {
        return sendJson(res, 404, {
          error: `agent not found: ${!evidenceRuntime ? evidenceAgentId : contextAgentId}`
        });
      }

      const pendingJob = {
        id: `collab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        goal,
        region,
        status: "running",
        participantAgentIds: [evidenceAgentId, contextAgentId],
        startedAt: new Date().toISOString(),
        participants: []
      };
      await upsertById(collaborationJobsFile, pendingJob, isCollaborationJob, 50);
      activeCollabId = pendingJob.id;

      void (async () => {
        try {
          const job = await runCollaborationJob({
            goal,
            region,
            evidenceAgent: {
              record: evidenceRuntime.record,
              memory: evidenceRuntime.memory,
              graph: evidenceRuntime.graph
            },
            contextAgent: {
              record: contextRuntime.record,
              memory: contextRuntime.memory,
              graph: contextRuntime.graph
            },
            searchAdapter,
            useLlm,
            maxRoundsPerAgent
          });
          const finalized = { ...job, id: pendingJob.id };
          await upsertById(collaborationJobsFile, finalized, isCollaborationJob, 50);
          for (const participant of finalized.participants || []) {
            if (!participant.growthRunId) continue;
            const runs = await readGrowthRuns(
              participant.agentId === evidenceAgentId
                ? evidenceRuntime.record.growthRunsFile
                : contextRuntime.record.growthRunsFile
            );
            const growthRun = runs.find((item) => item.id === participant.growthRunId);
            if (growthRun?.reviewFlags?.length) {
              await enqueueFlagsForAgent(participant.agentId, growthRun.reviewFlags);
            }
          }
        } catch (error) {
          await upsertById(
            collaborationJobsFile,
            {
              ...pendingJob,
              status: "failed",
              finishedAt: new Date().toISOString(),
              error: error instanceof Error ? error.message : String(error)
            },
            isCollaborationJob,
            50
          );
        } finally {
          if (activeCollabId === pendingJob.id) {
            activeCollabId = null;
          }
        }
      })();

      return sendJson(res, 202, { job: pendingJob, generatedAt: new Date().toISOString() });
    }

    // --- Phase 4: autonomy ---
    if (req.method === "GET" && url.pathname === "/api/autonomy") {
      const state = await readAutonomyState(autonomyStateFile);
      return sendJson(res, 200, {
        state,
        autonomyTickRunning,
        schedulerActive: Boolean(autonomyScheduler),
        pollMs: autonomyPollMs,
        generatedAt: new Date().toISOString()
      });
    }

    if (req.method === "POST" && url.pathname === "/api/autonomy") {
      const body = await readJsonBody(req);
      const current = await readAutonomyState(autonomyStateFile);
      const next = {
        ...current,
        enabled: typeof body.enabled === "boolean" ? body.enabled : current.enabled,
        intervalMinutes:
          typeof body.intervalMinutes === "number" && body.intervalMinutes > 0
            ? Math.min(24 * 60, body.intervalMinutes)
            : current.intervalMinutes,
        maxAgentsPerTick:
          typeof body.maxAgentsPerTick === "number" && body.maxAgentsPerTick > 0
            ? Math.min(3, body.maxAgentsPerTick)
            : current.maxAgentsPerTick,
        autoReviewMode: parseAutoReviewMode(body.autoReviewMode, current.autoReviewMode || "hybrid"),
        updatedAt: new Date().toISOString()
      };
      await writeAutonomyState(autonomyStateFile, next);
      syncAutonomyScheduler(next.enabled);
      return sendJson(res, 200, {
        state: next,
        schedulerActive: Boolean(autonomyScheduler),
        generatedAt: new Date().toISOString()
      });
    }

    if (req.method === "POST" && url.pathname === "/api/autonomy/tick") {
      if (!searchAdapter) {
        return sendJson(res, 503, {
          error: "Autonomy tick requires TAVILY_API_KEY or SERPER_API_KEY for exploration."
        });
      }
      if (activeGrowth || activeCollabId || autonomyTickRunning) {
        return sendJson(res, 409, {
          error: "Another job is already in progress",
          activeGrowth,
          activeCollabId,
          autonomyTickRunning
        });
      }

      const body = await readJsonBody(req);
      const force = body.force === true;
      const current = await readAutonomyState(autonomyStateFile);
      const planned = planAutonomyTick({
        state: force ? { ...current, enabled: true, lastTickAt: undefined } : current,
        agents: registry.list()
      });

      if (planned.triggeredAgentIds.length === 0) {
        await writeAutonomyState(autonomyStateFile, planned.state);
        return sendJson(res, 200, {
          state: planned.state,
          triggered: [],
          skippedReason: planned.skippedReason,
          generatedAt: new Date().toISOString()
        });
      }

      beginAutonomyTick(planned);
      return sendJson(res, 202, {
        state: planned.state,
        triggeredAgentIds: planned.triggeredAgentIds,
        generatedAt: new Date().toISOString()
      });
    }

    // --- Phase 4: review queue ---
    if (req.method === "GET" && url.pathname === "/api/review-queue") {
      const items = await listReviewQueue(reviewQueueFile);
      const statusFilter = url.searchParams.get("status");
      const filtered = statusFilter ? items.filter((item) => item.status === statusFilter) : items;
      return sendJson(res, 200, { items: filtered, generatedAt: new Date().toISOString() });
    }

    const reviewItemMatch = url.pathname.match(/^\/api\/review-queue\/([^/]+)$/);
    if (req.method === "POST" && reviewItemMatch) {
      const itemId = decodeURIComponent(reviewItemMatch[1]);
      const body = await readJsonBody(req);
      const status = body.status === "accepted" || body.status === "rejected" ? body.status : null;
      if (!status) {
        return sendJson(res, 400, { error: "status must be accepted or rejected" });
      }
      const updated = await updateReviewQueueItem(
        reviewQueueFile,
        itemId,
        status,
        "human",
        typeof body.note === "string" ? body.note : undefined,
        { judgmentFile: judgmentMemoryFile }
      );
      if (!updated) {
        return sendJson(res, 404, { error: `review item not found: ${itemId}` });
      }
      return sendJson(res, 200, { item: updated, generatedAt: new Date().toISOString() });
    }

    if (req.method === "GET" && url.pathname === "/api/workspace/catalog") {
      const cards = [];
      for (const record of registry.list()) {
        const detail = await loadAgentDetail(record, {
          status: activeGrowth?.agentId === record.id ? "learning" : "idle",
          activeRunId: activeGrowth?.agentId === record.id ? activeGrowth.runId : undefined
        });
        cards.push(
          buildAgentCatalogCard({
            record,
            summary: detail.summary,
            detail: {
              recentOutputs: detail.recentOutputs,
              learningFocus: detail.learningFocus
            }
          })
        );
      }
      return sendJson(res, 200, { agents: cards, generatedAt: new Date().toISOString() });
    }

    const bundleMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/bundle$/);
    if (req.method === "GET" && bundleMatch) {
      const agentId = decodeURIComponent(bundleMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const proof = await loadProofState(agentId);
      const bundle = buildAgentBundle({
        record: runtime.record,
        memoryChunks: runtime.memory.list(),
        entities: runtime.graph.listEntities(),
        relations: runtime.graph.listRelations(),
        growthProof: proof
      });
      return sendJson(res, 200, {
        bundle,
        storage: {
          compute: runtime.record.llm,
          asset: {
            memoryFile: runtime.record.memoryFile,
            graphFile: runtime.record.graphFile,
            growthRunsFile: runtime.record.growthRunsFile,
            proofFile: proofFileFor(agentId)
          },
          note: "Assets live in Agent namespace files; model weights stay with the user provider."
        },
        generatedAt: new Date().toISOString()
      });
    }

    if (req.method === "GET" && url.pathname === "/api/market/listings") {
      const includeUnpublished = url.searchParams.get("includeUnpublished") === "true";
      return sendJson(res, 200, {
        listings: bundleMarket.list({ includeUnpublished }),
        generatedAt: new Date().toISOString()
      });
    }

    const marketPublishMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/market\/publish$/);
    if (req.method === "POST" && marketPublishMatch) {
      const agentId = decodeURIComponent(marketPublishMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const body = await readJsonBody(req);
      const proof = await loadProofState(agentId);
      const bundle = buildAgentBundle({
        record: runtime.record,
        memoryChunks: runtime.memory.list(),
        entities: runtime.graph.listEntities(),
        relations: runtime.graph.listRelations(),
        growthProof: proof
      });
      try {
        const listing = await bundleMarket.publish({
          bundle,
          title: typeof body.title === "string" ? body.title : undefined,
          summary: typeof body.summary === "string" ? body.summary : undefined,
          license: typeof body.license === "string" ? body.license : undefined,
          priceCents: typeof body.priceCents === "number" ? body.priceCents : undefined,
          currency: typeof body.currency === "string" ? body.currency : undefined
        });
        return sendJson(res, 201, { listing, generatedAt: new Date().toISOString() });
      } catch (error) {
        return sendJson(res, 409, {
          error: error instanceof Error ? error.message : "market publishing failed",
          hint: "先完成进化认证（EVO 证书），再上架 Bundle 分发市场。"
        });
      }
    }

    const marketBundleMatch = url.pathname.match(/^\/api\/market\/listings\/([^/]+)\/bundle$/);
    if (req.method === "GET" && marketBundleMatch) {
      const listingId = decodeURIComponent(marketBundleMatch[1]);
      const bundle = bundleMarket.getBundle(listingId);
      if (!bundle) {
        return sendJson(res, 404, { error: `market listing not found: ${listingId}` });
      }
      return sendJson(res, 200, { bundle, generatedAt: new Date().toISOString() });
    }

    const marketUnpublishMatch = url.pathname.match(/^\/api\/market\/listings\/([^/]+)\/unpublish$/);
    if (req.method === "POST" && marketUnpublishMatch) {
      const listingId = decodeURIComponent(marketUnpublishMatch[1]);
      const listing = await bundleMarket.unpublish(listingId);
      if (!listing) {
        return sendJson(res, 404, { error: `market listing not found: ${listingId}` });
      }
      return sendJson(res, 200, { listing, generatedAt: new Date().toISOString() });
    }

    const crossModelMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/cross-model-check$/);
    if (req.method === "POST" && crossModelMatch) {
      const agentId = decodeURIComponent(crossModelMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const body = await readJsonBody(req);
      const question =
        typeof body.question === "string" && body.question.trim()
          ? body.question.trim()
          : runtime.record.evalSuite[0]?.question || runtime.record.learningGoals[0] || runtime.record.domain;
      const alt = parseLlmBindingInput(body.alternateLlm) || {
        provider: "env_default",
        model: "cross-model-probe-placeholder"
      };
      const originalLlm = runtime.record.llm;
      const primary = createLlmClientFromBinding(originalLlm);
      const secondary = createLlmClientFromBinding(alt);
      const answerA = answerFromMemory({
        question,
        memory: runtime.memory,
        sources: runtime.sources,
        graph: runtime.graph
      });
      // Flip compute binding only — memory-first answers must stay stable (VC-9).
      runtime.record = { ...runtime.record, llm: alt };
      const answerB = answerFromMemory({
        question,
        memory: runtime.memory,
        sources: runtime.sources,
        graph: runtime.graph
      });
      runtime.record = { ...runtime.record, llm: originalLlm };
      const check = assertAssetIndependentOfCompute({
        before: {
          knowledgeStatus: answerA.knowledgeStatus,
          citationCount: answerA.citations?.length ?? 0
        },
        after: {
          knowledgeStatus: answerB.knowledgeStatus,
          citationCount: answerB.citations?.length ?? 0
        }
      });
      return sendJson(res, check.ok ? 200 : 409, {
        ok: check.ok,
        note: check.note,
        question,
        primary: {
          provider: primary.provider,
          model: primary.model,
          knowledgeStatus: answerA.knowledgeStatus,
          citations: answerA.citations?.length ?? 0
        },
        alternate: {
          provider: secondary.provider,
          model: secondary.model,
          knowledgeStatus: answerB.knowledgeStatus,
          citations: answerB.citations?.length ?? 0
        },
        generatedAt: new Date().toISOString()
      });
    }

    const llmMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/llm$/);
    if (req.method === "GET" && llmMatch) {
      const agentId = decodeURIComponent(llmMatch[1]);
      const record = registry.get(agentId);
      if (!record) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const resolved = createLlmClientFromBinding(record.llm);
      return sendJson(res, 200, {
        llm: record.llm,
        resolved: { provider: resolved.provider, model: resolved.model },
        generatedAt: new Date().toISOString()
      });
    }
    if (req.method === "PUT" && llmMatch) {
      const agentId = decodeURIComponent(llmMatch[1]);
      if (!registry.get(agentId)) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const body = await readJsonBody(req);
      try {
        const llm = parseLlmBindingInput(body.llm ?? body);
        if (!llm) {
          return sendJson(res, 400, { error: "llm binding is required" });
        }
        const updated = await registry.updateLlm(agentId, llm);
        const runtime = runtimes.get(agentId);
        if (runtime) {
          runtime.record = updated;
        }
        const resolved = createLlmClientFromBinding(updated.llm);
        return sendJson(res, 200, {
          agent: updated,
          resolved: { provider: resolved.provider, model: resolved.model },
          generatedAt: new Date().toISOString()
        });
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }

    const llmProbeMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/llm\/probe$/);
    if (req.method === "POST" && llmProbeMatch) {
      const agentId = decodeURIComponent(llmProbeMatch[1]);
      const record = registry.get(agentId);
      if (!record) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const body = await readJsonBody(req);
      const binding = parseLlmBindingInput(body.llm) || record.llm;
      const result = await probeLlmBinding(binding);
      return sendJson(res, result.ok ? 200 : 502, {
        probe: result,
        generatedAt: new Date().toISOString()
      });
    }

    const askMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/ask$/);
    if (req.method === "POST" && askMatch) {
      const agentId = decodeURIComponent(askMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const body = await readJsonBody(req);
      const question = typeof body.question === "string" ? body.question.trim() : "";
      const research = body.research === true;
      if (!question) {
        return sendJson(res, 400, { error: "question is required" });
      }
      if (research && !searchAdapter) {
        return sendJson(res, 503, {
          error: "Controlled research is unavailable. Configure TAVILY_API_KEY or SERPER_API_KEY, or set research=false."
        });
      }
      const answer = await runAgentAsk(runtime, question, research);
      runtime.lastAnswer = answer;
      const llmResolved = createLlmClientFromBinding(runtime.record.llm);
      return sendJson(res, 200, {
        agentId,
        question: answer.question,
        knowledgeStatus: answer.knowledgeStatus,
        confidence: answer.confidence,
        answer: answer.answer,
        knownFromMemory: answer.knownFromMemory,
        knowledgeGaps: answer.knowledgeGaps,
        citations: answer.citations,
        graphEvidence: answer.graphEvidence ?? [],
        suggestedLearningQueries: answer.suggestedLearningQueries,
        researchPerformed: "researchPerformed" in answer ? answer.researchPerformed : false,
        llm: {
          provider: llmResolved.provider,
          model: llmResolved.model
        },
        learning: activeGrowth?.agentId === agentId,
        memoryChunks: runtime.memory.list().length,
        graphEntities: runtime.graph.listEntities().length,
        generatedAt: new Date().toISOString()
      });
    }

    const proofMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/growth-proof$/);
    if (req.method === "GET" && proofMatch) {
      const agentId = decodeURIComponent(proofMatch[1]);
      const record = registry.get(agentId);
      if (!record) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const evalSuite = resolveEvalSuite(record);
      const state = await loadProofState(agentId);
      return sendJson(res, 200, {
        proof: state,
        evalSuite,
        generatedAt: new Date().toISOString()
      });
    }

    if (req.method === "POST" && proofMatch) {
      const agentId = decodeURIComponent(proofMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const body = await readJsonBody(req);
      const action = body.action === "baseline" ? "baseline" : "compare";
      const evalSuite = resolveEvalSuite(runtime.record);
      const pairs = [];
      for (const question of evalSuite) {
        const answer = answerFromMemory({
          question: question.question,
          memory: runtime.memory,
          sources: runtime.sources,
          graph: runtime.graph
        });
        const graphHitCount = Array.isArray(answer.graphEvidence) ? answer.graphEvidence.length : 0;
        pairs.push({ question, answer, graphHitCount });
      }
      const snapshot = snapshotFromMemoryAnswers(
        agentId,
        action === "baseline" ? "baseline" : "latest",
        pairs
      );
      const current = (await loadProofState(agentId)) || {
        agentId,
        updatedAt: new Date().toISOString()
      };
      if (action === "baseline") {
        current.baseline = snapshot;
        current.latest = snapshot;
        current.comparison = compareProofSnapshots(snapshot, snapshot).map((item) => ({
          ...item,
          note: "baseline_recorded"
        }));
      } else {
        if (!current.baseline) {
          current.baseline = { ...snapshot, kind: "baseline", id: `proof-baseline-${Date.now().toString(36)}` };
        }
        current.latest = snapshot;
        current.comparison = compareProofSnapshots(current.baseline, snapshot);
      }
      current.judgmentStats = await collectJudgmentStats();
      current.updatedAt = new Date().toISOString();
      await writeGrowthProofState(proofFileFor(agentId), current);
      return sendJson(res, 200, {
        proof: current,
        evalSuite,
        generatedAt: new Date().toISOString()
      });
    }

    // ===== API token management (local admin surface, /api) =====

    const tokensMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/tokens$/);
    if (tokensMatch && req.method === "POST") {
      const agentId = decodeURIComponent(tokensMatch[1]);
      if (!registry.get(agentId)) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const body = await readJsonBody(req);
      const label = typeof body.label === "string" ? body.label : "default";
      const issued = await apiTokenStore.issue(agentId, label);
      return sendJson(res, 201, {
        agentId,
        tokenId: issued.record.id,
        label: issued.record.label,
        createdAt: issued.record.createdAt,
        /** Plaintext is returned exactly once — store it securely. */
        token: issued.plaintext,
        note: "令牌明文仅此一次返回，服务端只保存 SHA-256 摘要。"
      });
    }

    if (tokensMatch && req.method === "GET") {
      const agentId = decodeURIComponent(tokensMatch[1]);
      if (!registry.get(agentId)) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      return sendJson(res, 200, {
        agentId,
        tokens: apiTokenStore.listForAgent(agentId),
        generatedAt: new Date().toISOString()
      });
    }

    const tokenRevokeMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/tokens\/([^/]+)\/revoke$/);
    if (tokenRevokeMatch && req.method === "POST") {
      const agentId = decodeURIComponent(tokenRevokeMatch[1]);
      const tokenId = decodeURIComponent(tokenRevokeMatch[2]);
      const revoked = await apiTokenStore.revoke(agentId, tokenId);
      if (!revoked) {
        return sendJson(res, 404, { error: `token not found for agent: ${tokenId}` });
      }
      const { tokenHash: _hash, ...publicRecord } = revoked;
      return sendJson(res, 200, { agentId, token: publicRecord, generatedAt: new Date().toISOString() });
    }

    const usageMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/usage$/);
    if (usageMatch && req.method === "GET") {
      const agentId = decodeURIComponent(usageMatch[1]);
      if (!registry.get(agentId)) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const events = await readApiUsage(apiUsageFile, agentId);
      return sendJson(res, 200, summarizeApiUsage(agentId, events));
    }

    const evolutionMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/evolution$/);
    if (req.method === "GET" && evolutionMatch) {
      const agentId = decodeURIComponent(evolutionMatch[1]);
      const record = registry.get(agentId);
      if (!record) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const [growthRuns, proof] = await Promise.all([
        readGrowthRuns(record.growthRunsFile),
        loadProofState(agentId)
      ]);
      const eligibility = evaluateEvolutionEligibility({ record, growthRuns, proof });
      return sendJson(res, 200, {
        agentId,
        evolution: record.evolution ?? null,
        eligibility,
        generatedAt: new Date().toISOString()
      });
    }

    const evolutionCertifyMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/evolution\/certify$/);
    if (req.method === "POST" && evolutionCertifyMatch) {
      const agentId = decodeURIComponent(evolutionCertifyMatch[1]);
      const record = registry.get(agentId);
      if (!record) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const [growthRuns, proof] = await Promise.all([
        readGrowthRuns(record.growthRunsFile),
        loadProofState(agentId)
      ]);
      const eligibility = evaluateEvolutionEligibility({ record, growthRuns, proof });
      if (!eligibility.eligible) {
        return sendJson(res, 409, {
          error: "进化认证条件未满足，未发证",
          eligibility,
          generatedAt: new Date().toISOString()
        });
      }
      const certificate = buildEvolutionCertificate(record, eligibility);
      const updated = await registry.updateEvolution(agentId, certificate);
      const runtime = runtimes.get(agentId);
      if (runtime) {
        runtime.record = updated;
      }
      return sendJson(res, 200, {
        agentId,
        evolution: updated.evolution,
        eligibility,
        generatedAt: new Date().toISOString()
      });
    }

    const graphMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/graph$/);
    if (req.method === "GET" && graphMatch) {
      const agentId = decodeURIComponent(graphMatch[1]);
      const runtime = await getRuntime(agentId);
      if (!runtime) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const entities = runtime.graph.listEntities().slice(0, 40);
      const relations = runtime.graph.listRelations().slice(0, 80);
      const entityIds = new Set(entities.map((item) => item.id));
      const visibleRelations = relations.filter(
        (relation) => entityIds.has(relation.fromEntityId) && entityIds.has(relation.toEntityId)
      );
      return sendJson(res, 200, {
        agentId,
        entities: entities.map((entity) => ({
          id: entity.id,
          name: entity.name,
          type: entity.type,
          aliases: entity.aliases ?? []
        })),
        relations: visibleRelations.map((relation) => ({
          id: relation.id,
          fromEntityId: relation.fromEntityId,
          toEntityId: relation.toEntityId,
          type: relation.type,
          status: relation.status,
          confidence: relation.confidence
        })),
        totals: {
          entities: runtime.graph.listEntities().length,
          relations: runtime.graph.listRelations().length,
          conflicts: runtime.graph.listRelations().filter((item) => item.status === "conflict").length
        },
        generatedAt: new Date().toISOString()
      });
    }

    if (req.method === "GET" && url.pathname.startsWith("/api/agents/")) {
      const agentId = decodeURIComponent(url.pathname.slice("/api/agents/".length));
      if (!agentId || agentId.includes("/")) {
        return sendJson(res, 400, { error: "invalid agent id" });
      }
      const record = registry.get(agentId);
      if (!record) {
        return sendJson(res, 404, { error: `agent not found: ${agentId}` });
      }
      const runtime = await getRuntime(agentId);
      const detail = await loadAgentDetail(record, {
        status: activeGrowth?.agentId === agentId ? "learning" : "idle",
        activeRunId: activeGrowth?.agentId === agentId ? activeGrowth.runId : undefined,
        lastQa: runtime?.lastAnswer
          ? {
              question: runtime.lastAnswer.question,
              answer: runtime.lastAnswer.answer,
              confidence: runtime.lastAnswer.confidence,
              knowledgeStatus: runtime.lastAnswer.knowledgeStatus,
              generatedAt: runtime.lastAnswer.generatedAt
            }
          : null
      });
      return sendJson(res, 200, { agent: detail, record, generatedAt: new Date().toISOString() });
    }

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const dw1 = await getRuntime("dw-1");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        renderHomePage({
          researchEnabled: Boolean(searchAdapter),
          memoryChunks: dw1?.memory.list().length ?? 0,
          graphEntities: dw1?.graph.listEntities().length ?? 0,
          agentCount: registry.list().length
        })
      );
      return;
    }

    if (req.method === "GET" && url.pathname === "/review.html") {
      const html = await buildAndPersistReview();
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (req.method === "POST" && url.pathname === "/export-review") {
      const html = await buildAndPersistReview();
      return sendJson(res, 200, {
        ok: true,
        reviewFile,
        bytes: Buffer.byteLength(html, "utf8")
      });
    }

    if (req.method === "POST" && url.pathname === "/qa") {
      const runtime = await getRuntime("dw-1");
      if (!runtime) {
        return sendJson(res, 500, { error: "dw-1 runtime unavailable" });
      }
      const body = await readJsonBody(req);
      const question = typeof body.question === "string" ? body.question.trim() : "";
      const research = body.research === true;
      const exportReview = body.exportReview === true;
      if (!question) {
        return sendJson(res, 400, { error: "question is required" });
      }

      let answer;
      if (research) {
        if (!searchAdapter) {
          return sendJson(res, 503, {
            error: "Controlled research is unavailable. Configure TAVILY_API_KEY or SERPER_API_KEY, or set research=false."
          });
        }
        answer = await answerWithControlledResearch({
          question,
          memory: runtime.memory,
          searchAdapter,
          sources: runtime.sources,
          graph: runtime.graph,
          options: {
            useSemanticMemory: false,
            maxRounds: 1,
            maxQueries: 2,
            maxResultsPerQuery: 2,
            maxSources: 4,
            timeoutMs: Number.parseInt(process.env.DW1_QA_RESEARCH_TIMEOUT_MS || "60000", 10)
          }
        });
        if (answer.newSources?.length) {
          runtime.sources.push(...answer.newSources);
        }
        if (answer.newFacts?.length) {
          runtime.facts.push(...answer.newFacts);
          const verificationResults = verifyFacts(answer.newFacts);
          const review = reviewFactsForIngest({
            facts: answer.newFacts,
            sources: answer.newSources ?? [],
            verificationResults
          });
          const graphFacts = review.accepted;
          if (graphFacts.length > 0) {
            const graphVerifications = verifyFacts(graphFacts);
            if (process.env.DW1_GRAPH_LLM === "true") {
              try {
                await ingestFactsIntoGraphWithLlm(runtime.graph, graphFacts, createLlmClientFromEnv(), {
                  sources: answer.newSources,
                  verificationResults: graphVerifications
                });
              } catch {
                ingestFactsIntoGraph(runtime.graph, graphFacts, {
                  sources: answer.newSources,
                  verificationResults: graphVerifications
                });
              }
            } else {
              ingestFactsIntoGraph(runtime.graph, graphFacts, {
                sources: answer.newSources,
                verificationResults: graphVerifications
              });
            }
          }
          await runtime.graph.persist();
        }
        await runtime.memory.persist();
      } else {
        answer = answerFromMemory({
          question,
          memory: runtime.memory,
          sources: runtime.sources,
          graph: runtime.graph
        });
      }

      runtime.lastAnswer = answer;
      let exportInfo = null;
      if (exportReview) {
        const html = await buildAndPersistReview();
        exportInfo = { reviewFile, bytes: Buffer.byteLength(html, "utf8") };
      }

      return sendJson(res, 200, {
        question: answer.question,
        knowledgeStatus: answer.knowledgeStatus,
        confidence: answer.confidence,
        answer: answer.answer,
        knownFromMemory: answer.knownFromMemory,
        knowledgeGaps: answer.knowledgeGaps,
        citations: answer.citations,
        suggestedLearningQueries: answer.suggestedLearningQueries,
        researchPerformed: "researchPerformed" in answer ? answer.researchPerformed : false,
        memoryChunks: runtime.memory.list().length,
        graphEntities: runtime.graph.listEntities().length,
        graphRelations: runtime.graph.listRelations().length,
        export: exportInfo
      });
    }

    sendJson(res, 404, { error: "not found" });
  } catch (error) {
    sendJson(res, 500, {
      error: error instanceof Error ? error.message : String(error)
    });
  }
});

server.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    console.error(`Port ${host}:${port} is already in use.`);
    console.error(`Free it (macOS/Linux): lsof -ti tcp:${port} | xargs kill`);
    console.error(`Or start on another port: DW1_QA_PORT=8788 npm run qa:server`);
    process.exit(1);
  }
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

server.listen(port, host, async () => {
  console.log("Evo-Agent local API / Observatory backend");
  console.log("=======================================");
  console.log(`Listening: http://${host}:${port}`);
  console.log(`Registry: ${registryFile}`);
  console.log(`Agents: ${registry.list().map((agent) => agent.id).join(", ")}`);
  console.log(`Research: ${searchAdapter ? "enabled" : "disabled"}`);
  console.log(
    "Endpoints: catalog/ask/growth-proof + agents/growth/collab/autonomy/review-queue + POST /qa"
  );
  try {
    const autonomy = await readAutonomyState(autonomyStateFile);
    syncAutonomyScheduler(autonomy.enabled);
    console.log(
      `Autonomy: enabled=${autonomy.enabled} interval=${autonomy.intervalMinutes}m review=${autonomy.autoReviewMode || "hybrid"}`
    );
  } catch (error) {
    console.warn("Autonomy scheduler bootstrap failed:", error instanceof Error ? error.message : String(error));
  }
});

function parseLlmBindingInput(value) {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const provider = String(value.provider || "env_default").trim();
  if (provider !== "env_default" && provider !== "ollama" && provider !== "openai_compatible") {
    throw new Error("llm.provider must be env_default | ollama | openai_compatible");
  }
  return {
    provider,
    model: typeof value.model === "string" && value.model.trim() ? value.model.trim() : undefined,
    baseUrl: typeof value.baseUrl === "string" && value.baseUrl.trim() ? value.baseUrl.trim() : undefined,
    apiKeyEnv: typeof value.apiKeyEnv === "string" && value.apiKeyEnv.trim() ? value.apiKeyEnv.trim() : undefined
  };
}

function parseEvalSuiteInput(value) {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const suite = value
    .map((item, index) => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const question =
        typeof item.question === "string"
          ? item.question.trim()
          : typeof item === "string"
            ? item.trim()
            : "";
      if (!question) {
        return null;
      }
      const id =
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : `custom-${index + 1}`;
      const tag = typeof item.tag === "string" && item.tag.trim() ? item.tag.trim() : "custom";
      return { id, question, tag };
    })
    .filter(Boolean);
  return suite.length > 0 ? suite : undefined;
}

function parseAutoReviewMode(value, fallback = "hybrid") {
  if (value === "human_only" || value === "hybrid" || value === "autonomy_preferred") {
    return value;
  }
  return fallback;
}

function syncAutonomyScheduler(enabled) {
  if (autonomyScheduler) {
    clearInterval(autonomyScheduler);
    autonomyScheduler = null;
  }
  if (!enabled) {
    console.log("Autonomy scheduler: stopped");
    return;
  }
  if (!searchAdapter) {
    console.warn("Autonomy scheduler: enabled but search adapter missing; ticks will no-op until keys are set");
  }
  autonomyScheduler = setInterval(() => {
    void maybeScheduledAutonomyTick();
  }, autonomyPollMs);
  console.log(`Autonomy scheduler: polling every ${autonomyPollMs}ms`);
}

async function maybeScheduledAutonomyTick() {
  if (!searchAdapter || activeGrowth || activeCollabId || autonomyTickRunning) {
    return;
  }
  const current = await readAutonomyState(autonomyStateFile);
  if (!current.enabled) {
    syncAutonomyScheduler(false);
    return;
  }
  const planned = planAutonomyTick({
    state: current,
    agents: registry.list()
  });
  if (planned.triggeredAgentIds.length === 0) {
    return;
  }
  console.log(`Autonomy scheduler tick → ${planned.triggeredAgentIds.join(", ")}`);
  beginAutonomyTick(planned);
}

function beginAutonomyTick(planned) {
  autonomyTickRunning = true;
  void (async () => {
    await writeAutonomyState(autonomyStateFile, planned.state);
    const triggered = [];
    try {
      for (const agentId of planned.triggeredAgentIds) {
        const runtime = await getRuntime(agentId);
        if (!runtime) continue;
        const topic = defaultLearningTopic(runtime.record);
        const llmResolved = createLlmClientFromBinding(runtime.record.llm);
        const run = await runDw1GrowthCycle({
          agentId,
          topic,
          memory: runtime.memory,
          graph: runtime.graph,
          searchAdapter,
          knownSources: runtime.sources,
          knownFacts: runtime.facts,
          charter: runtime.record.charter,
          growthKind: runtime.record.growthKind,
          llm: llmResolved
            ? {
                client: llmResolved.client,
                provider: llmResolved.provider,
                model: llmResolved.model,
                useForFacts: true
              }
            : undefined,
          options: {
            maxRounds: 1,
            maxSourcesPerRound: 3,
            timeoutMs: 90_000
          }
        });
        await upsertGrowthRun(runtime.record.growthRunsFile, run);
        if (run.status === "completed" && runtime.record.charter) {
          const advanced = advanceCurriculumAfterRun(runtime.record.charter, run.rounds);
          runtime.record = await registry.updateCharter(agentId, advanced);
        }
        if (run.reviewFlags?.length) {
          await enqueueFlagsForAgent(agentId, run.reviewFlags);
        }
        triggered.push({ agentId, growthRunId: run.id, status: run.status });
      }
      const after = await readAutonomyState(autonomyStateFile);
      await writeAutonomyState(autonomyStateFile, {
        ...after,
        lastJobIds: triggered.map((item) => item.growthRunId),
        updatedAt: new Date().toISOString()
      });
    } catch (error) {
      console.error("Autonomy tick failed:", error instanceof Error ? error.message : String(error));
    } finally {
      autonomyTickRunning = false;
    }
  })();
}

async function enqueueFlagsForAgent(agentId, flags) {
  const state = await readAutonomyState(autonomyStateFile);
  const runtime = await getRuntime(agentId);
  const llmResolved = runtime ? createLlmClientFromBinding(runtime.record.llm) : undefined;
  return enqueueReviewFlags(reviewQueueFile, agentId, flags, {
    autoReviewMode: state.autoReviewMode || "hybrid",
    llm: llmResolved?.client,
    judgmentFile: judgmentMemoryFile,
    domainHint: runtime?.record.domain
  });
}

function proofFileFor(agentId) {
  return process.env.DW1_GROWTH_PROOF_DIR
    ? `${process.env.DW1_GROWTH_PROOF_DIR.replace(/\/$/, "")}/${agentId}.json`
    : `data/phase4/growth-proof/${agentId}.json`;
}

async function loadProofState(agentId) {
  return readGrowthProofState(proofFileFor(agentId));
}

async function collectJudgmentStats() {
  const [queue, memory] = await Promise.all([
    listReviewQueue(reviewQueueFile),
    readJudgmentMemory(judgmentMemoryFile)
  ]);
  return {
    pendingReview: queue.filter((item) => item.status === "needs_review").length,
    autonomyResolved: queue.filter((item) => item.resolvedBy === "autonomy").length,
    humanResolved: queue.filter((item) => item.resolvedBy === "human").length,
    humanOverrides: memory.filter((item) => item.override).length
  };
}

async function runAgentAsk(runtime, question, research) {
  if (research) {
    if (!searchAdapter) {
      const error = new Error(
        "Controlled research is unavailable. Configure TAVILY_API_KEY or SERPER_API_KEY, or set research=false."
      );
      error.statusCode = 503;
      throw error;
    }
    const answer = await answerWithControlledResearch({
      question,
      memory: runtime.memory,
      searchAdapter,
      sources: runtime.sources,
      graph: runtime.graph,
      options: {
        useSemanticMemory: false,
        maxRounds: 1,
        maxQueries: 2,
        maxResultsPerQuery: 2,
        maxSources: 4,
        timeoutMs: Number.parseInt(process.env.DW1_QA_RESEARCH_TIMEOUT_MS || "60000", 10)
      }
    });
    if (answer.newSources?.length) {
      runtime.sources.push(...answer.newSources);
    }
    if (answer.newFacts?.length) {
      runtime.facts.push(...answer.newFacts);
      const verificationResults = verifyFacts(answer.newFacts);
      const review = reviewFactsForIngest({
        facts: answer.newFacts,
        sources: answer.newSources ?? [],
        verificationResults
      });
      const graphFacts = review.accepted;
      if (graphFacts.length > 0) {
        const graphVerifications = verifyFacts(graphFacts);
        ingestFactsIntoGraph(runtime.graph, graphFacts, {
          sources: answer.newSources,
          verificationResults: graphVerifications
        });
      }
      await runtime.graph.persist();
    }
    await runtime.memory.persist();
    return answer;
  }

  return answerFromMemory({
    question,
    memory: runtime.memory,
    sources: runtime.sources,
    graph: runtime.graph
  });
}

async function getRuntime(agentId) {
  const record = registry.get(agentId);
  if (!record) {
    return null;
  }
  const existing = runtimes.get(agentId);
  if (existing) {
    return existing;
  }

  const memory = await FileRagStore.open(record.memoryFile);
  let graph;
  if (agentId === "dw-1" && (process.env.DW1_GRAPH_BACKEND || "file").toLowerCase() === "neo4j") {
    const opened = await openGraphStoreFromEnv(process.env, record.graphFile);
    if (opened.warning) {
      console.warn(opened.warning);
    }
    graph = opened.store;
  } else {
    graph = await FileGraphStore.open(record.graphFile);
  }

  const runtime = {
    record,
    memory,
    graph,
    sources: [],
    facts: [],
    lastAnswer: null
  };
  runtimes.set(agentId, runtime);
  return runtime;
}

async function buildAndPersistReview() {
  const runtime = await getRuntime("dw-1");
  if (!runtime) {
    throw new Error("dw-1 runtime unavailable");
  }
  const verificationResults = runtime.facts.length > 0 ? verifyFacts(runtime.facts) : [];
  const memoryQa = runtime.lastAnswer ? toReviewMemoryQaSnapshot(runtime.lastAnswer) : undefined;
  const conflictRelationCount = runtime.graph
    .listRelations()
    .filter((relation) => relation.status === "conflict").length;
  const model = buildReviewDashboard({
    tasks: [
      {
        id: "qa-server-task",
        title: runtime.lastAnswer?.question || "Local Q&A session",
        objective: "Review memory Q&A / controlled research / graph evidence",
        queries: runtime.lastAnswer?.suggestedLearningQueries?.slice(0, 3) || [],
        expectedOutput: "review dashboard export",
        completionCriteria: ["answer reviewed"],
        status: "completed"
      }
    ],
    sources: runtime.sources,
    facts: runtime.facts,
    verificationResults,
    memoryHits: runtime.lastAnswer ? runtime.memory.retrieve(runtime.lastAnswer.question, 5) : [],
    memoryQa,
    graph: {
      entityCount: runtime.graph.listEntities().length,
      relationCount: runtime.graph.listRelations().length,
      conflictRelationCount,
      topEntities: runtime.graph.listEntities().slice(0, 8),
      topRelations: runtime.graph.listRelations().slice(0, 8)
    }
  });
  const html = renderReviewDashboardHtml(model);
  const outputPath = resolve(reviewFile);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, html, "utf8");
  return html;
}

function renderHomePage(state) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Evo-Agent Local API</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 0; background: #f8fafc; color: #0f172a; }
    main { max-width: 820px; margin: 0 auto; padding: 28px 16px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 18px; }
    .tag { display:inline-block; border:1px solid #e2e8f0; border-radius:999px; padding:2px 8px; font-size:12px; color:#475569; margin-right:6px; }
  </style>
</head>
<body>
  <main>
    <h1>Evo-Agent 本机 API</h1>
    <section class="card">
      <p>
        <span class="tag">agents=${state.agentCount}</span>
        <span class="tag">dw1Chunks=${state.memoryChunks}</span>
        <span class="tag">dw1Entities=${state.graphEntities}</span>
        <span class="tag">research=${state.researchEnabled ? "enabled" : "disabled"}</span>
      </p>
      <p>请使用 Observatory（Vite）作为主界面：<code>npm run dev:observatory</code></p>
      <p>兼容入口仍保留 <code>POST /qa</code>（DW-1）。</p>
    </section>
  </main>
</body>
</html>`;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw);
}

function sendCors(res, status = 204) {
  res.writeHead(status, corsHeaders());
  res.end();
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Max-Age": "86400"
  };
}

function sendJson(res, status, payload) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...corsHeaders()
  });
  res.end(body);
}

function loadLocalEnv() {
  for (const fileName of [".env", ".env.local"]) {
    const filePath = resolve(process.cwd(), fileName);
    if (!existsSync(filePath)) {
      continue;
    }
    const text = readFileSync(filePath, "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }
      const index = trimmed.indexOf("=");
      const key = trimmed.slice(0, index).trim();
      let value = trimmed.slice(index + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}
