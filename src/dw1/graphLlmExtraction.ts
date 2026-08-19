import type { InMemoryGraphStore } from "./graphStore.js";
import { ingestFactsIntoGraph, type GraphIngestResult } from "./graphExtraction.js";
import type { LlmClient } from "./llm.js";
import type {
  Confidence,
  EntityType,
  ExtractedFact,
  GraphEntity,
  GraphRelation,
  RelationType,
  SourceDocument,
  VerificationResult
} from "./types.js";

export type GraphExtractionMethod = "heuristic" | "llm" | "mixed" | "llm_fallback";

export interface GraphEntityCandidate {
  name: string;
  type: EntityType;
  description?: string;
  confidence?: Confidence;
}

export interface GraphRelationCandidate {
  from: string;
  to: string;
  type: RelationType;
  evidence: string;
  confidence?: Confidence;
}

export interface GraphExtractionCandidates {
  entities: GraphEntityCandidate[];
  relations: GraphRelationCandidate[];
}

export interface GraphLlmIngestResult extends GraphIngestResult {
  method: GraphExtractionMethod;
  llmEntityCount: number;
  llmRelationCount: number;
}

export interface GraphLlmExtractionOptions {
  maxFacts?: number;
  maxTokens?: number;
  sourceDocumentId?: string;
}

const ENTITY_TYPES: EntityType[] = ["org", "person", "instrument", "location", "policy", "event", "other"];
const RELATION_TYPES: RelationType[] = [
  "related_to",
  "impacts",
  "announced_by",
  "located_in",
  "mentions",
  "conflicts_with"
];

const GRAPH_EXTRACTION_SYSTEM_PROMPT = [
  "You are DW-1, a financial knowledge-graph extractor.",
  "Return ONLY valid JSON. No markdown. No commentary.",
  'Schema: {"entities":[{"name":"string","type":"org|person|instrument|location|policy|event|other","description":"string","confidence":"high|medium|low"}],"relations":[{"from":"string","to":"string","type":"related_to|impacts|announced_by|located_in|mentions|conflicts_with","evidence":"string","confidence":"high|medium|low"}]}',
  "Rules:",
  "- Extract only entities and relations grounded in the provided facts",
  "- Prefer precise organization/instrument/location names over pronouns",
  "- relations.from and relations.to must match entity names",
  "- Do not invent numbers, dates, or entities absent from the facts",
  "- Use conflicts_with only when facts explicitly disagree",
  "- Keep entities <= 8 and relations <= 10",
  "Example:",
  '{"entities":[{"name":"Federal Reserve","type":"org","description":"US central bank","confidence":"high"},{"name":"Asian equities","type":"instrument","description":"Regional equity markets","confidence":"medium"}],"relations":[{"from":"Federal Reserve","to":"Asian equities","type":"impacts","evidence":"Asian equities moved after the Federal Reserve decision.","confidence":"medium"}]}'
].join("\n");

/**
 * Heuristic ingest first, then optional LLM enrichment.
 * LLM failure never blocks the baseline graph write.
 */
export async function ingestFactsIntoGraphWithLlm(
  store: InMemoryGraphStore,
  facts: ExtractedFact[],
  client: LlmClient,
  options: {
    sources?: SourceDocument[];
    verificationResults?: VerificationResult[];
    extraction?: GraphLlmExtractionOptions;
  } = {}
): Promise<GraphLlmIngestResult> {
  const baseline = ingestFactsIntoGraph(store, facts, {
    sources: options.sources,
    verificationResults: options.verificationResults
  });

  if (facts.length === 0) {
    return {
      ...baseline,
      method: "heuristic",
      llmEntityCount: 0,
      llmRelationCount: 0
    };
  }

  try {
    const candidates = await extractGraphCandidatesWithLlm(facts, client, options.extraction);
    if (candidates.entities.length === 0 && candidates.relations.length === 0) {
      return {
        ...baseline,
        method: "llm_fallback",
        llmEntityCount: 0,
        llmRelationCount: 0
      };
    }

    const applied = applyGraphCandidatesToStore(store, candidates, {
      sourceDocumentId: options.extraction?.sourceDocumentId ?? facts[0]?.sourceDocumentId,
      factId: facts[0]?.id
    });

    return {
      entityCount: store.listEntities().length,
      relationCount: store.listRelations().length,
      conflictRelationCount: baseline.conflictRelationCount,
      method: "mixed",
      llmEntityCount: applied.entityCount,
      llmRelationCount: applied.relationCount
    };
  } catch {
    return {
      ...baseline,
      method: "llm_fallback",
      llmEntityCount: 0,
      llmRelationCount: 0
    };
  }
}

