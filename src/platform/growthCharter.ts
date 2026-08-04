import type { EvalQuestion } from "./growthProof.js";
import { buildEvalSuiteFromGoals, resolveEvalSuite } from "./growthProof.js";

export type CurriculumItemStatus = "pending" | "in_progress" | "done";

export interface CurriculumItem {
  id: string;
  topic: string;
  priority: number;
  doneWhen: string;
  status: CurriculumItemStatus;
}

export interface CharterStrategyHints {
  outputStyle?: string;
  sourcePreferences?: string[];
  notes?: string[];
}

export interface GrowthCharter {
  version: 1;
  valueOutcomes: string[];
  curriculum: CurriculumItem[];
  evalSuite: EvalQuestion[];
  strategyHints: CharterStrategyHints;
  compiledFrom: "seed" | "draft" | "user" | "legacy";
  confirmedAt?: string;
}

export interface CompileGrowthCharterInput {
  domain: string;
  persona?: string;
  learningGoals?: string[];
  valueOutcomes?: string[];
  curriculum?: Array<Partial<CurriculumItem> & { topic: string }>;
  evalSuite?: EvalQuestion[];
  strategyHints?: CharterStrategyHints;
  compiledFrom?: GrowthCharter["compiledFrom"];
  confirmedAt?: string;
  agentId?: string;
}

/**
 * Deterministically compile a Growth Charter from agent definition fields.
 * LLM-assisted drafting can wrap this later; VC-7 keeps compile local and reviewable.
 */
export function compileGrowthCharter(input: CompileGrowthCharterInput): GrowthCharter {
  const domain = input.domain.trim();
  if (!domain) {
    throw new Error("domain is required to compile a growth charter");
  }

  const learningGoals = cleanStrings(input.learningGoals);
  const valueOutcomes =
    cleanStrings(input.valueOutcomes).length > 0
      ? cleanStrings(input.valueOutcomes).slice(0, 6)
      : defaultValueOutcomes(domain, learningGoals);

  const curriculum =
    input.curriculum && input.curriculum.length > 0
      ? normalizeCurriculum(input.curriculum)
      : defaultCurriculum(domain, learningGoals);

  const evalSuite = resolveEvalSuite({
    agentId: input.agentId,
    evalSuite: input.evalSuite,
    learningGoals: learningGoals.length > 0 ? learningGoals : valueOutcomes,
    domain
  });

  const strategyHints = normalizeStrategyHints(input.strategyHints, domain, input.persona);

  return {
    version: 1,
    valueOutcomes,
    curriculum,
    evalSuite,
    strategyHints,
    compiledFrom: input.compiledFrom ?? "draft",
    confirmedAt: input.confirmedAt
  };
}

export function confirmGrowthCharter(charter: GrowthCharter, at = new Date().toISOString()): GrowthCharter {
  return {
    ...normalizeCharter(charter),
    compiledFrom: charter.compiledFrom === "seed" ? "seed" : "user",
    confirmedAt: at
  };
}

export function normalizeCharter(value: unknown, domainFallback = "general research"): GrowthCharter {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("invalid growth charter");
  }
  const record = value as Record<string, unknown>;
  const valueOutcomes = Array.isArray(record.valueOutcomes)
    ? cleanStrings(record.valueOutcomes.map(String))
    : [];
  const curriculum = Array.isArray(record.curriculum)
    ? normalizeCurriculum(
        record.curriculum
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
          .map((item) => ({
            id: typeof item.id === "string" ? item.id : undefined,
            topic: String(item.topic ?? ""),
            priority: typeof item.priority === "number" ? item.priority : undefined,
            doneWhen: typeof item.doneWhen === "string" ? item.doneWhen : undefined,
            status: isCurriculumStatus(item.status) ? item.status : undefined
          }))
          .filter((item) => item.topic.trim().length > 0)
      )
    : [];
  const evalSuite = resolveEvalSuite({
    evalSuite: Array.isArray(record.evalSuite) ? (record.evalSuite as EvalQuestion[]) : undefined,
    learningGoals: valueOutcomes,
    domain: domainFallback
  });
  const strategyHints =
    record.strategyHints && typeof record.strategyHints === "object"
      ? normalizeStrategyHints(record.strategyHints as CharterStrategyHints, domainFallback)
      : normalizeStrategyHints(undefined, domainFallback);

  if (valueOutcomes.length === 0 || curriculum.length === 0) {
    return compileGrowthCharter({
      domain: domainFallback,
      valueOutcomes: valueOutcomes.length > 0 ? valueOutcomes : undefined,
      curriculum: curriculum.length > 0 ? curriculum : undefined,
      evalSuite,
      strategyHints,
      compiledFrom: isCompiledFrom(record.compiledFrom) ? record.compiledFrom : "user",
      confirmedAt: typeof record.confirmedAt === "string" ? record.confirmedAt : undefined
    });
  }

  return {
    version: 1,
    valueOutcomes: valueOutcomes.slice(0, 6),
    curriculum: curriculum.slice(0, 8),
    evalSuite,
    strategyHints,
    compiledFrom: isCompiledFrom(record.compiledFrom) ? record.compiledFrom : "user",
    confirmedAt: typeof record.confirmedAt === "string" ? record.confirmedAt : undefined
  };
}

