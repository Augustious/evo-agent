import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  DeterministicContextOptimizer,
  createContextOptimizerFromEnv
} from "../dist/src/dw1/index.js";

loadLocalEnv();

if (process.env.DW1_CONTEXT_OPTIMIZER_ENABLED !== "true") {
  console.log("DW-1 context optimizer smoke");
  console.log("============================");
  console.log("Skipped: DW1_CONTEXT_OPTIMIZER_ENABLED is not true.");
  process.exit(0);
}

if (!process.env.DW1_CONTEXT_OPTIMIZER_BASE_URL) {
  console.log("DW-1 context optimizer smoke");
  console.log("============================");
  console.log("Skipped: DW1_CONTEXT_OPTIMIZER_BASE_URL is not configured.");
  process.exit(0);
}

const source = {
  id: "context-optimizer-smoke-source",
  title: "Federal Reserve holds rates as Asian equities move",
  url: "https://example.com/fed-asia-context-optimizer",
  sourceName: "Example Markets",
  tier: "financial_media",
  fetchedAt: new Date().toISOString(),
  summary: "The Federal Reserve held rates and Asian equities moved as investors reassessed policy expectations.",
  text:
    "The Federal Reserve held rates as inflation showed signs of easing. Asian equities moved higher as investors reassessed policy expectations. Bond yields were little changed, and market participants said the path of future policy would depend on incoming inflation and labor market data. Skip to main content. Subscribe to our newsletter. Follow us on social media for more market updates and unrelated promotions.",
  regionTags: ["US", "Asia"]
};

const options = {
  focus: "Federal Reserve Asian equities rates",
  maxCharacters: 600,
  maxSentences: 4
};

const deterministic = new DeterministicContextOptimizer();
const deterministicContext = await deterministic.optimize(source, options);

const optimizer = createContextOptimizerFromEnv();
const startedAt = Date.now();
const optimized = await optimizer.optimize(source, options);
const latencyMs = Date.now() - startedAt;

const usedExternal =
  optimized.replace(/\s+/g, " ").trim() !== deterministicContext.replace(/\s+/g, " ").trim();
const compressionRatio =
  deterministicContext.length === 0 ? 0 : Number((optimized.length / deterministicContext.length).toFixed(3));

console.log("DW-1 context optimizer smoke");
console.log("============================");
console.log(`Provider base URL: ${process.env.DW1_CONTEXT_OPTIMIZER_BASE_URL}`);
console.log(`Model: ${process.env.DW1_CONTEXT_OPTIMIZER_MODEL ?? "(adapter default)"}`);
console.log(`Latency ms: ${latencyMs}`);
console.log(`Deterministic characters: ${deterministicContext.length}`);
console.log(`Optimized characters: ${optimized.length}`);
console.log(`Compression vs deterministic: ${compressionRatio}`);
console.log(`Used external optimizer output: ${usedExternal}`);
console.log(`Preview: ${optimized.slice(0, 220)}`);

if (optimized.length === 0) {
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
