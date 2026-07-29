import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface SmokeScenarioSummary {
  topic: string;
  sourceCount: number;
  factCount: number;
  verificationCount: number;
  confidence: string;
  conflictCount: number;
  memoryHits: number;
  averagePageQuality: string;
  lowQualitySources: number;
  topSourceTier: string;
  topSourceTitle: string;
}

export interface SmokeRunRecord {
  id: string;
  generatedAt: string;
  filter?: string;
  summaries: SmokeScenarioSummary[];
}

export async function readSmokeHistory(filePath: string): Promise<SmokeRunRecord[]> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    return Array.isArray(parsed) ? parsed.filter(isSmokeRunRecord) : [];
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

export async function appendSmokeRun(filePath: string, record: SmokeRunRecord, maxRuns = 20): Promise<SmokeRunRecord[]> {
  const history = await readSmokeHistory(filePath);
  const nextHistory = [...history, record].slice(-maxRuns);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(nextHistory, null, 2)}\n`, "utf8");
  return nextHistory;
}

function isSmokeRunRecord(value: unknown): value is SmokeRunRecord {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.generatedAt === "string" &&
    Array.isArray(record.summaries) &&
    record.summaries.every(isSmokeScenarioSummary)
  );
}

function isSmokeScenarioSummary(value: unknown): value is SmokeScenarioSummary {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return (
    typeof record.topic === "string" &&
    typeof record.sourceCount === "number" &&
    typeof record.factCount === "number" &&
    typeof record.verificationCount === "number" &&
    typeof record.confidence === "string"
  );
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
