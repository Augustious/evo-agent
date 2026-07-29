import { existsSync, readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";

import {
  appendSmokeRun,
  assessSourcesQuality,
  buildObservationSnapshot,
  collectSources,
  createNewsTaskPlan,
  createSearchAdapterFromEnv,
  expandedRealSmokeScenarios,
  extractFactsFromSources,
  generateNewsReport,
  InMemoryRagStore,
  PageParsingSearchAdapter,
  verifyFacts
} from "../dist/src/dw1/index.js";

loadLocalEnv();
EventEmitter.defaultMaxListeners = 80;

const REQUEST_TIMEOUT_MS = 8_000;
const SCENARIO_TIMEOUT_MS = 30_000;
const scenarioFilter = process.env.DW1_EXPANDED_SCENARIO_FILTER?.toLowerCase();
const scenarios = scenarioFilter
  ? expandedRealSmokeScenarios.filter((scenario) => scenario.topic.toLowerCase().includes(scenarioFilter))
  : expandedRealSmokeScenarios;
const summaries = [];

for (const scenario of scenarios) {
  try {
    summaries.push(await withTimeout(runScenario(scenario), SCENARIO_TIMEOUT_MS, scenario.topic));
  } catch (error) {
    summaries.push(failedSummary(scenario.topic, error));
  }
}

const history = await appendSmokeRun("data/dw1-expanded-smoke-history.json", {
  id: `expanded-smoke-${Date.now().toString(36)}`,
  generatedAt: new Date().toISOString(),
  filter: scenarioFilter,
  summaries
});

console.log("DW-1 expanded real data smoke summary");
console.log("=====================================");
for (const [index, summary] of summaries.entries()) {
  console.log(`${index + 1}. ${summary.topic}`);
  console.log(`   sources=${summary.sourceCount}, facts=${summary.factCount}, verifications=${summary.verificationCount}`);
  console.log(`   confidence=${summary.confidence}, conflicts=${summary.conflictCount}, memoryHits=${summary.memoryHits}`);
  console.log(`   avgPageQuality=${summary.averagePageQuality}, lowQualitySources=${summary.lowQualitySources}`);
  console.log(`   topSource=[${summary.topSourceTier}] ${summary.topSourceTitle}`);
}
console.log(`History runs stored: ${history.length}`);

if (summaries.every((summary) => summary.sourceCount === 0)) {
  process.exitCode = 1;
}

async function runScenario(scenario) {
  const tasks = createNewsTaskPlan(scenario);
  const eventTask = tasks[0];
  if (!eventTask) {
    throw new Error(`DW-1 did not create tasks for ${scenario.topic}`);
  }

  const fetcher = createTimeoutFetch(REQUEST_TIMEOUT_MS);
  const limitedTask = {
    ...eventTask,
    queries: scenario.queries ?? eventTask.queries.slice(0, 2)
  };
  const searchAdapter = new PageParsingSearchAdapter(createSearchAdapterFromEnv(process.env, { fetcher, maxResults: 2 }), {
    fetcher,
    maxCharacters: 2_000
  });
  const sources = await collectSources(limitedTask, searchAdapter);
  const facts = extractFactsFromSources(sources);
  const verificationResults = verifyFacts(facts);
  const memory = new InMemoryRagStore();
  memory.addMany(sources, facts);
  const report = generateNewsReport({
    facts,
    task: scenario,
    sources,
    verificationResults
  });
  const snapshot = buildObservationSnapshot({
    tasks: [{ ...limitedTask, status: sources.length > 0 ? "completed" : "failed" }],
    sources,
    facts,
    verificationResults
  });
  const quality = assessSourcesQuality(sources);
  const topSource = sources[0];

  return {
    topic: scenario.topic,
    sourceCount: sources.length,
    factCount: facts.length,
    verificationCount: verificationResults.length,
    confidence: report.confidence,
    conflictCount: snapshot.conflictCount,
    memoryHits: memory.retrieve(scenario.topic).length,
    averagePageQuality: average(quality.map((assessment) => assessment.score)).toFixed(1),
    lowQualitySources: quality.filter((assessment) => assessment.score < 60).length,
    topSourceTier: topSource?.tier ?? "none",
    topSourceTitle: topSource?.title ?? "none"
  };
}

function failedSummary(topic, error) {
  return {
    topic,
    sourceCount: 0,
    factCount: 0,
    verificationCount: 0,
    confidence: "failed",
    conflictCount: 0,
    memoryHits: 0,
    averagePageQuality: "0.0",
    lowQualitySources: 0,
    topSourceTier: "none",
    topSourceTitle: error instanceof Error ? error.message : "Unknown error"
  };
}

function withTimeout(promise, timeoutMs, label) {
  return new Promise((resolvePromise, rejectPromise) => {
    const timeout = setTimeout(() => {
      rejectPromise(new Error(`Scenario timed out after ${timeoutMs}ms: ${label}`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timeout);
        resolvePromise(value);
      },
      (error) => {
        clearTimeout(timeout);
        rejectPromise(error);
      }
    );
  });
}

function createTimeoutFetch(timeoutMs) {
  return async (input, init = {}) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(input, {
        ...init,
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
  };
}

function average(values) {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function loadLocalEnv() {
  for (const filename of [".env", ".env.local"]) {
    const path = resolve(process.cwd(), filename);
    if (!existsSync(path)) {
      continue;
    }

    const content = readFileSync(path, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }

      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex <= 0) {
        continue;
      }

      const key = trimmed.slice(0, separatorIndex).trim();
      const value = trimmed.slice(separatorIndex + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  }
}
