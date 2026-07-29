import {
  FileRagStore,
  StaticSearchAdapter,
  answerWithControlledResearch
} from "../dist/src/dw1/index.js";

const filePath = "data/dw1-memory-research-smoke.json";
const memory = await FileRagStore.open(filePath);

const adapter = new StaticSearchAdapter({
  "Bank of Japan yield curve": [
    {
      title: "BOJ keeps yield curve policy under review",
      url: "https://www.boj.or.jp/en/research/yield-curve",
      snippet: "The Bank of Japan said yield curve control settings remain under review amid market volatility.",
      sourceName: "Bank of Japan",
      rawText:
        "The Bank of Japan said yield curve control settings remain under review amid market volatility. Officials reiterated that inflation trends will guide the next policy step."
    }
  ],
  "Bank of Japan yield curve official regulator exchange": [
    {
      title: "BOJ policy briefing",
      url: "https://www.boj.or.jp/en/research/briefing",
      snippet: "A Bank of Japan briefing outlined bond market operations and rate guidance.",
      sourceName: "Bank of Japan",
      rawText:
        "A Bank of Japan briefing outlined bond market operations and rate guidance. The central bank highlighted liquidity provision tools."
    }
  ]
});

const gapAnswer = await answerWithControlledResearch({
  question: "Bank of Japan yield curve",
  memory,
  searchAdapter: adapter,
  options: {
    useSemanticMemory: false,
    maxRounds: 1,
    maxQueries: 2,
    maxResultsPerQuery: 1,
    maxSources: 2
  }
});

await memory.persist();

let secondSearchCalls = 0;
const skipAnswer = await answerWithControlledResearch({
  question: "Bank of Japan yield curve",
  memory,
  searchAdapter: {
    async search(query) {
      secondSearchCalls += 1;
      return [
        {
          title: `Unexpected second search for ${query}`,
          url: "https://example.com/second-search",
          snippet: "should be skipped if memory became sufficient"
        }
      ];
    }
  },
  options: { useSemanticMemory: false }
});

console.log("DW-1 controlled research smoke");
console.log("==============================");
console.log(`File: ${filePath}`);
console.log(`Initial status: ${gapAnswer.initialKnowledgeStatus}`);
console.log(`Research performed: ${gapAnswer.researchPerformed}`);
console.log(`Rounds: ${gapAnswer.researchRounds}`);
console.log(`Queries: ${gapAnswer.queriesUsed.join(" | ")}`);
console.log(`New sources: ${gapAnswer.newSourceIds.length}`);
console.log(`New facts: ${gapAnswer.newFactIds.length}`);
console.log(`Final status: ${gapAnswer.knowledgeStatus}`);
console.log(`Second call status: ${skipAnswer.knowledgeStatus}`);
console.log(`Second call researchPerformed: ${skipAnswer.researchPerformed}`);
console.log(`Second search calls: ${secondSearchCalls}`);
console.log("--- answer preview ---");
console.log(gapAnswer.answer.split("\n").slice(0, 18).join("\n"));

if (!gapAnswer.researchPerformed || gapAnswer.newSourceIds.length === 0) {
  process.exitCode = 1;
} else if (skipAnswer.knowledgeStatus === "sufficient" && secondSearchCalls > 0) {
  process.exitCode = 1;
}
