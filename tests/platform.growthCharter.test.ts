import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { FileAgentRegistry } from "../src/platform/agentRegistry.js";
import {
  compileGrowthCharter,
  confirmGrowthCharter,
  summarizeCharterProgress
} from "../src/platform/growthCharter.js";

describe("growth charter", () => {
  it("compiles value outcomes, curriculum and eval suite from definition", () => {
    const charter = compileGrowthCharter({
      domain: "semiconductor supply chain",
      persona: "Careful chip industry researcher",
      learningGoals: ["Map foundries", "Track EUV equipment"],
      compiledFrom: "draft"
    });
    assert.equal(charter.version, 1);
    assert.ok(charter.valueOutcomes.length >= 2);
    assert.equal(charter.curriculum.length, 2);
    assert.equal(charter.curriculum[0]?.topic, "Map foundries");
    assert.equal(charter.evalSuite[0]?.question, "Map foundries");
    assert.equal(charter.compiledFrom, "draft");
    assert.equal(charter.confirmedAt, undefined);
  });

  it("confirm stamps confirmedAt for user-reviewed charters", () => {
    const drafted = compileGrowthCharter({
      domain: "climate policy",
      learningGoals: ["Track carbon markets"]
    });
    const confirmed = confirmGrowthCharter(drafted, "2026-08-03T00:00:00.000Z");
    assert.equal(confirmed.confirmedAt, "2026-08-03T00:00:00.000Z");
    assert.equal(confirmed.compiledFrom, "user");
    assert.equal(summarizeCharterProgress(confirmed).pending, confirmed.curriculum.length);
  });

  it("rejects create when charter is provided without confirmation", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-charter-"));
    const filePath = join(dir, "agents.json");
    try {
      const registry = await FileAgentRegistry.open(filePath);
      const charter = compileGrowthCharter({
        domain: "semiconductors",
        persona: "analyst",
        learningGoals: ["Map foundries"]
      });
      await assert.rejects(
        () =>
          registry.create({
            name: "Semi",
            shortName: "SEMI-2",
            domain: "semiconductors",
            persona: "analyst",
            charter,
            charterConfirmed: false
          }),
        /charter must be confirmed/
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("creates agent with confirmed charter and persists curriculum", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-charter-"));
    const filePath = join(dir, "agents.json");
    try {
      const registry = await FileAgentRegistry.open(filePath);
      const charter = compileGrowthCharter({
        domain: "semiconductors",
        persona: "analyst",
        learningGoals: ["Map foundries", "Track packaging"],
        compiledFrom: "draft"
      });
      const created = await registry.create({
        name: "Semi Analyst",
        shortName: "SEMI-3",
        domain: "semiconductors",
        persona: "analyst",
        learningGoals: ["Map foundries", "Track packaging"],
        charter,
        charterConfirmed: true
      });
      assert.ok(created.charter.confirmedAt);
      assert.equal(created.charter.curriculum.length, 2);
      assert.equal(created.evalSuite.length, 2);
      const reopened = await FileAgentRegistry.open(filePath);
      const loaded = reopened.get("semi-3");
      assert.ok(loaded?.charter);
      assert.equal(loaded?.charter.curriculum[0]?.topic, "Map foundries");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("hydrates legacy agents without charter field", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-charter-legacy-"));
    const filePath = join(dir, "agents.json");
    try {
      const registry = await FileAgentRegistry.open(filePath);
      const dw1 = registry.get("dw-1");
      assert.ok(dw1?.charter);
      assert.ok((dw1?.charter.curriculum.length ?? 0) >= 3);
      assert.ok(dw1?.charter.evalSuite.some((item) => item.id === "fed-asia"));
      const macro = registry.get("macro-1");
      assert.ok(macro?.charter.evalSuite.some((item) => item.id === "fiscal-stance"));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
