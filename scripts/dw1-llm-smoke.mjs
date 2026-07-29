import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { analyzeSourceWithLlm, createLlmClientFromEnv } from "../dist/src/dw1/index.js";

loadLocalEnv();

const model = process.env.DW1_LLM_MODEL ?? "batiai/gemma4-26b:iq4";
const source = {
  id: "llm-smoke-source",
  title: "Federal Reserve issues FOMC statement",
  url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary-example.htm",
  sourceName: "Federal Reserve",
  tier: "official",
  fetchedAt: new Date().toISOString(),
  summary: "The Federal Reserve issued an FOMC statement.",
  text:
    "The Federal Open Market Committee issued a statement after its latest rate decision. Asian equities moved as investors assessed the policy outlook.",
  regionTags: ["US", "Asia"]
};

console.log("DW-1 LLM smoke");
console.log("==============");
console.log(`Model: ${model}`);

const analysis = await analyzeSourceWithLlm(source, createLlmClientFromEnv());
console.log(`Summary: ${analysis.summary}`);
console.log(`Key facts: ${analysis.keyFacts.length}`);
console.log(`Risk notes: ${analysis.riskNotes.length}`);

if (!analysis.summary || analysis.keyFacts.length === 0) {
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
