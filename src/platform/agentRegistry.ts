import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { AgentRecord, CreateAgentInput } from "./agentRecord.js";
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
    return [...this.agents.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  get(agentId: string): AgentRecord | undefined {
    return this.agents.get(agentId);
  }

  async create(input: CreateAgentInput): Promise<AgentRecord> {
    const id = normalizeAgentId(input.id || input.shortName || input.name);
    if (!id) {
      throw new Error("agent id is required");
    }
    if (this.agents.has(id)) {
      throw new Error(`agent already exists: ${id}`);
    }

    const now = new Date().toISOString();
    const record: AgentRecord = {
      id,
      name: input.name.trim(),
      shortName: input.shortName.trim(),
      domain: input.domain.trim(),
      persona: input.persona.trim(),
      boundaries: nonEmpty(input.boundaries, ["保持领域边界", "关键结论必须可追溯到来源"]),
      forbiddenActions: nonEmpty(input.forbiddenActions, ["不得输出确定性投资建议", "不得保存 API Key"]),
      reportingPrinciples: nonEmpty(input.reportingPrinciples, ["来源透明", "结论带置信度"]),
      learningGoals: nonEmpty(input.learningGoals, [`持续学习：${input.domain.trim()}`]),
      growthKind: input.growthKind ?? "news_research",
      llm: input.llm ?? { provider: "env_default" },
      memoryFile: `data/agents/${id}/memory.json`,
      graphFile: `data/agents/${id}/graph.json`,
      growthRunsFile: `data/agents/${id}/growth-runs.json`,
      createdAt: now,
      updatedAt: now
    };

    if (!record.name || !record.shortName || !record.domain || !record.persona) {
      throw new Error("name, shortName, domain and persona are required");
    }

    this.agents.set(record.id, record);
    await this.persist();
    return record;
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
