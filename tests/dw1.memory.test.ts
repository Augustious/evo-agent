import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FileRagStore } from "../src/dw1/index.js";

describe("DW-1 persistent memory", () => {
  it("persists memory chunks and reloads them for retrieval", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dw1-memory-"));
    const filePath = join(directory, "memory.json");

    try {
      const store = await FileRagStore.open(filePath);
      store.addSource({
        id: "source-fed",
        title: "Federal Reserve holds rates",
        url: "https://www.federalreserve.gov/example",
        sourceName: "Federal Reserve",
        tier: "official",
        fetchedAt: "2026-07-28T00:00:00.000Z",
        summary: "The Federal Reserve held rates and Asian equities moved.",
        text: "The Federal Reserve held rates and Asian equities moved.",
        regionTags: ["US", "Asia"]
      });
      store.addFact({
        id: "fact-fed",
        key: "policy:fed-rates",
        statement: "The Federal Reserve held rates.",
        type: "policy",
        entities: ["Federal Reserve"],
        regionTags: ["US"],
        numericValues: [],
        sourceDocumentId: "source-fed",
        evidence: "The Federal Reserve held rates.",
        confidence: "medium",
        extractionMethod: "heuristic"
      });
      await store.persist();

      const reloaded = await FileRagStore.open(filePath);
      assert.equal(reloaded.list().length, 2);
      assert.ok(reloaded.retrieve("Federal Reserve Asian equities").length > 0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("opens an empty store when the memory file does not exist", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dw1-memory-empty-"));
    const filePath = join(directory, "missing.json");

    try {
      const store = await FileRagStore.open(filePath);
      assert.deepEqual(store.list(), []);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