export async function extractGraphCandidatesWithLlm(
  facts: ExtractedFact[],
  client: LlmClient,
  options: GraphLlmExtractionOptions = {}
): Promise<GraphExtractionCandidates> {
  const maxFacts = Math.max(1, options.maxFacts ?? 8);
  const packet = facts
    .slice(0, maxFacts)
    .map((fact, index) => `${index + 1}. (${fact.type}/${fact.confidence}) ${fact.statement}`)
    .join("\n");

  const content = await client.complete({
    json: true,
    maxTokens: options.maxTokens ?? 700,
    temperature: 0,
    messages: [
      { role: "system", content: GRAPH_EXTRACTION_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          "Extract entities and relations from these verified/candidate finance facts.",
          "Reply with JSON only using keys entities and relations.",
          "",
          packet
        ].join("\n")
      }
    ]
  });

  return parseGraphExtraction(content);
}

export function parseGraphExtraction(content: string): GraphExtractionCandidates {
  const parsed = parseJsonObject(content);
  const entities = normalizeEntities(parsed.entities ?? parsed.nodes ?? parsed.entity_list);
  const relations = normalizeRelations(parsed.relations ?? parsed.edges ?? parsed.relationships);

  if (entities.length > 0 || relations.length > 0) {
    return { entities, relations };
  }

  return recoverGraphFromPlainText(content);
}

export function applyGraphCandidatesToStore(
  store: InMemoryGraphStore,
  candidates: GraphExtractionCandidates,
  meta: { sourceDocumentId?: string; factId?: string } = {}
): { entityCount: number; relationCount: number } {
  const now = new Date().toISOString();
  const nameToId = new Map<string, string>();
  let entityCount = 0;
  let relationCount = 0;

  for (const candidate of candidates.entities) {
    const entity = candidateToEntity(candidate, meta, now);
    store.upsertEntity(entity);
    nameToId.set(normalizeName(candidate.name), entity.id);
    entityCount += 1;
  }

  for (const candidate of candidates.relations) {
    const fromId = nameToId.get(normalizeName(candidate.from)) ?? ensureEntity(store, candidate.from, meta, now, nameToId);
    const toId = nameToId.get(normalizeName(candidate.to)) ?? ensureEntity(store, candidate.to, meta, now, nameToId);
    if (fromId === toId) {
      continue;
    }

    const relation = candidateToRelation(candidate, fromId, toId, meta, now);
    store.addRelation(relation);
    relationCount += 1;
  }

  return { entityCount, relationCount };
}

function candidateToEntity(
  candidate: GraphEntityCandidate,
  meta: { sourceDocumentId?: string; factId?: string },
  now: string
): GraphEntity {
  const normalized = normalizeName(candidate.name);
  return {
    id: `ent-${stableId(normalized)}`,
    name: candidate.name.trim(),
    type: candidate.type,
    description: candidate.description?.slice(0, 180),
    sourceDocumentIds: meta.sourceDocumentId ? [meta.sourceDocumentId] : [],
    factIds: meta.factId ? [meta.factId] : [],
    confidence: candidate.confidence ?? "medium",
    createdAt: now,
    updatedAt: now
  };
}

function candidateToRelation(
  candidate: GraphRelationCandidate,
  fromEntityId: string,
  toEntityId: string,
  meta: { sourceDocumentId?: string; factId?: string },
  now: string
): GraphRelation {
  const pairKey = [fromEntityId, toEntityId].sort().join("|");
  return {
    id: `rel-${stableId(`${pairKey}|${candidate.type}|${candidate.evidence}`)}`,
    fromEntityId,
    toEntityId,
    type: candidate.type,
    evidence: candidate.evidence.slice(0, 280),
    sourceDocumentId: meta.sourceDocumentId,
    factId: meta.factId,
    confidence: candidate.confidence ?? "medium",
    status: candidate.type === "conflicts_with" ? "conflict" : "active",
    createdAt: now
  };
}

