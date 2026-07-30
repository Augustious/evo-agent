import { assertCapabilityAllowed } from "./capabilities.js";
import type { AgentRecord } from "./agentRecord.js";
import type { AutonomyState } from "./phase4Types.js";

export interface AutonomyTickResult {
  state: AutonomyState;
  triggeredAgentIds: string[];
  skippedReason?: string;
}

/**
 * Decide which agents should run one autonomous learning tick.
 * Hard constraints: disabled short-circuit, maxAgentsPerTick, interval gate.
 */
export function planAutonomyTick(input: {
  state: AutonomyState;
  agents: AgentRecord[];
  now?: Date;
}): AutonomyTickResult {
  assertCapabilityAllowed("learn");
  const now = input.now ?? new Date();
  const updatedAt = now.toISOString();

  if (!input.state.enabled) {
    return {
      state: { ...input.state, updatedAt },
      triggeredAgentIds: [],
      skippedReason: "autonomy disabled"
    };
  }

  if (input.state.lastTickAt) {
    const elapsedMs = now.getTime() - new Date(input.state.lastTickAt).getTime();
    const minIntervalMs = Math.max(1, input.state.intervalMinutes) * 60_000;
    if (elapsedMs < minIntervalMs) {
      return {
        state: { ...input.state, updatedAt },
        triggeredAgentIds: [],
        skippedReason: `interval not reached (${input.state.intervalMinutes}m)`
      };
    }
  }

  const limit = Math.max(1, Math.min(3, input.state.maxAgentsPerTick));
  const triggeredAgentIds = input.agents.slice(0, limit).map((agent) => agent.id);
  return {
    state: {
      ...input.state,
      lastTickAt: updatedAt,
      lastJobIds: triggeredAgentIds,
      updatedAt
    },
    triggeredAgentIds
  };
}

export function defaultLearningTopic(agent: AgentRecord): string {
  return agent.learningGoals[0] || `Continue learning in ${agent.domain}`;
}
