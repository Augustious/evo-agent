import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { AutonomyState, CollaborationJob, ReviewQueueItem } from "./phase4Types.js";

export async function readJsonArrayFile<T>(
  filePath: string,
  guard: (value: unknown) => value is T
): Promise<T[]> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    return Array.isArray(parsed) ? parsed.filter(guard) : [];
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function writeJsonArrayFile<T>(filePath: string, values: T[]): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(values, null, 2)}\n`, "utf8");
}

export async function upsertById<T extends { id: string }>(
  filePath: string,
  item: T,
  guard: (value: unknown) => value is T,
  maxItems = 50
): Promise<T[]> {
  const current = await readJsonArrayFile(filePath, guard);
  const next = [...current.filter((value) => value.id !== item.id), item].slice(-maxItems);
  await writeJsonArrayFile(filePath, next);
  return next;
}

export async function readAutonomyState(filePath: string): Promise<AutonomyState> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      return {
        enabled: Boolean(record.enabled),
        intervalMinutes: typeof record.intervalMinutes === "number" ? record.intervalMinutes : 60,
        maxAgentsPerTick: typeof record.maxAgentsPerTick === "number" ? record.maxAgentsPerTick : 1,
        autoReviewMode: parseAutoReviewMode(record.autoReviewMode),
        lastTickAt: typeof record.lastTickAt === "string" ? record.lastTickAt : undefined,
        lastJobIds: Array.isArray(record.lastJobIds) ? record.lastJobIds.map(String) : [],
        updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString()
      };
    }
  } catch (error) {
    if (!(isNodeError(error) && error.code === "ENOENT")) {
      throw error;
    }
  }
  return {
    enabled: false,
    intervalMinutes: 60,
    maxAgentsPerTick: 1,
    autoReviewMode: "hybrid",
    lastJobIds: [],
    updatedAt: new Date().toISOString()
  };
}

function parseAutoReviewMode(value: unknown): AutonomyState["autoReviewMode"] {
  if (value === "human_only" || value === "autonomy_preferred" || value === "hybrid") {
    return value;
  }
  return "hybrid";
}

export async function writeAutonomyState(filePath: string, state: AutonomyState): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export function isCollaborationJob(value: unknown): value is CollaborationJob {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.goal === "string" && typeof record.status === "string";
}

export function isReviewQueueItem(value: unknown): value is ReviewQueueItem {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.agentId === "string" && typeof record.factId === "string";
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
