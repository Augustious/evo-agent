import type { NewsTask, NewsTaskInput } from "./types.js";

const DEFAULT_LANGUAGE = "zh-CN";

export function createNewsTaskPlan(input: NewsTaskInput): NewsTask[] {
  const region = input.region ?? "global";
  const timeRange = input.timeRange ?? "latest";
  const reportType = input.reportType ?? "news";
  const audience = input.audience ?? "general financial readers";
  const language = input.language ?? DEFAULT_LANGUAGE;
  const base = `${input.topic} ${region} ${timeRange}`;

  return [
    {
      id: "dw1-task-event-facts",
      title: "事件核心事实核验",
      objective: `确认 ${input.topic} 的时间线、主体、政策或事件事实。`,
      queries: [
        `${base} official statement`,
        `${base} central bank regulator ministry`,
        `${base} timeline facts`
      ],
      expectedOutput: "事件五要素、官方表述、关键数字和可追溯引用。",
      completionCriteria: [
        "至少发现一个高可信来源或记录缺失原因",
        "关键事实绑定来源 URL",
        "数字、日期和机构名称完成一致性检查"
      ],
      status: "pending"
    },
    {
      id: "dw1-task-market-reaction",
      title: "金融市场反应分析",
      objective: `评估 ${input.topic} 对股票、债券、外汇、大宗商品或相关行业的影响。`,
      queries: [
        `${base} market reaction equities bonds FX commodities`,
        `${base} financial market impact`,
        `${base} analysts market response`
      ],
      expectedOutput: "主要资产类别反应、影响方向、证据来源和不确定性。",
      completionCriteria: [
        "至少覆盖两个相关资产类别或说明不适用原因",
        "市场变化不得脱离时间范围",
        "影响判断必须标注置信度"
      ],
      status: "pending"
    },
    {
      id: "dw1-task-regional-context",
      title: "地域政经背景分析",
      objective: `结合 ${region} 的政治制度、监管风格、央行独立性和资本市场结构解释事件背景。`,
      queries: [
        `${region} political system central bank independence capital controls`,
        `${region} fiscal monetary policy framework`,
        `${base} geopolitical economic context`
      ],
      expectedOutput: "地域背景变量、政策传导机制和限制条件。",
      completionCriteria: [
        "政体与制度背景仅作为分析变量",
        "背景判断必须与当前事件建立明确因果或相关关系",
        "无法核实时标注待核实"
      ],
      status: "pending"
    },
    {
      id: "dw1-task-report-draft",
      title: "可溯源新闻报道生成",
      objective: `面向 ${audience} 生成 ${reportType} 类型报道，输出语言为 ${language}。`,
      queries: [
        `${base} summary analysis`,
        `${base} background impact risk`,
        `${base} latest update`
      ],
      expectedOutput: "标题、导语、事实主体、背景、影响分析、风险提示和引用来源。",
      completionCriteria: [
        "报道至少包含 3 条引用",
        "事实、推断、观点和不确定性明确区分",
        "不得输出确定性投资建议"
      ],
      status: "pending"
    }
  ];
}
