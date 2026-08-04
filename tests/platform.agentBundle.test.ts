import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { InMemoryGraphStore } from "../src/dw1/graphStore.js";
import { InMemoryRagStore } from "../src/dw1/memory.js";
import { answerFromMemory } from "../src/dw1/memoryQa.js";
import {
  assertAssetIndependentOfCompute,
  buildAgentBundle,
  parseAgentBundle,
  toCreateInputFromBundle,
  writeGraphFile,
  writeMemoryFile
} from "../src/platform/agentBundle.js";
import { FileAgentRegistry } from "../src/platform/agentRegistry.js";
import { compileGrowthCharter, confirmGrowthCharter } from "../src/platform/growthCharter.js";

describe("agent bundle", () => {
  it("exports and re-imports cognitive assets without model weights", async () => {
    const dir = await mkdtemp(join(tmpdir(), "evo-bundle-"));
    try {
      const registry = await FileAgentRegistry.open(join(dir, "agents.json"));
      const source = registry.get("dw-1");
      assert.ok(source);

      const memory = new InMemoryRagStore([
        {
          id: "memory-fact-1",
          text: "The Federal Reserve held rates steady at 4.25% to 4.50%.",
          factId: "fact-1",
          tags: ["fact", "high"],
          createdAt: new Date().toISOString()
        }
      ]);
      const graph = new InMemoryGraphStore({
        entities: [
          {
            id: "ent-fed",
            name: "Federal Reserve",
            type: "org",
            sourceDocumentIds: [],
            factIds: ["fact-1"],
            confidence: "high",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }
        ],
        relations: []
      });

      const bundle = buildAgentBundle({
        record: source,
        memoryChunks: memory.list(),
        entities: graph.listEntities(),
        relations: graph.listRelations()
      });
      assert.equal(bundle.kind, "evo-agent-bundle");
      assert.equal(bundle.memoryChunks.length, 1);
      assert.ok(bundle.notes.some((note) => /NOT included/i.test(note)));

      const imported = toCreateInputFromBundle(bundle, { shortName: "DW1-COPY" });
      const created = await registry.create(imported.createInput);
      await writeMemoryFile(created.memoryFile, imported.memoryChunks);
      await writeGraphFile(created.graphFile, imported.graph);

      assert.equal(created.charter.evalSuite.length, source.charter.evalSuite.length);
      assert.equal(imported.memoryChunks[0]?.text.includes("Federal Reserve"), true);
      assert.equal(created.llm.provider, source.llm.provider);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps memory-first answers stable across compute bindings", () => {
    const memory = new InMemoryRagStore([
      {
        id: "memory-fact-asia",
        text: "Asian equities rose after the Federal Reserve held rates.",
        factId: "fact-asia",
        tags: ["fact", "medium"],
        createdAt: new Date().toISOString()
      }
    ]);
    const question = "Federal Reserve rate decision impact on Asian equities";
    const a = answerFromMemory({ question, memory, sources: [], graph: new InMemoryGraphStore() });
    const b = answerFromMemory({ question, memory, sources: [], graph: new InMemoryGraphStore() });
    const check = assertAssetIndependentOfCompute({
      before: { knowledgeStatus: a.knowledgeStatus, citationCount: a.citations.length },
      after: { knowledgeStatus: b.knowledgeStatus, citationCount: b.citations.length }
    });
    assert.equal(check.ok, true);
  });

  it("rejects invalid bundle payloads", () => {
    assert.throws(() => parseAgentBundle({ kind: "nope" }), /evo-agent-bundle/);
  });

  it("compiles import create input with confirmed charter", () => {
    const charter = confirmGrowthCharter(
      compileGrowthCharter({
        domain: "batteries",
        learningGoals: ["Map recyclers"],
        compiledFrom: "user"
      })
    );
    const bundle = buildAgentBundle({
      record: {
        id: "bat-1",
        name: "Battery Agent",
        shortName: "BAT-1",
        domain: "batteries",
        persona: "researcher",
        boundaries: [],
        forbiddenActions: [],
        reportingPrinciples: [],
        learningGoals: ["Map recyclers"],
        evalSuite: charter.evalSuite,
        charter,
        growthKind: "general_research",
        llm: { provider: "ollama", model: "demo" },
        memoryFile: "m.json",
        graphFile: "g.json",
        growthRunsFile: "r.json",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      memoryChunks: [],
      entities: [],
      relations: []
    });
    const imported = toCreateInputFromBundle(bundle, { shortName: "BAT-IMP" });
    assert.equal(imported.createInput.charterConfirmed, true);
    assert.equal(imported.createInput.growthKind, "general_research");
    assert.equal(imported.createInput.llm?.provider, "ollama");
  });
});
