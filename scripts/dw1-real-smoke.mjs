import { existsSync, readFileSync } from "node:fs";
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

const queryInput = {
  topic: "Federal Reserve rate decision impact on Asian equities",
  region: "Asia",
  timeRange: "latest",
  reportType: "impact_analysis"
};

const tasks = createNewsTaskPlan(queryInput);
const eventTask = tasks[0];

if (!eventTask) {
  throw new Error("DW-1 did not create an event fact task.");
}

const searchAdapter = new PageParsingSearchAdapter(createSearchAdapterFromEnv(), {
  maxCharacters: 4_000
});
const sources = await collectSources(eventTask, searchAdapter);
const facts = extractFactsFromSources(sources);
const verificationResults = verifyFacts(facts);
const memory = new InMemoryRagStore();
memory.addMany(sources, facts);
const report = generateNewsReport({
  task: queryInput,
  sources,
  verificationResults
});
const snapshot = buildObservationSnapshot({
  tasks: [{ ...eventTask, status: sources.length > 0 ? "completed" : "failed" }],
  sources,
  facts,
  verificationResults
});

console.log("DW-1 real data smoke result");
console.log("===========================");
console.log(`Sources collected: ${sources.length}`);
console.log(`Facts extracted: ${facts.length}`);
console.log(`Verification groups: ${verificationResults.length}`);
console.log(`Report confidence: ${report.confidence}`);
console.log(`Memory hits for query: ${memory.retrieve(queryInput.topic).length}`);
console.log(`Conflicts: ${snapshot.conflictCount}`);
console.log("");
console.log("Top sources:");
for (const [index, source] of sources.slice(0, 5).entries()) {
  console.log(`${index + 1}. [${source.tier}] ${source.title}`);
  console.log(`   ${source.url}`);
  console.log(`   Summary: ${source.summary.slice(0, 180)}`);
}
console.log("");
console.log("Report lead:");
console.log(report.lead);
console.log("");
console.log("Risk notes:");
for (const note of report.riskNotes) {
  console.log(`- ${note}`);
}

if (sources.length === 0) {
  process.exitCode = 1;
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
