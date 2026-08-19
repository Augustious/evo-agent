/**
 * Workspace UX accumulate smoke:
 * 1) record growth-proof baseline
 * 2) run one capped growth cycle (static search — no network required)
 * 3) seed judgment examples via review queue hybrid + human resolve
 * 4) run growth-proof compare
 *
 * Usage: npm run smoke:workspace-ux
 */
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { InMemoryGraphStore } from "../dist/src/dw1/graphStore.js";
import { runDw1GrowthCycle } from "../dist/src/dw1/growthLoop.js";
import { InMemoryRagStore } from "../dist/src/dw1/memory.js";
import { answerFromMemory } from "../dist/src/dw1/memoryQa.js";
import {
  DEFAULT_EVAL_QUESTIONS,
  appendJudgmentExample,
  compareProofSnapshots,
  enqueueReviewFlags,
  snapshotFromMemoryAnswers,
  updateReviewQueueItem,
  writeGrowthProofState
} from "../dist/src/platform/index.js";

const root = resolve("data/phase4/workspace-smoke");
const proofFile = resolve(root, "growth-proof-dw-1.json");
const queueFile = resolve(root, "review-queue.json");
const judgmentFile = resolve(root, "judgment-memory.json");

const adapter = {
  async search(query) {
    return [
      {
        title: "Fed holds rates",
        url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary-smoke.htm",
        snippet: "The Federal Reserve kept the target range unchanged.",
        sourceName: "Federal Reserve",
        rawText:
          "The Federal Reserve kept the target range for the federal funds rate unchanged at 4.25% to 4.50%. Asian equities watched the decision closely as the won and yen reacted."
      },
      {
        title: "Asia market reaction",
        url: "https://www.reuters.com/markets/asia-fed-smoke",
        snippet: "Asian equities rose after the Fed hold.",
        sourceName: "Reuters",
        rawText:
          "Asian equities rose after the Federal Reserve held rates steady. The Nikkei gained while shipping and gold prices were little changed on the day."
      }
    ].filter((item) => /fed|asia|rate|equity|market|policy/i.test(`${query} ${item.title}`));
  }
};

async function evalSnapshot(agentId, kind, memory, graph) {
  const pairs = [];
  for (const question of DEFAULT_EVAL_QUESTIONS) {
    const answer = answerFromMemory({ question: question.question, memory, graph, sources: [] });
    pairs.push({
      question,
      answer,
      graphHitCount: answer.graphEvidence?.length ?? 0
    });
  }
  return snapshotFromMemoryAnswers(agentId, kind, pairs);
}

async function main() {
  await mkdir(root, { recursive: true });
  const memory = new InMemoryRagStore();
  const graph = new InMemoryGraphStore();

  const baseline = await evalSnapshot("dw-1", "baseline", memory, graph);
  console.log("baseline", baseline.metrics);

  const run = await runDw1GrowthCycle({
    agentId: "dw-1",
    topic: "Federal Reserve rate decision",
    region: "Asia",
    memory,
    graph,
    searchAdapter: adapter,
    options: { maxRounds: 2, maxSourcesPerRound: 4, timeoutMs: 60_000 }
  });
  console.log("growth", run.status, run.finalMetrics);

  if (run.reviewFlags?.length) {
    const created = await enqueueReviewFlags(queueFile, "dw-1", run.reviewFlags, {
      autoReviewMode: "hybrid"
    });
    const pending = created.filter((item) => item.status === "needs_review");
    if (pending[0]) {
      await updateReviewQueueItem(queueFile, pending[0].id, "accepted", "human", "smoke-human-accept", {
        judgmentFile
      });
    }
    console.log("reviewFlags", created.length, "pendingAfterAuto", pending.length);
  } else {
    await appendJudgmentExample(judgmentFile, {
      agentId: "dw-1",
      statement: "The Federal Reserve kept the policy rate unchanged.",
      reasons: ["low_confidence"],
      decision: "accepted",
      source: "human"
    });
    console.log("seeded judgment example (no flags)");
  }

  const latest = await evalSnapshot("dw-1", "latest", memory, graph);
  const comparison = compareProofSnapshots(baseline, latest);
  const improved = comparison.filter((item) => item.statusImproved || item.citationsDelta > 0).length;
  const state = {
    agentId: "dw-1",
    baseline,
    latest,
    comparison,
    updatedAt: new Date().toISOString()
  };
  await writeGrowthProofState(proofFile, state);
  await writeFile(
    resolve(root, "summary.json"),
    `${JSON.stringify(
      {
        growthStatus: run.status,
        baseline: baseline.metrics,
        latest: latest.metrics,
        improvedQuestions: improved,
        proofFile
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  console.log("latest", latest.metrics);
  console.log("improvedQuestions", improved);
  console.log("proof", proofFile);
  if (improved < 1 && latest.metrics.answered + latest.metrics.partial === 0) {
    console.warn("WARN: no measurable improvement on eval set (memory may still be sparse).");
  }
  console.log("PASS workspace-ux accumulate smoke");
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
});
