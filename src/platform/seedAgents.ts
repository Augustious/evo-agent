import { dreamwestOneProfile } from "../dw1/profile.js";
import type { AgentRecord } from "./agentRecord.js";
import { compileGrowthCharter, confirmGrowthCharter } from "./growthCharter.js";
import { DEFAULT_EVAL_QUESTIONS, MACRO_EVAL_QUESTIONS } from "./growthProof.js";

export function buildDefaultAgentSeeds(now = new Date().toISOString()): AgentRecord[] {
  const dw1Goals = [
    "跟踪主要央行与宏观政策动态",
    "核验经济金融新闻事实并沉淀图谱",
    "输出可溯源、带置信度的新闻报道"
  ];
  const dw1Charter = confirmGrowthCharter(
    compileGrowthCharter({
      agentId: dreamwestOneProfile.id,
      domain: dreamwestOneProfile.domain,
      persona: dreamwestOneProfile.persona,
      learningGoals: dw1Goals,
      valueOutcomes: [
        "能够就宏观金融事件产出带来源与置信度的新闻分析",
        "关键事实可追溯，冲突不被静默覆盖",
        "专属验收题上相对基线可证明任务级改善"
      ],
      curriculum: [
        {
          id: "dw1-c1",
          topic: "跟踪主要央行与宏观政策动态",
          priority: 1,
          doneWhen: "记忆中有至少 3 条可引用的央行/政策事实",
          status: "pending"
        },
        {
          id: "dw1-c2",
          topic: "核验经济金融新闻事实并沉淀图谱",
          priority: 2,
          doneWhen: "图谱实体/关系增长且冲突边被保留",
          status: "pending"
        },
        {
          id: "dw1-c3",
          topic: "输出可溯源、带置信度的新闻报道",
          priority: 3,
          doneWhen: "至少 1 份带引用报道进入成长输出",
          status: "pending"
        }
      ],
      evalSuite: DEFAULT_EVAL_QUESTIONS.map((item) => ({ ...item })),
      strategyHints: {
        outputStyle: "news impact analysis, citation-first",
        sourcePreferences: ["official/regulator", "major financial media", "research desks"],
        notes: ["禁止投资建议", "区分事实与推断"]
      },
      compiledFrom: "seed"
    }),
    now
  );

  const dw1: AgentRecord = {
    id: dreamwestOneProfile.id,
    name: dreamwestOneProfile.name,
    shortName: dreamwestOneProfile.shortName,
    domain: dreamwestOneProfile.domain,
    persona: dreamwestOneProfile.persona,
    boundaries: [...dreamwestOneProfile.boundaries],
    forbiddenActions: [...dreamwestOneProfile.forbiddenActions],
    reportingPrinciples: [...dreamwestOneProfile.reportingPrinciples],
    learningGoals: dw1Goals,
    evalSuite: dw1Charter.evalSuite,
    charter: dw1Charter,
    growthKind: "news_research",
    llm: {
      provider: "env_default",
      model: "batiai/gemma4-26b:iq4"
    },
    memoryFile: "data/dw1-qa-server-memory.json",
    graphFile: "data/dw1-qa-server-graph.json",
    growthRunsFile: "data/dw1-growth-runs.json",
    createdAt: now,
    updatedAt: now
  };

  const macroGoals = [
    "跟踪主要经济体财政与货币政策",
    "沉淀政策工具、机构与影响关系",
    "产出可审阅的宏观简报"
  ];
  const macroCharter = confirmGrowthCharter(
    compileGrowthCharter({
      agentId: "macro-1",
      domain: "macroeconomic policy briefing",
      persona:
        "A macro policy briefing specialist that tracks fiscal/monetary policy, institutional context, and cross-border spillovers with conservative, citation-first writing.",
      learningGoals: macroGoals,
      valueOutcomes: [
        "能够产出保守、可引用的宏观政策简报",
        "厘清财政/货币工具与制度背景的关系",
        "在 MACRO 专属验收题上证明知识闭环"
      ],
      curriculum: [
        {
          id: "macro-c1",
          topic: "跟踪主要经济体财政与货币政策",
          priority: 1,
          doneWhen: "覆盖至少两个经济体的政策工具事实",
          status: "pending"
        },
        {
          id: "macro-c2",
          topic: "沉淀政策工具、机构与影响关系",
          priority: 2,
          doneWhen: "图谱中出现机构-工具-传导类关系",
          status: "pending"
        },
        {
          id: "macro-c3",
          topic: "产出可审阅的宏观简报",
          priority: 3,
          doneWhen: "至少 1 份简报输出可在成长台审阅",
          status: "pending"
        }
      ],
      evalSuite: MACRO_EVAL_QUESTIONS.map((item) => ({ ...item })),
      strategyHints: {
        outputStyle: "macro briefing, institutional context first",
        sourcePreferences: ["central banks", "finance ministries", "IMF/OECD/BIS"],
        notes: ["不做交易建议", "跨境溢出需证据"]
      },
      compiledFrom: "seed"
    }),
    now
  );

  const macro: AgentRecord = {
    id: "macro-1",
    name: "Macro Briefing Officer",
    shortName: "MACRO-1",
    domain: "macroeconomic policy briefing",
    persona:
      "A macro policy briefing specialist that tracks fiscal/monetary policy, institutional context, and cross-border spillovers with conservative, citation-first writing.",
    boundaries: [
      "聚焦宏观政策、财政货币框架、跨境溢出与制度背景",
      "必须区分事实、推断与待核实信息",
      "关键判断必须绑定来源"
    ],
    forbiddenActions: [
      "不得输出确定性买入、卖出或持有建议",
      "不得自动对外发稿",
      "不得保存 API Key 或私密凭据"
    ],
    reportingPrinciples: ["来源透明", "证据充分", "结论带置信度", "逻辑可审计"],
    learningGoals: macroGoals,
    evalSuite: macroCharter.evalSuite,
    charter: macroCharter,
    growthKind: "news_research",
    llm: {
      provider: "env_default",
      model: "batiai/gemma4-26b:iq4"
    },
    memoryFile: "data/agents/macro-1/memory.json",
    graphFile: "data/agents/macro-1/graph.json",
    growthRunsFile: "data/agents/macro-1/growth-runs.json",
    createdAt: now,
    updatedAt: now
  };

  return [dw1, macro];
}
