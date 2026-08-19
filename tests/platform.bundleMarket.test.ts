import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  type AgentBundle,
  FileBundleMarketStore
} from "../src/platform/index.js";

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "evo-market-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function sampleBundle(evolution = true): AgentBundle {
  return {
    version: 1,
    kind: "evo-agent-bundle",
    exportedAt: "2026-08-19T00:00:00.000Z",
    sourceAgentId: "dw-1",
    manifest: {
      id: "dw-1",
      name: "Dreamwest-One",
      shortName: "DW-1",
      domain: "financial intelligence",
      persona: "Financial analyst",
      boundaries: [],
      forbiddenActions: [],
      reportingPrinciples: [],
      learningGoals: ["answer finance questions"],
      evalSuite: [{ id: "q1", question: "What moved markets?", tag: "markets" }],
      charter: {
        version: 1,
        valueOutcomes: ["answer finance questions"],
        curriculum: [],
        evalSuite: [{ id: "q1", question: "What moved markets?", tag: "markets" }],
        strategyHints: {},
        compiledFrom: "user"
      },
      growthKind: "news_research",
      llm: { provider: "env_default" },
      evolution: evolution
        ? {
            stage: "evo-1",
            certifiedAt: "2026-08-19T00:00:00.000Z",
            proofSnapshotId: "proof-1",
            evidence: {
              growthRunsCompleted: 1,
              factsIngested: 3,
              taskDeltaImproved: 1,
              citationsDelta: 2,
              curriculumDone: 1,
              curriculumTotal: 3
            }
          }
        : null
    },
    memoryChunks: [
      {
        id: "mem-1",
        sourceDocumentId: "src-1",
        text: "Nvidia revenue is mostly data center.",
        tags: ["nvidia"],
        createdAt: "2026-08-19T00:00:00.000Z"
      }
    ],
    graph: {
      entities: [
        {
          id: "ent-1",
          name: "Nvidia",
          type: "org",
          sourceDocumentIds: ["src-1"],
          factIds: [],
          confidence: "high",
          createdAt: "2026-08-19T00:00:00.000Z",
          updatedAt: "2026-08-19T00:00:00.000Z"
        }
      ],
      relations: [
        {
          id: "rel-1",
          fromEntityId: "ent-1",
          toEntityId: "ent-1",
          type: "related_to",
          evidence: "test",
          confidence: "medium",
          status: "active",
          createdAt: "2026-08-19T00:00:00.000Z"
        }
      ]
    },
    growthProof: null,
    notes: ["test bundle"]
  };
}

test("market publish requires an evolution certificate by default", async () => {
  await withTempDir(async (dir) => {
    const store = await FileBundleMarketStore.open(join(dir, "market.json"));
    await assert.rejects(
      () => store.publish({ bundle: sampleBundle(false) }),
      /certified evolution certificate is required/
    );
  });
});

test("market listing preserves certificate and asset counts", async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, "market.json");
    const store = await FileBundleMarketStore.open(file);
    const listing = await store.publish({
      bundle: sampleBundle(true),
      title: "DW-1 Certified Finance Asset",
      summary: "Certified market intelligence bundle",
      priceCents: 9900,
      currency: "usd",
      now: "2026-08-19T01:00:00.000Z"
    });

    assert.equal(listing.certified, true);
    assert.equal(listing.evolution?.stage, "evo-1");
    assert.equal(listing.assets.memoryChunks, 1);
    assert.equal(listing.assets.graphEntities, 1);
    assert.equal(listing.priceCents, 9900);
    assert.equal(listing.currency, "USD");

    const reopened = await FileBundleMarketStore.open(file);
    assert.equal(reopened.list().length, 1);
    assert.equal(reopened.list()[0]?.title, "DW-1 Certified Finance Asset");
    assert.equal(reopened.getBundle(listing.id)?.manifest.evolution?.stage, "evo-1");
  });
});

test("market can unpublish listings without deleting provenance", async () => {
  await withTempDir(async (dir) => {
    const store = await FileBundleMarketStore.open(join(dir, "market.json"));
    const listing = await store.publish({ bundle: sampleBundle(true) });

    const unpublished = await store.unpublish(listing.id, "2026-08-19T02:00:00.000Z");
    assert.equal(unpublished?.unpublishedAt, "2026-08-19T02:00:00.000Z");
    assert.equal(store.list().length, 0);
    assert.equal(store.list({ includeUnpublished: true }).length, 1);
    assert.equal(store.getBundle(listing.id), null, "unpublished bundles are no longer downloadable");
  });
});

test("market can explicitly list uncertified bundles for internal evaluation", async () => {
  await withTempDir(async (dir) => {
    const store = await FileBundleMarketStore.open(join(dir, "market.json"));
    const listing = await store.publish({ bundle: sampleBundle(false), requireCertified: false });
    assert.equal(listing.certified, false);
    assert.equal(listing.evolution, null);
  });
});
