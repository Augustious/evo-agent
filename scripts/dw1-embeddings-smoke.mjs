import {
  DeterministicLocalEmbeddingAdapter,
  FileRagStore,
  OllamaEmbeddingAdapter,
  answerFromMemorySemantic,
  createEmbeddingClientFromEnv,
  cosineSimilarity
} from "../dist/src/dw1/index.js";

async function loadEnvFile(path) {
  try {
    const { readFile } = await import("node:fs/promises");
    const text = await readFile(path, "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }
      const index = trimmed.indexOf("=");
      const key = trimmed.slice(0, index).trim();
      const value = trimmed.slice(index + 1).trim();
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch {
    // optional
  }
}

await loadEnvFile(".env");
await loadEnvFile(".env.local");

const filePath = "data/dw1-embeddings-smoke.json";
const store = await FileRagStore.open(filePath);

store.addSource({
  id: "embed-smoke-source",
  title: "Federal Reserve holds rates as Asian equities move",
  url: "https://example.com/fed-asia-embed",
  sourceName: "Example Markets",
  tier: "financial_media",
  fetchedAt: new Date().toISOString(),
  summary: "The Federal Reserve held rates and Asian equities moved.",
  text: "The Federal Reserve held rates and Asian equities moved.",
  regionTags: ["US", "Asia"]
});
store.addFact({
  id: "embed-smoke-fact-fed",
  key: "policy:fed-rates",
  statement: "The Federal Reserve held rates.",
  type: "policy",
  entities: ["Federal Reserve"],
  regionTags: ["US"],
  numericValues: [],
  sourceDocumentId: "embed-smoke-source",
  evidence: "The Federal Reserve held rates.",
  confidence: "high",
  extractionMethod: "heuristic"
});
store.addFact({
  id: "embed-smoke-fact-paraphrase",
  key: "policy:central-bank",
  statement: "The central bank kept the policy rate unchanged.",
  type: "policy",
  entities: ["central bank"],
  regionTags: ["US"],
  numericValues: [],
  sourceDocumentId: "embed-smoke-source",
  evidence: "The central bank kept the policy rate unchanged.",
  confidence: "medium",
  extractionMethod: "heuristic"
});

const local = new DeterministicLocalEmbeddingAdapter();
const localEmbedded = await store.ensureEmbeddings(local);
const localHits = await store.retrieveSemantic("interest rate decision Asia", local, 3, { mode: "hybrid" });
const localAnswer = await answerFromMemorySemantic({
  question: "interest rate decision Asia",
  memory: store,
  embedder: local
});
await store.persist();

console.log("DW-1 lightweight embeddings smoke");
console.log("=================================");
console.log(`File: ${filePath}`);
console.log(`Local newly embedded: ${localEmbedded}`);
console.log(`Local hybrid hits: ${localHits.length}`);
console.log(`Local top: ${localHits[0]?.chunk.id ?? "none"} score=${localHits[0]?.score?.toFixed?.(3) ?? "n/a"}`);
console.log(`Local Q&A status: ${localAnswer.knowledgeStatus} confidence=${localAnswer.confidence}`);

const provider = (process.env.DW1_EMBEDDING_PROVIDER ?? "local").toLowerCase();
let ollamaOk = false;
if (provider === "ollama" || process.env.DW1_EMBEDDING_SMOKE_OLLAMA === "true") {
  try {
    const ollama = new OllamaEmbeddingAdapter({
      model: process.env.DW1_EMBEDDING_MODEL ?? "nomic-embed-text"
    });
    const [a, b] = await ollama.embed([
      "Federal Reserve held interest rates",
      "central bank kept the policy rate unchanged"
    ]);
    const similarity = cosineSimilarity(a, b);
    console.log(`Ollama model: ${process.env.DW1_EMBEDDING_MODEL ?? "nomic-embed-text"}`);
    console.log(`Ollama paraphrase cosine: ${similarity.toFixed(4)}`);
    ollamaOk = similarity > 0.2;
  } catch (error) {
    console.log(`Ollama embed skipped/failed: ${error instanceof Error ? error.message : String(error)}`);
  }
} else {
  const client = createEmbeddingClientFromEnv();
  console.log(`Default provider client: ${client.constructor.name}`);
}

if (localHits.length === 0 || localAnswer.knowledgeStatus === "gap") {
  process.exitCode = 1;
} else if (provider === "ollama" && !ollamaOk) {
  process.exitCode = 1;
}