function ensureEntity(
  store: InMemoryGraphStore,
  name: string,
  meta: { sourceDocumentId?: string; factId?: string },
  now: string,
  nameToId: Map<string, string>
): string {
  const entity = candidateToEntity(
    { name, type: "other", confidence: "low" },
    meta,
    now
  );
  store.upsertEntity(entity);
  nameToId.set(normalizeName(name), entity.id);
  return entity.id;
}

function normalizeEntities(value: unknown): GraphEntityCandidate[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const entities: GraphEntityCandidate[] = [];
  for (const item of value) {
    if (typeof item === "string") {
      const name = item.trim();
      if (name) {
        entities.push({ name, type: "other", confidence: "low" });
      }
      continue;
    }
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const name = asString(record.name ?? record.entity ?? record.label ?? record.title);
    if (!name) {
      continue;
    }
    const description = asOptionalString(record.description ?? record.summary ?? record.detail);
    const confidence = asConfidence(record.confidence);
    entities.push({
      name,
      type: asEntityType(record.type ?? record.entityType ?? record.entity_type),
      ...(description ? { description } : {}),
      ...(confidence ? { confidence } : {})
    });
  }
  return entities.slice(0, 8);
}

function normalizeRelations(value: unknown): GraphRelationCandidate[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const relations: GraphRelationCandidate[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const from = asString(record.from ?? record.source ?? record.start ?? record.head);
    const to = asString(record.to ?? record.target ?? record.end ?? record.tail);
    const evidence = asString(record.evidence ?? record.reason ?? record.support ?? record.statement);
    if (!from || !to) {
      continue;
    }
    const confidence = asConfidence(record.confidence);
    relations.push({
      from,
      to,
      type: asRelationType(record.type ?? record.relation ?? record.predicate),
      evidence: evidence || `${from} related to ${to}`,
      ...(confidence ? { confidence } : {})
    });
  }
  return relations.slice(0, 10);
}

function recoverGraphFromPlainText(content: string): GraphExtractionCandidates {
  const cleaned = content.replace(/```(?:json)?/gi, " ").replace(/\s+/g, " ").trim();
  const names = cleaned.match(/\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,3})\b/g) ?? [];
  const unique = [...new Set(names.map((name) => name.trim()).filter((name) => name.length > 2))].slice(0, 4);
  return {
    entities: unique.map((name) => ({ name, type: "other" as const, confidence: "low" as const })),
    relations: []
  };
}

function parseJsonObject(content: string): Record<string, unknown> {
  for (const candidate of extractJsonCandidates(content)) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try next
    }
  }
  return {};
}

function extractJsonCandidates(content: string): string[] {
  const normalized = content.trim();
  const candidates: string[] = [];
  const fenced = normalized.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    candidates.push(fenced[1].trim());
  }
  candidates.push(normalized);
  const firstBrace = normalized.indexOf("{");
  const lastBrace = normalized.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(normalized.slice(firstBrace, lastBrace + 1));
  }
  return [...new Set(candidates.filter((item) => item.length > 0))];
}

function asEntityType(value: unknown): EntityType {
  const raw = asString(value).toLowerCase();
  return ENTITY_TYPES.includes(raw as EntityType) ? (raw as EntityType) : "other";
}

function asRelationType(value: unknown): RelationType {
  const raw = asString(value).toLowerCase().replace(/\s+/g, "_");
  const aliases: Record<string, RelationType> = {
    impact: "impacts",
    affects: "impacts",
    announce: "announced_by",
    announced: "announced_by",
    located: "located_in",
    location: "located_in",
    mention: "mentions",
    conflict: "conflicts_with",
    conflicts: "conflicts_with"
  };
  if (RELATION_TYPES.includes(raw as RelationType)) {
    return raw as RelationType;
  }
  return aliases[raw] ?? "related_to";
}

function asConfidence(value: unknown): Confidence | undefined {
  const raw = asString(value).toLowerCase();
  if (raw === "high" || raw === "medium" || raw === "low") {
    return raw;
  }
  return undefined;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asOptionalString(value: unknown): string | undefined {
  const text = asString(value);
  return text.length > 0 ? text : undefined;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function stableId(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
