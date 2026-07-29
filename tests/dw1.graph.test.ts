import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  FileGraphStore,
  InMemoryGraphStore,
  ingestFactsIntoGraph,
  verifyFacts
} from "../src/dw1/index.js";
import type { ExtractedFact } from "../src/dw1/index.js";

const factFed: ExtractedFact = {
  id: "fact-fed",
  key: "policy:fed",
  statement: "The Federal Reserve held rates and Asian equities moved.",
  type: "policy",
  entities: ["Federal Reserve", "Asian equities"],
  regionTags: ["US", "Asia"],
  numericValues: [],
  sourceDocumentId: "source-fed",
  evidence: "The Federal Reserve held rates and Asian equities moved.",
  confidence: "high",
  extractionMethod: "heuristic"
};

const factConflictA: ExtractedFact = {
  id: "fact-cut-a",
  key: "policy:fed-cut",
  statement: "The Federal Reserve cut rates by 25 basis points.",
  type: "policy",
  entities: ["Federal Reserve"],
  regionTags: ["US"],
  numericValues: [25],
  sourceDocumentId: "source-a",
  evidence: "The Federal Reserve cut rates by 25 basis points.",
  confidence: "medium",
  extractionMethod: "heuristic"
};

const factConflictB: ExtractedFact = {
  id: "fact-cut-b",
  key: "policy:fed-cut",
  statement: "The Federal Reserve cut rates by 50 basis points.",
  type: "policy",
  entities: ["Federal Reserve"],
  regionTags: ["US"],
  numericValues: [50],
  sourceDocumentId: "source-b",
  evidence: "The Federal Reserve cut rates by 50 basis points.",
  confidence: "medium",
  extractionMethod: "heuristic"
};

describe("DW-1 lightweight GraphRAG", () => {
  it("ingests entities and relations from facts", () => {
    const store = new InMemoryGraphStore();
    const result = ingestFactsIntoGraph(store, [factFed]);

    assert.ok(result.entityCount >= 2);
    assert.ok(result.relationCount >= 1);
    assert.ok(store.listEntities().some((entity) => entity.name.includes("Federal Reserve")));
    assert.ok(store.retrieve("Federal Reserve Asia").length > 0);
  });

  it("marks conflicting verification groups without overwriting", () => {
    const store = new InMemoryGraphStore();
    // Seed two distinct entities via region labels + statement orgs.
    const left = { ...factConflictA, entities: ["Federal Reserve", "Rate Path A"] };
    const right = { ...factConflictB, entities: ["Federal Reserve", "Rate Path B"] };
    const verificationResults = verifyFacts([left, right]);
    ingestFactsIntoGraph(store, [left, right], { verificationResults });

    const conflicts = store.listRelations().filter((relation) => relation.status === "conflict");
    assert.ok(conflicts.length >= 1);
    assert.equal(conflicts[0]?.type, "conflicts_with");

    store.addRelation({
      ...(conflicts[0] as (typeof conflicts)[0]),
      status: "active",
      type: "related_to"
    });
    const stillConflict = store.listRelations().find((relation) => relation.id === conflicts[0]?.id);
    assert.equal(stillConflict?.status, "conflict");
  });

  it("persists graph snapshots to disk", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dw1-graph-"));
    const filePath = join(directory, "graph.json");

    try {
      const store = await FileGraphStore.open(filePath);
      ingestFactsIntoGraph(store, [factFed]);
      await store.persist();

      const reloaded = await FileGraphStore.open(filePath);
      assert.ok(reloaded.listEntities().length >= 2);
      assert.ok(reloaded.listRelations().length >= 1);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
