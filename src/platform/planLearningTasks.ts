import { createNewsTaskPlan } from "../dw1/planner.js";
import type { NewsTask } from "../dw1/types.js";
import type { AgentGrowthKind } from "./agentRecord.js";
import type { CurriculumItem, GrowthCharter } from "./growthCharter.js";

export type LearningStrategy = "news_research" | "general_research";

export interface PlannedLearningTask extends NewsTask {
  curriculumItemId?: string;
}

export interface LearningPlan {
  strategy: LearningStrategy;
  tasks: PlannedLearningTask[];
  /** Curriculum items selected for this run (pending → may advance after success). */
  focusCurriculumIds: string[];
  source: "curriculum" | "news_fallback" | "general_fallback";
}

/**
 * Compile executable learning tasks for a growth cycle.
 * Prefer unfinished Growth Charter curriculum; otherwise fall back by growthKind.
 */
export function planLearningTasks(input: {
  topic: string;
  region?: string;
  growthKind?: AgentGrowthKind;
  charter?: GrowthCharter | null;
  maxRounds: number;
}): LearningPlan {
  const topic = input.topic.trim();
  const maxRounds = Math.max(1, Math.min(3, Math.trunc(input.maxRounds)));
  const strategy: LearningStrategy =
    input.growthKind === "general_research" ? "general_research" : "news_research";

  const pending = (input.charter?.curriculum ?? [])
    .filter((item) => item.status !== "done")
    .sort((left, right) => left.priority - right.priority);

  if (pending.length > 0) {
    const selected = pending.slice(0, maxRounds);
    return {
      strategy,
      source: "curriculum",
      focusCurriculumIds: selected.map((item) => item.id),
      tasks: selected.map((item, index) => curriculumToTask(item, topic, input.region, index, strategy))
    };
  }

  if (strategy === "general_research") {
    return {
      strategy,
      source: "general_fallback",
      focusCurriculumIds: [],
      tasks: buildGeneralResearchTasks(topic, input.region).slice(0, maxRounds)
    };
  }

  const newsPlan = createNewsTaskPlan({
    topic,
    region: input.region,
    timeRange: "latest",
    reportType: "impact_analysis"
  });
  const tasks = newsPlan
    .filter((task) => task.id !== "dw1-task-report-draft")
    .slice(0, maxRounds)
    .map((task) => ({ ...task }) satisfies PlannedLearningTask);

  return {
    strategy: "news_research",
    source: "news_fallback",
    focusCurriculumIds: [],
    tasks
  };
}

export function resolveGrowthTopic(input: {
  requestedTopic?: string;
  charter?: GrowthCharter | null;
}): string {
  const requested = input.requestedTopic?.trim() ?? "";
  if (requested) {
    return requested;
  }
  const pending = (input.charter?.curriculum ?? [])
    .filter((item) => item.status !== "done")
    .sort((left, right) => left.priority - right.priority);
  return pending[0]?.topic?.trim() || "";
}

function curriculumToTask(
  item: CurriculumItem,
  runTopic: string,
  region: string | undefined,
  index: number,
  strategy: LearningStrategy
): PlannedLearningTask {
  const focus = item.topic.trim();
  const combined = runTopic && runTopic !== focus ? `${runTopic} ${focus}` : focus;
  const regionHint = region?.trim();
  const queries = [
    combined,
    focus,
    regionHint ? `${focus} ${regionHint}` : `${focus} latest evidence`,
    strategy === "news_research" ? `${focus} market impact sources` : `${focus} primary sources`
  ].filter(Boolean);

  return {
    id: `curr-task-${item.id}`,
    title: focus,
    objective: `Advance curriculum item: ${focus}. Done when: ${item.doneWhen}`,
    queries: [...new Set(queries)].slice(0, 4),
    expectedOutput: "Sourced facts and graph candidates for this curriculum topic",
    completionCriteria: [item.doneWhen, "At least one accepted fact ingested when sources exist"],
    status: "pending",
    curriculumItemId: item.id
  };
}

function buildGeneralResearchTasks(topic: string, region?: string): PlannedLearningTask[] {
  const regionHint = region?.trim();
  return [
    {
      id: "general-explore",
      title: `Explore: ${topic}`,
      objective: `Collect high-quality sources about ${topic}`,
      queries: [topic, regionHint ? `${topic} ${regionHint}` : `${topic} overview`, `${topic} latest`],
      expectedOutput: "Source shortlist with summaries",
      completionCriteria: ["At least one usable source"],
      status: "pending"
    },
    {
      id: "general-extract",
      title: `Extract evidence: ${topic}`,
      objective: `Extract verifiable facts for ${topic}`,
      queries: [`${topic} evidence`, `${topic} data facts`, `${topic} official report`],
      expectedOutput: "Structured facts with sources",
      completionCriteria: ["Facts linked to source URLs"],
      status: "pending"
    },
    {
      id: "general-relations",
      title: `Map relations: ${topic}`,
      objective: `Identify entities and relations around ${topic}`,
      queries: [`${topic} stakeholders`, `${topic} causal factors`, `${topic} institutions`],
      expectedOutput: "Entity/relation candidates",
      completionCriteria: ["Graph candidates or explicit knowledge gaps"],
      status: "pending"
    }
  ];
}
