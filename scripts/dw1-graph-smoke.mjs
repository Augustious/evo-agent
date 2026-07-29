import {
  FileGraphStore,
  ingestFactsIntoGraph,
  verifyFacts
} from "../dist/src/dw1/index.js";

const filePath = "data/dw1-graph-smoke.json";
const store = await FileGraphStore.open(filePath);

const facts = [
  {
    id: "graph-fact-fed",
    key: "policy:fed",
    statement: "The Federal Reserve held rates and Asian equities moved.",
    type: "policy",
    entities: ["Federal Reserve", "Asian equities"],
    regionTags: ["US", "Asia"],
    numericValues: [],
    sourceDocumentId: "graph-source-fed",
    evidence: "The Federal Reserve held rates and Asian equities moved.",
    confidence: "high",
    extractionMethod: "heuristic"
  },
  {
    id: "graph-fact-cut-a",
    key: "policy:fed-cut",
    statement: "The Federal Reserve cut rates by 25 basis points.",
    type: "policy",
    entities: ["Federal Reserve", "Rate Path A"],
    regionTags: ["US"],
    numericValues: [25],
    sourceDocumentId: "graph-source-a",
    evidence: "The Federal Reserve cut rates by 25 basis points.",
    confidence: "medium",
    extractionMethod: "heuristic"
  },
  {
    id: "graph-fact-cut-b",
    key: "policy:fed-cut",
    statement: "The Federal Reserve cut rates by 50 basis points.",
    type: "policy",
    entities: ["Federal Reserve", "Rate Path B"],
    regionTags: ["US"],
    numericValues: [50],
    sourceDocumentId: "graph-source-b",
    evidence: "The Federal Reserve cut rates by 50 basis points.",
    confidence: "medium",
    extractionMethod: "heuristic"
  }
];

const verificationResults = verifyFacts(facts);
const result = ingestFactsIntoGraph(store, facts, { verificationResults });
await store.persist();
const hits = store.retrieve("Federal Reserve Asian equities", 5);
const conflicts = store.listRelations().filter((relation) => relation.status === "conflict");

console.log("DW-1 lightweight GraphRAG smoke");
console.log("===============================");
console.log(`File: ${filePath}`);
console.log(`Entities: ${result.entityCount}`);
console.log(`Relations: ${result.relationCount}`);
console.log(`Conflict relations: ${conflicts.length}`);
console.log(`Retrieve hits: ${hits.length}`);
console.log(`Top entity: ${hits[0]?.entity.name ?? "none"}`);

if (result.entityCount < 2 || hits.length === 0) {
  process.exitCode = 1;
}
