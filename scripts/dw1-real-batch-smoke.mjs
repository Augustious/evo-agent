import { existsSync, readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";

import {
  buildObservationSnapshot,
  collectSources,
  createNewsTaskPlan,
  createSearchAdapterFromEnv,
  extractFactsFromSources,
  generateNewsReport,
  InMemoryRagStore,
  PageParsingSearchAdapter,
  verifyFacts
} from "../dist/src/dw1/index.js";

loadLocalEnv();
EventEmitter.defaultMaxListeners = 50;

const scenarios = [
  {
    topic: "Federal Reserve rate decision impact on Asian equities",
    region: "Asia",
    timeRange: "latest",
    reportType: "impact_analysis"
  },
  {
    topic: "China central bank reserve requirement ratio impact on property and banks",
    region: "China",
    timeRange: "latest",
    reportType: "impact_analysis"
  },
  {
    topic: "Europe energy prices impact on inflation and manufacturing",
    region: "Europe",
    timeRange: "latest",
    reportType: "impact_analysis"
  }
];

const summaries = [];

for (const scenario of scenarios) {
  summaries.push(await runScenario(scenario));
}

console.log("DW-1 real data batch smoke summary");
console.log("==================================");
for (const [index, summary] of summaries.entries()) {
  console.log(`${index + 1}. ${summary.topic}`);
  console.log(`   sources=${summary.sourceCount}, facts=${summary.factCount}, verifications=${summary.verificationCount}`);
  console.log(`   confidence=${summary.confidence}, conflicts=${summary.conflictCount}, memoryHits=${summary.memoryHits}`);
  console.log(`   topSource=[${summary.topSourceTier}] ${summary.topSourceTitle}`);
}

if (summaries.some((summary) => summary.sourceCount === 0)) {
  process.exitCode = 1;
}

async function runScenario(scenario) {
  const tasks = createNewsTaskPlan(scenario);
  const eventTask = tasks[0];
  if (!eventTask) {
    throw new Error(`DW-1 did not create tasks for ${scenario.topic}`);
  }

  const searchAdapter = new PageParsingSearchAdapter(createSearchAdapterFromEnv(process.env, { maxResults: 4 }), {
    maxCharacters: 3_200
  });
  const sources = await collectSources(eventTask, searchAdapter);
  const facts = extractFactsFromSources(sources);
  const verificationResults = verifyFacts(facts);
  const memory = new InMemoryRagStore();
  memory.addMany(sources, facts);
  const report = generateNewsReport({
    task: scenario,
    sources,
    verificationResults
  });
  const snapshot = buildObservationSnapshot({
    tasks: [{ ...eventTask, status: sources.length > 0 ? "completed" : "failed" }],
    sources,
    facts,
    verificationResults
  });
  const topSource = sources[0];

  return {
    topic: scenario.topic,
    sourceCount: sources.length,
    factCount: facts.length,
    verificationCount: verificationResults.length,
    confidence: report.confidence,
    conflictCount: snapshot.conflictCount,
    memoryHits: memory.retrieve(scenario.topic).length,
    topSourceTier: topSource?.tier ?? "none",
    topSourceTitle: topSource?.title ?? "none"
  };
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
