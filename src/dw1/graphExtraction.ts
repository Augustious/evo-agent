import type { InMemoryGraphStore } from "./graphStore.js";
import type {
  EntityType,
  ExtractedFact,
  GraphEntity,
  GraphRelation,
  RelationType,
  SourceDocument,
  VerificationResult
} from "./types.js";

export interface GraphIngestResult {
  entityCount: number;
  relationCount: number;
  conflictRelationCount: number;
}

/**
 * Lightweight GraphRAG ingest: turn extracted facts into entity/relation candidates.
 * Conflict verification groups become `conflicts_with` edges and are never auto-resolved.
 */
export function ingestFactsIntoGraph(
  store: InMemoryGraphStore,
  facts: ExtractedFact[],
  options: {
    sources?: SourceDocument[];
    verificationResults?: VerificationResult[];
  } = {}
): GraphIngestResult {
  const now = new Date().toISOString();
  const sourceById = new Map((options.sources ?? []).map((source) => [source.id, source]));
  let entityCount = 0;
  let relationCount = 0;

  for (const fact of facts) {
    const entityNames = uniqueNames([
      ...fact.entities,
      ...fact.regionTags.map((tag) => regionLabel(tag))
    ]);
    if (entityNames.length === 0) {
      const fallback = inferEntitiesFromStatement(fact.statement);
      entityNames.push(...fallback);
    }

    const entityIds: string[] = [];
    for (const name of entityNames) {
      const entity = buildEntity(name, fact, sourceById.get(fact.sourceDocumentId), now);
      store.upsertEntity(entity);
      entityIds.push(entity.id);
      entityCount += 1;
    }

    for (let index = 0; index < entityIds.length; index += 1) {
      for (let other = index + 1; other < entityIds.length; other += 1) {
        const fromEntityId = entityIds[index];
        const toEntityId = entityIds[other];
        if (!fromEntityId || !toEntityId) {
          continue;
        }
        const relation = buildRelation({
          fromEntityId,
          toEntityId,
          fact,
          type: inferRelationType(fact.statement),
          now
        });
        store.addRelation(relation);
        relationCount += 1;
      }
    }
  }

  let conflictRelationCount = 0;
  for (const result of options.verificationResults ?? []) {
    if (result.status !== "conflicting") {
      continue;
    }
    // verifyFacts puts all members into conflictingFactIds and leaves supporting empty.
    const involved = facts.filter(
      (fact) => result.supportingFactIds.includes(fact.id) || result.conflictingFactIds.includes(fact.id)
    );
    for (let index = 0; index < involved.length; index += 1) {
      for (let other = index + 1; other < involved.length; other += 1) {
        const left = involved[index];
        const right = involved[other];
        if (!left || !right) {
          continue;
        }
        const pair = distinctEntityPair(left, right);
        if (!pair) {
          continue;
        }
        store.addRelation({
          id: `rel-conflict-${stableId(`${pair.fromEntityId}|${pair.toEntityId}|${result.factKey}`)}`,
          fromEntityId: pair.fromEntityId,
          toEntityId: pair.toEntityId,
          type: "conflicts_with",
          evidence: result.rationale,
          factId: left.id,
          sourceDocumentId: left.sourceDocumentId,
          confidence: "low",
          status: "conflict",
          createdAt: now
        });
        conflictRelationCount += 1;
        relationCount += 1;
      }
    }
  }

  return {
    entityCount: store.listEntities().length,
    relationCount: store.listRelations().length,
    conflictRelationCount
  };
}

function buildEntity(
  name: string,
  fact: ExtractedFact,
  source: SourceDocument | undefined,
  now: string
): GraphEntity {
  const normalized = normalizeName(name);
  return {
    id: `ent-${stableId(normalized)}`,
    name: name.trim(),
    type: classifyEntityType(name, fact),
    description: fact.statement.slice(0, 180),
    sourceDocumentIds: uniqueNames([fact.sourceDocumentId, ...(source ? [source.id] : [])]),
    factIds: [fact.id],
    confidence: fact.confidence,
    createdAt: now,
    updatedAt: now
  };
}

function buildRelation(input: {
  fromEntityId: string;
  toEntityId: string;
  fact: ExtractedFact;
  type: RelationType;
  now: string;
}): GraphRelation {
  const pairKey = [input.fromEntityId, input.toEntityId].sort().join("|");
  return {
    id: `rel-${stableId(`${pairKey}|${input.type}|${input.fact.id}`)}`,
    fromEntityId: input.fromEntityId,
    toEntityId: input.toEntityId,
    type: input.type,
    evidence: input.fact.evidence || input.fact.statement,
    sourceDocumentId: input.fact.sourceDocumentId,
    factId: input.fact.id,
    confidence: input.fact.confidence,
    status: "active",
    createdAt: input.now
  };
}

function classifyEntityType(name: string, fact: ExtractedFact): EntityType {
  const value = name.toLowerCase();
  if (fact.regionTags.some((tag) => regionLabel(tag).toLowerCase() === value)) {
    return "location";
  }
  if (/\b(fed|ecb|boj|pboc|sec|treasury|bank|reserve|ministry)\b/i.test(name)) {
    return "org";
  }
  if (/\b(rate|yield|inflation|gdp|cpi|equity|oil|gold|fx|currency)\b/i.test(name)) {
    return "instrument";
  }
  if (fact.type === "policy" || /\b(policy|decision|cut|hike|qe)\b/i.test(name)) {
    return "policy";
  }
  if (fact.type === "event" || /\b(election|war|summit|meeting)\b/i.test(name)) {
    return "event";
  }
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+$/.test(name.trim())) {
    return "person";
  }
  return "other";
}

function inferRelationType(statement: string): RelationType {
  if (/\b(impact|affect|pressure|boost|weigh)\b/i.test(statement)) {
    return "impacts";
  }
  if (/\b(announce|said|stated|published)\b/i.test(statement)) {
    return "announced_by";
  }
  if (/\b(in|at|from)\b.+\b(us|china|asia|europe|japan|uk)\b/i.test(statement)) {
    return "located_in";
  }
  return "related_to";
}

function inferEntitiesFromStatement(statement: string): string[] {
  const matches = statement.match(/\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,3})\b/g) ?? [];
  return uniqueNames(matches).slice(0, 4);
}

function distinctEntityPair(
  left: ExtractedFact,
  right: ExtractedFact
): { fromEntityId: string; toEntityId: string } | undefined {
  const leftIds = entityIdsForFact(left);
  const rightIds = entityIdsForFact(right);
  for (const fromEntityId of leftIds) {
    for (const toEntityId of rightIds) {
      if (fromEntityId !== toEntityId) {
        return { fromEntityId, toEntityId };
      }
    }
  }
  return undefined;
}

function entityIdsForFact(fact: ExtractedFact): string[] {
  const names = uniqueNames([
    ...fact.entities,
    ...fact.regionTags.map((tag) => regionLabel(tag)),
    ...inferEntitiesFromStatement(fact.statement)
  ]);
  return names.map((name) => `ent-${stableId(normalizeName(name))}`);
}

function regionLabel(tag: string): string {
  const map: Record<string, string> = {
    US: "United States",
    CN: "China",
    EU: "Europe",
    JP: "Japan",
    UK: "United Kingdom"
  };
  return map[tag] ?? tag;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function uniqueNames(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      continue;
    }
    const key = normalizeName(trimmed);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function stableId(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
