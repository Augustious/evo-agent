import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { expandedRealSmokeScenarios } from "../src/dw1/index.js";

describe("DW-1 real scenario coverage", () => {
  it("covers multiple finance market categories for expanded smoke tests", () => {
    const topics = expandedRealSmokeScenarios.map((scenario) => scenario.topic.toLowerCase()).join("\n");

    assert.equal(expandedRealSmokeScenarios.length, 5);
    assert.match(topics, /currencies/);
    assert.match(topics, /bond/);
    assert.match(topics, /oil/);
    assert.match(topics, /gold/);
    assert.match(topics, /earnings/);
    assert.ok(expandedRealSmokeScenarios.every((scenario) => scenario.timeRange === "latest"));
    assert.ok(expandedRealSmokeScenarios.every((scenario) => scenario.reportType === "impact_analysis"));
  });

  it("uses targeted query overrides for geopolitical safe-haven scenarios", () => {
    const geopoliticalScenario = expandedRealSmokeScenarios.find((scenario) =>
      scenario.topic.toLowerCase().includes("geopolitical")
    );

    assert.ok(geopoliticalScenario);
    assert.ok(geopoliticalScenario.queries);
    assert.equal(geopoliticalScenario.queries.length, 2);
    assert.ok(geopoliticalScenario.queries.every((query) => /gold|safe haven|geopolitical/i.test(query)));
  });

  it("uses targeted query overrides for US dollar emerging-market FX scenarios", () => {
    const fxScenario = expandedRealSmokeScenarios.find((scenario) =>
      scenario.topic.toLowerCase().includes("emerging market currencies")
    );

    assert.ok(fxScenario);
    assert.ok(fxScenario.queries);
    assert.equal(fxScenario.queries.length, 2);
    assert.ok(fxScenario.queries.every((query) => /dollar|usd|fx|currenc/i.test(query)));
    assert.ok(fxScenario.queries.every((query) => !/what is|definition/i.test(query)));
  });

  it("uses targeted query overrides for mega-cap earnings Nasdaq scenarios", () => {
    const earningsScenario = expandedRealSmokeScenarios.find((scenario) =>
      scenario.topic.toLowerCase().includes("earnings")
    );

    assert.ok(earningsScenario);
    assert.ok(earningsScenario.queries);
    assert.equal(earningsScenario.queries.length, 2);
    assert.ok(earningsScenario.queries.every((query) => /nasdaq|earnings/i.test(query)));
  });
});
