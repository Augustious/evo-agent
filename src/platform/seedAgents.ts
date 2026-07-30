import { dreamwestOneProfile } from "../dw1/profile.js";
import type { AgentRecord } from "./agentRecord.js";

export function buildDefaultAgentSeeds(now = new Date().toISOString()): AgentRecord[] {
  const dw1: AgentRecord = {
    id: dreamwestOneProfile.id,
    name: dreamwestOneProfile.name,
    shortName: dreamwestOneProfile.shortName,
    domain: dreamwestOneProfile.domain,
    persona: dreamwestOneProfile.persona,
    boundaries: [...dreamwestOneProfile.boundaries],
    forbiddenActions: [...dreamwestOneProfile.forbiddenActions],
    reportingPrinciples: [...dreamwestOneProfile.reportingPrinciples],
    learningGoals: [
      "跟踪主要央行与宏观政策动态",
      "核验经济金融新闻事实并沉淀图谱",
      "输出可溯源、带置信度的新闻报道"
    ],
    growthKind: "news_research",
    llm: {
      provider: "env_default",
      model: "batiai/gemma4-26b:iq4"
    },
    // Keep Phase 1/2 paths for DW-1 continuity.
    memoryFile: "data/dw1-qa-server-memory.json",
    graphFile: "data/dw1-qa-server-graph.json",
    growthRunsFile: "data/dw1-growth-runs.json",
    createdAt: now,
    updatedAt: now
  };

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
    learningGoals: [
      "跟踪主要经济体财政与货币政策",
      "沉淀政策工具、机构与影响关系",
      "产出可审阅的宏观简报"
    ],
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
