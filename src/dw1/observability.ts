import type {
  ExtractedFact,
  NewsTask,
  NewsTaskStatus,
  ObservationSnapshot,
  SourceDocument,
  SourceTier,
  VerificationResult
} from "./types.js";

const TASK_STATUSES: NewsTaskStatus[] = ["pending", "in_progress", "blocked", "completed", "failed"];

export function buildObservationSnapshot(input: {
  tasks: NewsTask[];
  sources: SourceDocument[];
  facts: ExtractedFact[];
  verificationResults: VerificationResult[];
}): ObservationSnapshot {
  const taskStatus = Object.fromEntries(TASK_STATUSES.map((status) => [status, 0])) as Record<NewsTaskStatus, number>;

  for (const task of input.tasks) {
    taskStatus[task.status] += 1;
  }

  return {
    taskStatus,
    sourceCount: input.sources.length,
    sourceTierCounts: countBy(input.sources.map((source) => source.tier)),
    factCount: input.facts.length,
    verificationCount: input.verificationResults.length,
    conflictCount: input.verificationResults.filter((result) => result.status === "conflicting").length,
    lowConfidenceCount:
      input.facts.filter((fact) => fact.confidence === "low").length +
      input.verificationResults.filter((result) => result.confidence === "low").length
  };
}

export function describeSnapshot(snapshot: ObservationSnapshot): string {
  return [
    `Tasks: ${JSON.stringify(snapshot.taskStatus)}`,
    `Sources: ${snapshot.sourceCount}`,
    `Facts: ${snapshot.factCount}`,
    `Verifications: ${snapshot.verificationCount}`,
    `Conflicts: ${snapshot.conflictCount}`,
    `Low confidence signals: ${snapshot.lowConfidenceCount}`
  ].join("\n");
}

function countBy(values: SourceTier[]): Partial<Record<SourceTier, number>> {
  return values.reduce<Partial<Record<SourceTier, number>>>((acc, value) => {
    acc[value] = (acc[value] ?? 0) + 1;
    return acc;
  }, {});
}
