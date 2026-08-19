import type { AgentRecord, EvolutionCertificate } from "./agentRecord.js";
import type { AgentDetail, AgentSummary, GrowthMetrics } from "./types.js";

export interface AgentCatalogCard {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  personaSummary: string;
  scenarios: string[];
  capabilities: Array<"ask" | "report" | "collaborate" | "auto_review">;
  boundaries: string[];
  forbiddenSummary: string[];
  status: AgentSummary["status"];
  metrics: GrowthMetrics;
  growthBadge: string;
  /** Evolution certificate badge; null until real training is certified. */
  evolution?: EvolutionCertificate | null;
  latestOutputTitle?: string;
  updatedAt: string;
}

export function buildAgentCatalogCard(input: {
  record: AgentRecord;
  summary: AgentSummary;
  detail?: Pick<AgentDetail, "recentOutputs" | "learningFocus">;
}): AgentCatalogCard {
  const scenarios =
    input.record.learningGoals.length > 0
      ? input.record.learningGoals.slice(0, 2)
      : input.detail?.learningFocus?.slice(0, 2) ?? [`专注于 ${input.record.domain}`];

  const deltaHint = formatGrowthBadge(input.summary.metrics, input.detail?.recentOutputs?.[0]?.title);

  return {
    id: input.record.id,
    name: input.record.name,
    shortName: input.record.shortName,
    domain: input.record.domain,
    personaSummary: truncate(input.record.persona, 140),
    scenarios,
    capabilities: ["ask", "report", "collaborate", "auto_review"],
    boundaries: input.record.boundaries.slice(0, 3),
    forbiddenSummary: input.record.forbiddenActions.slice(0, 3).map((item) =>
      item.replace(/^不得/, "不")
    ),
    status: input.summary.status,
    metrics: input.summary.metrics,
    growthBadge: deltaHint,
    evolution: input.record.evolution ?? input.summary.evolution ?? null,
    latestOutputTitle: input.detail?.recentOutputs?.[0]?.title,
    updatedAt: input.summary.updatedAt
  };
}

function formatGrowthBadge(metrics: GrowthMetrics, latestTitle?: string): string {
  const parts = [
    `记忆 ${metrics.memoryChunks}`,
    `实体 ${metrics.graphEntities}`,
    metrics.conflictRelations > 0 ? `冲突 ${metrics.conflictRelations}` : undefined
  ].filter(Boolean);
  if (latestTitle) {
    parts.push(`近作：${truncate(latestTitle, 36)}`);
  }
  return parts.join(" · ");
}

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) {
    return trimmed;
  }
  return `${trimmed.slice(0, max - 1)}…`;
}
