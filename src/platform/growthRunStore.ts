import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { GrowthRunRecord } from "./growthLoopTypes.js";

export async function readGrowthRuns(filePath: string): Promise<GrowthRunRecord[]> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    return Array.isArray(parsed) ? parsed.filter(isGrowthRunRecord) : [];
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function appendGrowthRun(
  filePath: string,
  record: GrowthRunRecord,
  maxRuns = 30
): Promise<GrowthRunRecord[]> {
  const history = await readGrowthRuns(filePath);
  const withoutSameId = history.filter((item) => item.id !== record.id);
  const next = [...withoutSameId, record].slice(-maxRuns);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export async function upsertGrowthRun(
  filePath: string,
  record: GrowthRunRecord,
  maxRuns = 30
): Promise<GrowthRunRecord[]> {
  return appendGrowthRun(filePath, record, maxRuns);
}

function isGrowthRunRecord(value: unknown): value is GrowthRunRecord {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.agentId === "string" &&
    typeof record.topic === "string" &&
    typeof record.status === "string" &&
    typeof record.startedAt === "string" &&
    Array.isArray(record.rounds)
  );
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
