import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { AgentRecord, CreateAgentInput, EvolutionCertificate } from "./agentRecord.js";
import { normalizeEvolution } from "./evolution.js";
import {
  charterFromLegacyAgent,
  compileGrowthCharter,
  confirmGrowthCharter,
  learningGoalsFromCharter,
  normalizeCharter
} from "./growthCharter.js";
import { resolveEvalSuite } from "./growthProof.js";
import { buildDefaultAgentSeeds } from "./seedAgents.js";

export class FileAgentRegistry {
  private agents = new Map<string, AgentRecord>();

  private constructor(
    private readonly filePath: string,
    initial: AgentRecord[]
  ) {
    for (const agent of initial) {
      this.agents.set(agent.id, agent);
    }
  }

  static async open(filePath: string): Promise<FileAgentRegistry> {
    const loaded = await readRegistryFile(filePath);
    if (loaded.length === 0) {
      const seeds = buildDefaultAgentSeeds();
      const registry = new FileAgentRegistry(filePath, seeds);
      await registry.persist();
      return registry;
    }
    return new FileAgentRegistry(filePath, loaded);
  }

  list(): AgentRecord[] {
    return [...this.agents.values()]
      .map((agent) => hydrateAgentRecord(agent))
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  get(agentId: string): AgentRecord | undefined {
    const record = this.agents.get(agentId);
    return record ? hydrateAgentRecord(record) : undefined;
  }

  async create(input: CreateAgentInput): Promise<AgentRecord> {
    const id = normalizeAgentId(input.id || input.shortName || input.name);
    if (!id) {
      throw new Error("agent id is required");
    }
    if (this.agents.has(id)) {
      throw new Error(`agent already exists: ${id}`);
    }

    const domain = input.domain.trim();
    const persona = input.persona.trim();
    const learningGoals = nonEmpty(input.learningGoals, [`持续学习：${domain}`]);

    if (input.charter && input.charterConfirmed !== true) {
      throw new Error("charter must be confirmed before create (set charterConfirmed=true)");
    }

    const now = new Date().toISOString();
    const drafted = input.charter
      ? normalizeCharter(input.charter, domain)
      : compileGrowthCharter({
          agentId: id,
          domain,
          persona,
          learningGoals,
          evalSuite: input.evalSuite,
          compiledFrom: "draft"
        });

    // Scripts/API without UI may omit charter; compiling from fields counts as implicit confirm.
    const charter =
      input.charterConfirmed === true || !input.charter
        ? confirmGrowthCharter(drafted, now)
        : drafted;

    const evalSuite = resolveEvalSuite({
      agentId: id,
      evalSuite: input.evalSuite ?? charter.evalSuite,
      learningGoals,
      domain
    });
    const syncedCharter = { ...charter, evalSuite };
    const syncedGoals =
      learningGoals.length > 0 ? learningGoals : learningGoalsFromCharter(syncedCharter);

    const record: AgentRecord = {
      id,
      name: input.name.trim(),
      shortName: input.shortName.trim(),
      domain,
      persona,
      boundaries: nonEmpty(input.boundaries, ["保持领域边界", "关键结论必须可追溯到来源"]),
      forbiddenActions: nonEmpty(input.forbiddenActions, ["不得输出确定性投资建议", "不得保存 API Key"]),
      reportingPrinciples: nonEmpty(input.reportingPrinciples, ["来源透明", "结论带置信度"]),
      learningGoals: syncedGoals,
      evalSuite,
      charter: syncedCharter,
      growthKind: input.growthKind ?? "news_research",
      llm: input.llm ?? { provider: "env_default" },
      evolution: normalizeEvolution(input.evolution) ?? null,
      memoryFile: `data/agents/${id}/memory.json`,
      graphFile: `data/agents/${id}/graph.json`,
      growthRunsFile: `data/agents/${id}/growth-runs.json`,
      createdAt: now,
      updatedAt: now
    };

    if (!record.name || !record.shortName || !record.domain || !record.persona) {
      throw new Error("name, shortName, domain and persona are required");
    }
    if (!record.charter.confirmedAt) {
      throw new Error("growth charter is not confirmed");
    }

    this.agents.set(record.id, record);
    await this.persist();
    return record;
  }

  async updateLlm(agentId: string, llm: AgentRecord["llm"]): Promise<AgentRecord> {
    const existing = this.agents.get(agentId);
    if (!existing) {
      throw new Error(`agent not found: ${agentId}`);
    }
    const provider = llm.provider;
    if (provider !== "env_default" && provider !== "ollama" && provider !== "openai_compatible") {
      throw new Error("llm.provider must be env_default | ollama | openai_compatible");
    }
    const next: AgentRecord = {
      ...hydrateAgentRecord(existing),
      llm: {
        provider,
        model: llm.model?.trim() || undefined,
        baseUrl: llm.baseUrl?.trim() || undefined,
        apiKeyEnv: llm.apiKeyEnv?.trim() || undefined
      },
      updatedAt: new Date().toISOString()
    };
    this.agents.set(agentId, next);
    await this.persist();
    return next;
  }

  async updateEvolution(
    agentId: string,
    evolution: EvolutionCertificate | null
  ): Promise<AgentRecord> {
    const existing = this.agents.get(agentId);
    if (!existing) {
      throw new Error(`agent not found: ${agentId}`);
    }
    const next: AgentRecord = {
      ...hydrateAgentRecord(existing),
      evolution: normalizeEvolution(evolution),
      updatedAt: new Date().toISOString()
    };
    this.agents.set(agentId, next);
    await this.persist();
    return next;
  }

  async updateCharter(agentId: string, charter: AgentRecord["charter"]): Promise<AgentRecord> {
    const existing = this.agents.get(agentId);
    if (!existing) {
      throw new Error(`agent not found: ${agentId}`);
    }
    const hydrated = hydrateAgentRecord(existing);
    const nextCharter = normalizeCharter(charter, hydrated.domain);
    const next: AgentRecord = {
      ...hydrated,
      charter: nextCharter,
      evalSuite: nextCharter.evalSuite,
      learningGoals:
        hydrated.learningGoals.length > 0
          ? hydrated.learningGoals
          : learningGoalsFromCharter(nextCharter),
      updatedAt: new Date().toISOString()
    };
    this.agents.set(agentId, next);
    await this.persist();
    return next;
  }

  async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(this.list(), null, 2)}\n`, "utf8");
  }
}

function normalizeAgentId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function nonEmpty(values: string[] | undefined, fallback: string[]): string[] {
  const cleaned = (values ?? []).map((value) => value.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : fallback;
}

async function readRegistryFile(filePath: string): Promise<AgentRecord[]> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    return Array.isArray(parsed) ? parsed.filter(isAgentRecord) : [];
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

function hydrateAgentRecord(record: AgentRecord): AgentRecord {
  const evalSuite = resolveEvalSuite({
    agentId: record.id,
    evalSuite: record.evalSuite ?? record.charter?.evalSuite,
    learningGoals: record.learningGoals,
    domain: record.domain
  });
  const charter = record.charter
    ? normalizeCharter(
        {
          ...record.charter,
          evalSuite: record.charter.evalSuite?.length ? record.charter.evalSuite : evalSuite
        },
        record.domain
      )
    : charterFromLegacyAgent({
        agentId: record.id,
        domain: record.domain,
        persona: record.persona,
        learningGoals: record.learningGoals,
        evalSuite
      });

  return {
    ...record,
    evalSuite: charter.evalSuite.length > 0 ? charter.evalSuite : evalSuite,
    charter: {
      ...charter,
      evalSuite: charter.evalSuite.length > 0 ? charter.evalSuite : evalSuite
    },
    learningGoals:
      record.learningGoals?.length > 0 ? record.learningGoals : learningGoalsFromCharter(charter),
    evolution: normalizeEvolution(record.evolution)
  };
}

function isAgentRecord(value: unknown): value is AgentRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.name === "string" &&
    typeof record.shortName === "string" &&
    typeof record.domain === "string" &&
    typeof record.persona === "string" &&
    typeof record.memoryFile === "string" &&
    typeof record.graphFile === "string" &&
    typeof record.growthRunsFile === "string"
  );
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
