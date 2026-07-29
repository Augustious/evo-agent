import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  FileGraphStore,
  createLlmClientFromEnv,
  ingestFactsIntoGraphWithLlm
} from "../dist/src/dw1/index.js";

loadLocalEnv();

const filePath = "data/dw1-graph-llm-smoke.json";
const store = await FileGraphStore.open(filePath);
const facts = [
  {
    id: "graph-llm-fact-fed",
    key: "policy:fed",
    statement: "The Federal Reserve held rates and Asian equities moved.",
    type: "policy",
    entities: ["Federal Reserve", "Asian equities"],
    regionTags: ["US", "Asia"],
    numericValues: [],
    sourceDocumentId: "graph-llm-source",
    evidence: "The Federal Reserve held rates and Asian equities moved.",
    confidence: "high",
    extractionMethod: "heuristic"
  },
  {
    id: "graph-llm-fact-boj",
    key: "policy:boj",
    statement: "The Bank of Japan said yield curve control settings remain under review.",
    type: "policy",
    entities: ["Bank of Japan"],
    regionTags: ["JP"],
    numericValues: [],
    sourceDocumentId: "graph-llm-source-boj",
    evidence: "The Bank of Japan said yield curve control settings remain under review.",
    confidence: "medium",
    extractionMethod: "heuristic"
  }
];

console.log("DW-1 LLM graph extraction smoke");
console.log("===============================");

if (process.env.DW1_GRAPH_LLM_SMOKE === "false") {
  console.log("Skipped: DW1_GRAPH_LLM_SMOKE=false");
  process.exit(0);
}

try {
  const client = createLlmClientFromEnv();
  const result = await ingestFactsIntoGraphWithLlm(store, facts, client, {
    extraction: { maxFacts: 4, maxTokens: 500 }
  });
  await store.persist();

  console.log(`File: ${filePath}`);
  console.log(`Method: ${result.method}`);
  console.log(`Entities: ${result.entityCount}`);
  console.log(`Relations: ${result.relationCount}`);
  console.log(`LLM entities applied: ${result.llmEntityCount}`);
  console.log(`LLM relations applied: ${result.llmRelationCount}`);
  console.log(`Top entity: ${store.listEntities()[0]?.name ?? "none"}`);

  if (result.entityCount < 1) {
    process.exitCode = 1;
  }
} catch (error) {
  console.log(`Skipped/failed safely: ${error instanceof Error ? error.message : String(error)}`);
  // Local model may be offline; do not fail CI/default smoke hard unless explicitly required.
  if (process.env.DW1_GRAPH_LLM_SMOKE === "true") {
    process.exitCode = 1;
  }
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
