import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { FileAgentRegistry } from "../src/platform/agentRegistry.js";
import { buildDefaultAgentSeeds } from "../src/platform/seedAgents.js";

describe("agent registry", () => {
  it("seeds DW-1 and MACRO-1 on first open", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-registry-"));
    const filePath = join(dir, "agents.json");
    try {
      const registry = await FileAgentRegistry.open(filePath);
      const agents = registry.list();
      assert.equal(agents.length, 2);
      assert.ok(agents.some((agent) => agent.id === "dw-1"));
      assert.ok(agents.some((agent) => agent.id === "macro-1"));
      assert.equal(buildDefaultAgentSeeds().length, 2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("creates a namespaced agent without colliding ids", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-registry-"));
    const filePath = join(dir, "agents.json");
    try {
      const registry = await FileAgentRegistry.open(filePath);
      const created = await registry.create({
        name: "Semiconductor Analyst",
        shortName: "SEMI-1",
        domain: "semiconductor supply chain research",
        persona: "A careful semiconductor industry researcher.",
        learningGoals: ["Map foundries and materials suppliers"]
      });
      assert.equal(created.id, "semi-1");
      assert.equal(created.memoryFile, "data/agents/semi-1/memory.json");
      assert.equal(created.graphFile, "data/agents/semi-1/graph.json");
      assert.equal(created.growthRunsFile, "data/agents/semi-1/growth-runs.json");
      assert.equal(created.evalSuite.length, 1);
      assert.equal(created.evalSuite[0]?.question, "Map foundries and materials suppliers");
      assert.ok(created.charter.confirmedAt);
      assert.equal(created.charter.curriculum[0]?.topic, "Map foundries and materials suppliers");
      assert.ok(registry.get("dw-1")?.evalSuite.some((item) => item.id === "fed-asia"));
      assert.ok(registry.get("macro-1")?.evalSuite.some((item) => item.id === "fiscal-stance"));
      assert.ok(registry.get("dw-1")?.charter.valueOutcomes.length);
      assert.equal(registry.list().length, 3);
      await assert.rejects(
        () =>
          registry.create({
            name: "Dup",
            shortName: "SEMI-1",
            domain: "x",
            persona: "y"
          }),
        /already exists/
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
