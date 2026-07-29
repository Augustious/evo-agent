import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  collectSources,
  combineHeuristicAndLlmFacts,
  createContextOptimizerFromEnv,
  createLlmClientFromEnv,
  createNewsTaskPlan,
  createSearchAdapterFromEnv,
  DeterministicContextOptimizer,
  extractFactsFromSources,
  extractFactsFromSourcesWithLlm,
  generateNewsReport,
  PageParsingSearchAdapter,
  verifyFacts
} from "../dist/src/dw1/index.js";

loadLocalEnv();

const taskInput = {
  topic: "Federal Reserve rate decision impact on Asian equities",
  region: "Asia",
  timeRange: "latest",
  reportType: "impact_analysis"
};
const task = createNewsTaskPlan(taskInput)[0];
if (!task) {
  throw new Error("DW-1 did not create a task.");
}

const searchAdapter = new PageParsingSearchAdapter(createSearchAdapterFromEnv(process.env, { maxResults: 3 }), {
  maxCharacters: 3_200
});
const sources = await collectSources(task, searchAdapter);
const heuristicFacts = extractFactsFromSources(sources);
const llmClient = createLlmClientFromEnv();

const baseline = await runLlmChannel({
  label: "deterministic",
  contextOptimizer: new DeterministicContextOptimizer(),
  llmClient,
  sources
});
const optimized = await runLlmChannel({
  label: "deepseek-optimizer",
  contextOptimizer: createContextOptimizerFromEnv(),
  llmClient,
  sources
});

const baselineCombined = combineHeuristicAndLlmFacts(heuristicFacts, baseline.llmFacts);
const optimizedCombined = combineHeuristicAndLlmFacts(heuristicFacts, optimized.llmFacts);
const baselineVerification = verifyFacts(baselineCombined);
const optimizedVerification = verifyFacts(optimizedCombined);
const baselineReport = generateNewsReport({
  facts: baselineCombined,
  task: taskInput,
  sources,
  verificationResults: baselineVerification
});
const optimizedReport = generateNewsReport({
  facts: optimizedCombined,
  task: taskInput,
  sources,
  verificationResults: optimizedVerification
});

console.log("DW-1 LLM pipeline smoke (optimizer A/B)");
console.log("======================================");
console.log(`Sources: ${sources.length}`);
console.log(`Heuristic facts: ${heuristicFacts.length}`);
console.log(`Top source: ${sources[0]?.title ?? "none"}`);
console.log(`Optimizer enabled: ${process.env.DW1_CONTEXT_OPTIMIZER_ENABLED === "true"}`);
console.log(`Optimizer model: ${process.env.DW1_CONTEXT_OPTIMIZER_MODEL ?? "n/a"}`);
console.log("");
printChannel("A) Deterministic context", baseline, baselineCombined, baselineReport);
console.log("");
printChannel("B) DeepSeek context optimizer", optimized, optimizedCombined, optimizedReport);
console.log("");
console.log("Delta (B - A)");
console.log(`LLM latency ms: ${optimized.latencyMs - baseline.latencyMs}`);
console.log(`LLM facts: ${optimized.llmFacts.length - baseline.llmFacts.length}`);
console.log(`Combined facts: ${optimizedCombined.length - baselineCombined.length}`);
console.log(
  `Fallback facts: ${countMethod(optimized.llmFacts, "llm_fallback") - countMethod(baseline.llmFacts, "llm_fallback")}`
);

if (sources.length === 0 || baseline.llmFacts.length === 0 || optimized.llmFacts.length === 0) {
  process.exitCode = 1;
}

async function runLlmChannel({ label, contextOptimizer, llmClient, sources }) {
  const startedAt = Date.now();
  const llmFacts = await extractFactsFromSourcesWithLlm(sources, llmClient, {
    contextOptimizer,
    maxSources: 1
  });
  return {
    label,
    latencyMs: Date.now() - startedAt,
    llmFacts
  };
}

function printChannel(title, channel, combinedFacts, report) {
  console.log(title);
  console.log(`LLM latency ms: ${channel.latencyMs}`);
  console.log(`LLM facts: ${channel.llmFacts.length}`);
  console.log(
    `LLM methods: llm=${countMethod(channel.llmFacts, "llm")} fallback=${countMethod(channel.llmFacts, "llm_fallback")}`
  );
  console.log(`Combined facts: ${combinedFacts.length}`);
  console.log(`Report confidence: ${report.confidence}`);
  console.log(`Risk notes: ${report.riskNotes.length}`);
  console.log(`First LLM fact: ${channel.llmFacts[0]?.statement ?? "none"}`);
}

function countMethod(facts, method) {
  return facts.filter((fact) => fact.extractionMethod === method).length;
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
