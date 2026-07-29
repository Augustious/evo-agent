import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  FileRagStore,
  PageParsingSearchAdapter,
  answerWithControlledResearch,
  createSearchAdapterFromEnv
} from "../dist/src/dw1/index.js";

loadLocalEnv();

const question =
  process.env.DW1_RESEARCH_QUESTION?.trim() ||
  "Federal Reserve rate decision impact on Asian equities";
const filePath = process.env.DW1_RESEARCH_MEMORY_FILE || "data/dw1-memory-research-real.json";
const parsePages = process.env.DW1_RESEARCH_PARSE_PAGES === "true";
const timeoutMs = Number.parseInt(
  process.env.DW1_RESEARCH_TIMEOUT_MS ?? (parsePages ? "90000" : "60000"),
  10
);

if (!process.env.TAVILY_API_KEY && !process.env.SERPER_API_KEY) {
  console.error("Missing TAVILY_API_KEY or SERPER_API_KEY in .env");
  process.exitCode = 1;
  process.exit();
}

const memory = await FileRagStore.open(filePath);
const baseAdapter = createSearchAdapterFromEnv(process.env, { maxResults: 2 });
const searchAdapter = parsePages
  ? new PageParsingSearchAdapter(baseAdapter, { maxCharacters: 2_500 })
  : baseAdapter;

console.log("DW-1 real controlled research smoke");
console.log("===================================");
console.log(`Question: ${question}`);
console.log(`Memory file: ${filePath}`);
console.log(`Timeout: ${timeoutMs}ms`);
console.log(`Parse pages: ${parsePages}`);
console.log(`Search provider: ${process.env.TAVILY_API_KEY ? "tavily" : "serper"}`);
console.log("");

const started = Date.now();
let answer;
try {
  answer = await answerWithControlledResearch({
    question,
    memory,
    searchAdapter,
    options: {
      useSemanticMemory: false,
      maxRounds: 1,
      maxQueries: 2,
      maxResultsPerQuery: 2,
      maxSources: 4,
      timeoutMs
    }
  });
  await memory.persist();
} catch (error) {
  console.error(`Controlled research failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
  process.exit();
}

const elapsedMs = Date.now() - started;

console.log(`Elapsed: ${elapsedMs}ms`);
console.log(`Initial status: ${answer.initialKnowledgeStatus}`);
console.log(`Final status: ${answer.knowledgeStatus}`);
console.log(`Confidence: ${answer.confidence}`);
console.log(`Research performed: ${answer.researchPerformed}`);
console.log(`Rounds: ${answer.researchRounds}`);
console.log(`Queries used: ${answer.queriesUsed.length}`);
for (const query of answer.queriesUsed) {
  console.log(`  - ${query}`);
}
console.log(`New sources: ${answer.newSourceIds.length}`);
console.log(`New facts: ${answer.newFactIds.length}`);
console.log(`Memory chunks: ${memory.list().length}`);
console.log(`Supplemented statements: ${answer.supplementedFromSearch.length}`);
console.log("");
console.log("Research notes:");
for (const note of answer.researchNotes) {
  console.log(`- ${note}`);
}
console.log("");
console.log("Answer preview:");
console.log(answer.answer.split("\n").slice(0, 16).join("\n"));

if (!answer.researchPerformed && answer.initialKnowledgeStatus === "gap") {
  process.exitCode = 1;
} else if (answer.initialKnowledgeStatus === "gap" && answer.newSourceIds.length === 0) {
  process.exitCode = 1;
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
