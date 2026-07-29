import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { appendSmokeRun, readSmokeHistory, type SmokeRunRecord } from "../src/dw1/index.js";

describe("DW-1 smoke history", () => {
  it("appends smoke runs and keeps the most recent records", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dw1-smoke-history-"));
    const filePath = join(directory, "history.json");

    try {
      await appendSmokeRun(filePath, makeRecord("run-1"), 2);
      await appendSmokeRun(filePath, makeRecord("run-2"), 2);
      const history = await appendSmokeRun(filePath, makeRecord("run-3"), 2);

      assert.deepEqual(
        history.map((record) => record.id),
        ["run-2", "run-3"]
      );
      assert.deepEqual(
        (await readSmokeHistory(filePath)).map((record) => record.id),
        ["run-2", "run-3"]
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("returns an empty history for missing files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dw1-smoke-history-empty-"));
    const filePath = join(directory, "missing.json");

    try {
      assert.deepEqual(await readSmokeHistory(filePath), []);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

function makeRecord(id: string): SmokeRunRecord {
  return {
    id,
    generatedAt: "2026-07-28T00:00:00.000Z",
    summaries: [
      {
        topic: "US dollar moves impact on emerging market currencies",
        sourceCount: 4,
        factCount: 24,
        verificationCount: 24,
        confidence: "medium",
        conflictCount: 0,
        memoryHits: 5,
        averagePageQuality: "95.0",
        lowQualitySources: 0,
        topSourceTier: "regulator",
        topSourceTitle: "Emerging market economy currencies"
      }
    ]
  };
}