export function charterFromLegacyAgent(input: {
  agentId: string;
  domain: string;
  persona?: string;
  learningGoals?: string[];
  evalSuite?: EvalQuestion[];
}): GrowthCharter {
  return compileGrowthCharter({
    agentId: input.agentId,
    domain: input.domain,
    persona: input.persona,
    learningGoals: input.learningGoals,
    evalSuite: input.evalSuite,
    compiledFrom: "legacy"
  });
}

export function learningGoalsFromCharter(charter: GrowthCharter): string[] {
  const fromCurriculum = charter.curriculum.map((item) => item.topic).filter(Boolean);
  if (fromCurriculum.length > 0) {
    return fromCurriculum.slice(0, 6);
  }
  return charter.valueOutcomes.slice(0, 6);
}

export function summarizeCharterProgress(charter: GrowthCharter): {
  total: number;
  done: number;
  pending: number;
  inProgress: number;
} {
  const total = charter.curriculum.length;
  const done = charter.curriculum.filter((item) => item.status === "done").length;
  const inProgress = charter.curriculum.filter((item) => item.status === "in_progress").length;
  return {
    total,
    done,
    inProgress,
    pending: Math.max(0, total - done - inProgress)
  };
}

/**
 * Advance curriculum items after a growth run.
 * Items with successful fact ingest → done; attempted but empty → in_progress.
 */
export function advanceCurriculumAfterRun(
  charter: GrowthCharter,
  rounds: Array<{ curriculumItemId?: string; status: string; newFactCount: number }>
): GrowthCharter {
  const next = normalizeCharter(charter);
  const byId = new Map(next.curriculum.map((item) => [item.id, { ...item }]));

  for (const round of rounds) {
    const id = round.curriculumItemId?.trim();
    if (!id) {
      continue;
    }
    const item = byId.get(id);
    if (!item || item.status === "done") {
      continue;
    }
    if (round.status === "completed" && round.newFactCount > 0) {
      item.status = "done";
    } else if (round.status === "completed" || round.status === "failed") {
      item.status = "in_progress";
    }
    byId.set(id, item);
  }

  return {
    ...next,
    curriculum: next.curriculum.map((item) => byId.get(item.id) ?? item)
  };
}

function defaultValueOutcomes(domain: string, goals: string[]): string[] {
  if (goals.length > 0) {
    return goals.slice(0, 3).map((goal) => `能够基于可溯源证据完成：${goal}`);
  }
  return [
    `在 ${domain} 领域产出可审阅、带来源的专业结论`,
    `持续关闭该领域的关键知识缺口`,
    `用专属验收题证明任务级成长`
  ];
}

function defaultCurriculum(domain: string, goals: string[]): CurriculumItem[] {
  const topics =
    goals.length > 0
      ? goals.slice(0, 5)
      : [
          `建立 ${domain} 核心概念与实体地图`,
          `采集并核验 ${domain} 的高可信来源`,
          `沉淀可复用的关系与冲突记录`,
          `形成可交付简报/分析模板`
        ];

  return topics.map((topic, index) => ({
    id: `curr-${index + 1}`,
    topic,
    priority: index + 1,
    doneWhen: `记忆中出现与「${topic}」相关的可引用事实，且至少 1 条专属验收题不再为 gap`,
    status: "pending" as const
  }));
}

function normalizeCurriculum(
  items: Array<Partial<CurriculumItem> & { topic: string }>
): CurriculumItem[] {
  return items
    .map((item, index) => {
      const topic = item.topic.trim();
      if (!topic) {
        return null;
      }
      const priority =
        typeof item.priority === "number" && Number.isFinite(item.priority)
          ? Math.max(1, Math.floor(item.priority))
          : index + 1;
      return {
        id: (item.id?.trim() || `curr-${index + 1}`).slice(0, 64),
        topic,
        priority,
        doneWhen:
          item.doneWhen?.trim() ||
          `完成与「${topic}」相关的探索入库，并能用验收题部分作答`,
        status: isCurriculumStatus(item.status) ? item.status : "pending"
      } satisfies CurriculumItem;
    })
    .filter((item): item is CurriculumItem => item !== null)
    .slice(0, 8);
}

function normalizeStrategyHints(
  hints: CharterStrategyHints | undefined,
  domain: string,
  persona?: string
): CharterStrategyHints {
  return {
    outputStyle: hints?.outputStyle?.trim() || "citation-first, conservative confidence",
    sourcePreferences:
      cleanStrings(hints?.sourcePreferences).length > 0
        ? cleanStrings(hints?.sourcePreferences)
        : ["primary/official sources", "reputable research", `domain:${domain}`],
    notes: cleanStrings([
      ...(hints?.notes ?? []),
      persona?.trim() ? `persona: ${persona.trim().slice(0, 160)}` : ""
    ]).slice(0, 6)
  };
}

function cleanStrings(values: string[] | undefined): string[] {
  return (values ?? []).map((value) => value.trim()).filter(Boolean);
}

function isCurriculumStatus(value: unknown): value is CurriculumItemStatus {
  return value === "pending" || value === "in_progress" || value === "done";
}

function isCompiledFrom(value: unknown): value is GrowthCharter["compiledFrom"] {
  return value === "seed" || value === "draft" || value === "user" || value === "legacy";
}

/** Re-export helper used by registry when only goals exist. */
export { buildEvalSuiteFromGoals };
