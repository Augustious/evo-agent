import { mkdir, writeFile } from "node:fs/promises";

import {
  InMemoryGraphStore,
  InMemoryRagStore,
  StaticSearchAdapter,
  answerFromMemory,
  answerWithControlledResearch,
  buildReviewDashboard,
  generateNewsReport,
  ingestFactsIntoGraph,
  readSmokeHistory,
  renderReviewDashboardHtml,
  toReviewMemoryQaSnapshot,
  verifyFacts
} from "../dist/src/dw1/index.js";

const tasks = [
  {
    id: "task-review",
    title: "Review Fed decision impact",
    objective: "Review source and fact quality",
    queries: ["Federal Reserve rate decision Asian equities"],
    expectedOutput: "review dashboard",
    completionCriteria: ["sources reviewed", "facts reviewed"],
    status: "completed"
  }
];
const sources = [
  {
    id: "source-review-a",
    title: "Fed rate cuts could prove to be a boon for Southeast Asian economies",
    url: "https://example.com/fed-asia",
    sourceName: "Example Markets",
    tier: "financial_media",
    fetchedAt: new Date().toISOString(),
    summary: "Fed cuts may support Southeast Asian economies.",
    text: "Fed cuts may support Southeast Asian economies.",
    regionTags: ["US", "Asia"]
  }
];
const facts = [
  {
    id: "fact-review-a",
    key: "market_move:fed-asia",
    statement: "Fed cuts may support Southeast Asian economies.",
    type: "market_move",
    entities: ["Fed", "Southeast Asian"],
    regionTags: ["US", "Asia"],
    numericValues: [],
    sourceDocumentId: "source-review-a",
    evidence: "Fed cuts may support Southeast Asian economies.",
    confidence: "low",
    extractionMethod: "llm"
  }
];
const verificationResults = verifyFacts(facts);
const report = generateNewsReport({
  facts,
  task: {
    topic: "Federal Reserve rate decision impact on Asian equities",
    region: "Asia",
    reportType: "impact_analysis"
  },
  sources,
  verificationResults
});

const memory = new InMemoryRagStore();
const graph = new InMemoryGraphStore();
const researchAdapter = new StaticSearchAdapter({
  "ECB digital euro": [
    {
      title: "ECB updates digital euro timeline",
      url: "https://www.ecb.europa.eu/press/digital-euro-review",
      snippet: "The European Central Bank restated its digital euro preparation timeline for markets.",
      sourceName: "European Central Bank",
      rawText:
        "The European Central Bank restated its digital euro preparation timeline for markets. Officials said wholesale settlement pilots remain under review."
    }
  ],
  "ECB digital euro official regulator exchange": [
    {
      title: "ECB digital euro briefing",
      url: "https://www.ecb.europa.eu/press/briefing-review",
      snippet: "The ECB published a digital euro briefing for banks and payment firms.",
      sourceName: "European Central Bank",
      rawText:
        "The ECB published a digital euro briefing for banks and payment firms. The note emphasized risk controls and phased testing."
    }
  ]
});

const researchAnswer = await answerWithControlledResearch({
  question: "ECB digital euro",
  memory,
  graph,
  searchAdapter: researchAdapter,
  options: {
    useSemanticMemory: false,
    maxRounds: 1,
    maxQueries: 2,
    maxResultsPerQuery: 1,
    maxSources: 2
  }
});

if (researchAnswer.newFacts?.length) {
  ingestFactsIntoGraph(graph, researchAnswer.newFacts, {
    sources: researchAnswer.newSources,
    verificationResults: verifyFacts(researchAnswer.newFacts)
  });
}

// Re-answer once so the snapshot includes graphEvidence after ingest.
const answerWithGraph = answerFromMemory({
  question: "ECB digital euro",
  memory,
  graph,
  sources: researchAnswer.newSources ?? []
});

const smokeHistory = await readSmokeHistory("data/dw1-expanded-smoke-history.json");
const conflictRelationCount = graph.listRelations().filter((relation) => relation.status === "conflict").length;
const model = buildReviewDashboard({
  tasks,
  sources,
  facts,
  verificationResults,
  smokeHistory,
  reports: [report],
  memoryHits: memory.retrieve("ECB digital euro", 5),
  memoryQa: toReviewMemoryQaSnapshot({
    ...researchAnswer,
    answer: answerWithGraph.answer,
    knowledgeStatus: answerWithGraph.knowledgeStatus,
    confidence: answerWithGraph.confidence,
    knownFromMemory: answerWithGraph.knownFromMemory,
    knowledgeGaps: answerWithGraph.knowledgeGaps,
    citations: answerWithGraph.citations,
    suggestedLearningQueries: answerWithGraph.suggestedLearningQueries,
    graphEvidence: answerWithGraph.graphEvidence,
    retrievedCount: answerWithGraph.retrievedCount
  }),
  graph: {
    entityCount: graph.listEntities().length,
    relationCount: graph.listRelations().length,
    conflictRelationCount,
    topEntities: graph.listEntities().slice(0, 8),
    topRelations: graph.listRelations().slice(0, 8)
  }
});
const html = renderReviewDashboardHtml(model);
const outputPath = "data/dw1-review-smoke.html";

await mkdir("data", { recursive: true });
await writeFile(outputPath, html, "utf8");

console.log("DW-1 review dashboard smoke");
console.log("===========================");
console.log(`Output: ${outputPath}`);
console.log(`HTML bytes: ${html.length}`);
console.log(`Reports: ${model.reports.length}`);
console.log(`Flagged facts: ${model.flaggedFacts.length}`);
console.log(`Smoke history runs: ${model.smokeHistory.length}`);
console.log(`Memory Q&A status: ${model.memoryQa?.knowledgeStatus ?? "none"}`);
console.log(`Memory Q&A research: ${model.memoryQa?.research?.performed ?? false}`);
console.log(`Memory Q&A graph hits: ${model.memoryQa?.graphEvidence?.length ?? 0}`);

if (
  !html.includes("DW-1 审阅面板") ||
  !html.includes("记忆问答 / 受控补搜") ||
  !html.includes("图谱命中") ||
  !model.memoryQa
) {
  process.exitCode = 1;
}
