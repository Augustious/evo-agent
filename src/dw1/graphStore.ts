import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { GraphEntity, GraphRelation, RetrievedGraphEvidence } from "./types.js";

export interface GraphSnapshot {
  entities: GraphEntity[];
  relations: GraphRelation[];
}

export class InMemoryGraphStore {
  protected entities = new Map<string, GraphEntity>();
  protected relations = new Map<string, GraphRelation>();

  constructor(snapshot: GraphSnapshot = { entities: [], relations: [] }) {
    for (const entity of snapshot.entities) {
      this.entities.set(entity.id, entity);
    }
    for (const relation of snapshot.relations) {
      this.relations.set(relation.id, relation);
    }
  }

  upsertEntity(entity: GraphEntity): GraphEntity {
    const existing = this.entities.get(entity.id);
    if (!existing) {
      this.entities.set(entity.id, entity);
      return entity;
    }

    const merged: GraphEntity = {
      ...existing,
      ...entity,
      sourceDocumentIds: uniqueStrings([...existing.sourceDocumentIds, ...entity.sourceDocumentIds]),
      factIds: uniqueStrings([...existing.factIds, ...entity.factIds]),
      confidence: higherConfidence(existing.confidence, entity.confidence),
      updatedAt: entity.updatedAt || new Date().toISOString()
    };
    this.entities.set(merged.id, merged);
    return merged;
  }

  addRelation(relation: GraphRelation): GraphRelation {
    const existing = this.relations.get(relation.id);
    if (!existing) {
      this.relations.set(relation.id, relation);
      return relation;
    }

    // Never silently overwrite conflict edges with active ones.
    if (existing.status === "conflict" && relation.status === "active") {
      return existing;
    }

    const merged: GraphRelation = {
      ...existing,
      ...relation,
      status: existing.status === "conflict" || relation.status === "conflict" ? "conflict" : relation.status
    };
    this.relations.set(merged.id, merged);
    return merged;
  }

  listEntities(): GraphEntity[] {
    return [...this.entities.values()];
  }

  listRelations(): GraphRelation[] {
    return [...this.relations.values()];
  }

  snapshot(): GraphSnapshot {
    return {
      entities: this.listEntities(),
      relations: this.listRelations()
    };
  }

  retrieve(query: string, limit = 5): RetrievedGraphEvidence[] {
    const tokens = tokenize(query);
    if (tokens.size === 0) {
      return [];
    }

    return this.listEntities()
      .map((entity) => {
        const score = scoreEntity(tokens, entity);
        const relations = this.listRelations().filter(
          (relation) =>
            relation.fromEntityId === entity.id ||
            relation.toEntityId === entity.id
        );
        return { entity, relations, score };
      })
      .filter((item) => item.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  }
}

export class FileGraphStore extends InMemoryGraphStore {
  private constructor(
    private readonly filePath: string,
    snapshot: GraphSnapshot
  ) {
    super(snapshot);
  }

  static async open(filePath: string): Promise<FileGraphStore> {
    const snapshot = await readGraphFile(filePath);
    return new FileGraphStore(filePath, snapshot);
  }

  async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(this.snapshot(), null, 2)}\n`, "utf8");
  }
}

async function readGraphFile(filePath: string): Promise<GraphSnapshot> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { entities: [], relations: [] };
    }
    const record = parsed as Record<string, unknown>;
    const entities = Array.isArray(record.entities) ? record.entities.filter(isGraphEntity) : [];
    const relations = Array.isArray(record.relations) ? record.relations.filter(isGraphRelation) : [];
    return { entities, relations };
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return { entities: [], relations: [] };
    }
    throw error;
  }
}

function scoreEntity(queryTokens: Set<string>, entity: GraphEntity): number {
  const haystack = tokenize(`${entity.name} ${entity.type} ${entity.description ?? ""}`);
  let hits = 0;
  for (const token of queryTokens) {
    if (haystack.has(token)) {
      hits += 1;
    }
  }
  return queryTokens.size === 0 ? 0 : hits / queryTokens.size;
}

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 1)
  );
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values)];
}

function higherConfidence(
  left: GraphEntity["confidence"],
  right: GraphEntity["confidence"]
): GraphEntity["confidence"] {
  const rank = { low: 0, medium: 1, high: 2 } as const;
  return rank[left] >= rank[right] ? left : right;
}

function isGraphEntity(value: unknown): value is GraphEntity {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.name === "string" && typeof record.type === "string";
}

function isGraphRelation(value: unknown): value is GraphRelation {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.fromEntityId === "string" &&
    typeof record.toEntityId === "string" &&
    typeof record.type === "string"
  );
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
