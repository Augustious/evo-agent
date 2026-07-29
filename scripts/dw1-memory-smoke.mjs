import { FileRagStore } from "../dist/src/dw1/index.js";

const filePath = "data/dw1-memory-smoke.json";
const store = await FileRagStore.open(filePath);

store.addSource({
  id: "memory-smoke-source",
  title: "Federal Reserve holds rates as Asian equities move",
  url: "https://example.com/fed-asia-memory",
  sourceName: "Example Markets",
  tier: "financial_media",
  fetchedAt: new Date().toISOString(),
  summary: "The Federal Reserve held rates and Asian equities moved.",
  text: "The Federal Reserve held rates and Asian equities moved.",
  regionTags: ["US", "Asia"]
});
store.addFact({
  id: "memory-smoke-fact",
  key: "policy:fed-rates",
  statement: "The Federal Reserve held rates.",
  type: "policy",
  entities: ["Federal Reserve"],
  regionTags: ["US"],
  numericValues: [],
  sourceDocumentId: "memory-smoke-source",
  evidence: "The Federal Reserve held rates.",
  confidence: "medium",
  extractionMethod: "heuristic"
});
await store.persist();

const reloaded = await FileRagStore.open(filePath);
const hits = reloaded.retrieve("Federal Reserve Asian equities");

console.log("DW-1 persistent memory smoke");
console.log("============================");
console.log(`File: ${filePath}`);
console.log(`Chunks: ${reloaded.list().length}`);
console.log(`Hits: ${hits.length}`);
console.log(`Top hit: ${hits[0]?.chunk.id ?? "none"}`);

if (hits.length === 0) {
  process.exitCode = 1;
}
