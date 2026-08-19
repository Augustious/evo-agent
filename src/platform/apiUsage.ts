import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";

/**
 * API usage metering ("计费地基"): every authenticated /v1 call appends one
 * JSONL event. Aggregation is computed on read — the log is the source of truth.
 */
export interface ApiUsageEvent {
  ts: string;
  tokenId: string;
  agentId: string;
  /** e.g. "ask", "card". */
  endpoint: string;
  /** Wall time of the handler in ms. */
  ms: number;
  questionChars?: number;
  research?: boolean;
  knowledgeStatus?: string;
  /** HTTP status returned to the caller. */
  status: number;
}

export interface ApiUsageSummary {
  agentId: string;
  totalCalls: number;
  /** Calls grouped by endpoint. */
  byEndpoint: Record<string, number>;
  /** Calls grouped by token id (buyer). */
  byToken: Record<string, number>;
  lastCalledAt?: string;
  generatedAt: string;
}

export async function appendApiUsage(filePath: string, event: ApiUsageEvent): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await appendFile(filePath, `${JSON.stringify(event)}\n`, "utf8");
}

export async function readApiUsage(filePath: string, agentId?: string): Promise<ApiUsageEvent[]> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch {
    return [];
  }
  const events: ApiUsageEvent[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const event = JSON.parse(trimmed) as ApiUsageEvent;
      if (typeof event.ts !== "string" || typeof event.agentId !== "string") continue;
      if (agentId && event.agentId !== agentId) continue;
      events.push(event);
    } catch {
      // Skip malformed lines; a log must never break the reader.
    }
  }
  return events;
}

export function summarizeApiUsage(agentId: string, events: ApiUsageEvent[]): ApiUsageSummary {
  const byEndpoint: Record<string, number> = {};
  const byToken: Record<string, number> = {};
  let lastCalledAt: string | undefined;
  for (const event of events) {
    byEndpoint[event.endpoint] = (byEndpoint[event.endpoint] ?? 0) + 1;
    byToken[event.tokenId] = (byToken[event.tokenId] ?? 0) + 1;
    if (!lastCalledAt || event.ts > lastCalledAt) {
      lastCalledAt = event.ts;
    }
  }
  return {
    agentId,
    totalCalls: events.length,
    byEndpoint,
    byToken,
    lastCalledAt,
    generatedAt: new Date().toISOString()
  };
}
