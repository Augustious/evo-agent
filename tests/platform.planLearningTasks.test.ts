import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compileGrowthCharter, confirmGrowthCharter, advanceCurriculumAfterRun } from "../src/platform/growthCharter.js";
import { planLearningTasks, resolveGrowthTopic } from "../src/platform/planLearningTasks.js";

describe("planLearningTasks", () => {
  it("prefers unfinished curriculum over news fallback", () => {
    const charter = confirmGrowthCharter(
      compileGrowthCharter({
        domain: "semiconductors",
        learningGoals: ["Map foundries", "Track EUV"],
        compiledFrom: "user"
      })
    );
    const plan = planLearningTasks({
      topic: "Taiwan foundry capacity",
      charter,
      growthKind: "news_research",
      maxRounds: 2
    });
    assert.equal(plan.source, "curriculum");
    assert.equal(plan.tasks.length, 2);
    assert.equal(plan.tasks[0]?.curriculumItemId, charter.curriculum[0]?.id);
    assert.ok(plan.tasks[0]?.queries.some((query) => /foundries/i.test(query)));
  });

  it("falls back to news plan when curriculum is complete", () => {
    const charter = confirmGrowthCharter(
      compileGrowthCharter({
        domain: "financial news",
        learningGoals: ["Track Fed"],
        compiledFrom: "seed"
      })
    );
    charter.curriculum = charter.curriculum.map((item) => ({ ...item, status: "done" }));
    const plan = planLearningTasks({
      topic: "Federal Reserve rate decision",
      charter,
      growthKind: "news_research",
      maxRounds: 2
    });
    assert.equal(plan.source, "news_fallback");
    assert.ok(plan.tasks.length >= 1);
    assert.equal(plan.tasks[0]?.curriculumItemId, undefined);
  });

  it("uses general_research fallback tasks without charter curriculum", () => {
    const plan = planLearningTasks({
      topic: "battery recycling supply chain",
      growthKind: "general_research",
      maxRounds: 2
    });
    assert.equal(plan.source, "general_fallback");
    assert.equal(plan.strategy, "general_research");
    assert.equal(plan.tasks[0]?.id, "general-explore");
  });

  it("resolveGrowthTopic uses first pending curriculum when topic empty", () => {
    const charter = confirmGrowthCharter(
      compileGrowthCharter({
        domain: "macro",
        learningGoals: ["Fiscal stance", "Spillover"],
        compiledFrom: "user"
      })
    );
    assert.equal(resolveGrowthTopic({ charter }), "Fiscal stance");
    assert.equal(resolveGrowthTopic({ requestedTopic: "Custom", charter }), "Custom");
  });

  it("advanceCurriculumAfterRun marks successful items done", () => {
    const charter = confirmGrowthCharter(
      compileGrowthCharter({
        domain: "macro",
        learningGoals: ["Fiscal stance", "Spillover"],
        compiledFrom: "user"
      })
    );
    const advanced = advanceCurriculumAfterRun(charter, [
      { curriculumItemId: charter.curriculum[0]?.id, status: "completed", newFactCount: 2 },
      { curriculumItemId: charter.curriculum[1]?.id, status: "completed", newFactCount: 0 }
    ]);
    assert.equal(advanced.curriculum[0]?.status, "done");
    assert.equal(advanced.curriculum[1]?.status, "in_progress");
  });
});
