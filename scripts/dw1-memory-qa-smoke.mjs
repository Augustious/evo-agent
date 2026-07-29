import { FileRagStore, answerFromMemory } from "../dist/src/dw1/index.js";

const filePath = "data/dw1-memory-qa-smoke.json";
const question = "Federal Reserve rates Asian equities impact";

const store = await FileRagStore.open(filePath);
const source = {
  id: "memory-qa-source",
  title: "Federal Reserve holds rates as Asian equities move",
  url: "https://example.com/fed-asia-memory-qa",
  sourceName: "Example Markets",
  tier: "financial_media",
  fetchedAt: new Date().toISOString(),
  summary: "The Federal Reserve held rates and Asian equities moved.",
  text: "The Federal Reserve held rates and Asian equities moved.",
  regionTags: ["US", "Asia"]
};

store.addSource(source);
store.addFact({
  id: "memory-qa-fact-fed",
  key: "policy:fed-rates",
  statement: "The Federal Reserve held rates.",
  type: "policy",
  entities: ["Federal Reserve"],
  regionTags: ["US"],
  numericValues: [],
  sourceDocumentId: source.id,
  evidence: "The Federal Reserve held rates.",
  confidence: "high",
  extractionMethod: "heuristic"
});
store.addFact({
  id: "memory-qa-fact-asia",
  key: "market:asia-equities",
  statement: "Asian equities moved after the Federal Reserve decision.",
  type: "market_move",
  entities: ["Asian equities", "Federal Reserve"],
  regionTags: ["Asia"],
  numericValues: [],
  sourceDocumentId: source.id,
  evidence: "Asian equities moved after the Federal Reserve decision.",
  confidence: "medium",
  extractionMethod: "heuristic"
});
await store.persist();

const reloaded = await FileRagStore.open(filePath);
const answer = answerFromMemory({
  question,
  memory: reloaded,
  sources: [source]
});

const gapAnswer = answerFromMemory({
  question: "What did the ECB announce about digital euro timelines?",
  memory: reloaded
});

console.log("DW-1 memory-first Q&A smoke");
console.log("===========================");
console.log(`File: ${filePath}`);
console.log(`Chunks: ${reloaded.list().length}`);
console.log(`Question: ${question}`);
console.log(`Status: ${answer.knowledgeStatus}`);
console.log(`Confidence: ${answer.confidence}`);
console.log(`Citations: ${answer.citations.length}`);
console.log(`Known facts: ${answer.knownFromMemory.length}`);
console.log(`Gap question status: ${gapAnswer.knowledgeStatus}`);
console.log(`Gap suggestions: ${gapAnswer.suggestedLearningQueries.length}`);
console.log("--- answer preview ---");
console.log(answer.answer.split("\n").slice(0, 12).join("\n"));

if (answer.knowledgeStatus === "gap" || answer.citations.length === 0 || gapAnswer.knowledgeStatus !== "gap") {
  process.exitCode = 1;
}
