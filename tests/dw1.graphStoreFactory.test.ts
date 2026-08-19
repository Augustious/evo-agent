import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { openGraphStoreFromEnv } from "../src/dw1/graphStoreFactory.js";

describe("graph store factory", () => {
  it("defaults to file backend", async () => {
    const opened = await openGraphStoreFromEnv(
      { DW1_GRAPH_BACKEND: "file" },
      "data/dw1-graph-factory-test.json"
    );
    assert.equal(opened.kind, "file");
    assert.equal(opened.warning, undefined);
  });

  it("falls back to file when neo4j is requested without credentials", async () => {
    const opened = await openGraphStoreFromEnv(
      { DW1_GRAPH_BACKEND: "neo4j" },
      "data/dw1-graph-factory-test.json"
    );
    assert.equal(opened.kind, "file");
    assert.match(opened.warning ?? "", /fell back to FileGraphStore/);
  });
});
