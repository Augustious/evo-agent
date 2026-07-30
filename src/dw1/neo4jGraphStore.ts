import neo4j, { type Driver, type Session } from "neo4j-driver";

import { InMemoryGraphStore, type GraphSnapshot } from "./graphStore.js";
import type { Confidence, EntityType, GraphEntity, GraphRelation, RelationType } from "./types.js";

export interface Neo4jGraphStoreOptions {
  uri: string;
  username: string;
  password: string;
  database?: string;
}

/**
 * Neo4j-backed graph store with in-memory mirror for sync list/retrieve APIs.
 * Mutations update memory immediately and queue write-through flushes for `persist()`.
 * Conflict relations are never overwritten by active ones (memory + Cypher).
 */
export class Neo4jGraphStore extends InMemoryGraphStore {
  private readonly pendingEntityWrites = new Map<string, GraphEntity>();
  private readonly pendingRelationWrites = new Map<string, GraphRelation>();

  private constructor(
    private readonly driver: Driver,
    private readonly database: string | undefined,
    snapshot: GraphSnapshot
  ) {
    super(snapshot);
  }

  static async open(options: Neo4jGraphStoreOptions): Promise<Neo4jGraphStore> {
    const driver = neo4j.driver(options.uri, neo4j.auth.basic(options.username, options.password));
    await driver.verifyConnectivity();
    const bootstrap = new Neo4jGraphStore(driver, options.database, { entities: [], relations: [] });
    const snapshot = await bootstrap.loadSnapshot();
    return new Neo4jGraphStore(driver, options.database, snapshot);
  }

  override upsertEntity(entity: GraphEntity): GraphEntity {
    const merged = super.upsertEntity(entity);
    this.pendingEntityWrites.set(merged.id, merged);
    return merged;
  }

  override addRelation(relation: GraphRelation): GraphRelation {
    const merged = super.addRelation(relation);
    this.pendingRelationWrites.set(merged.id, merged);
    return merged;
  }

  async persist(): Promise<void> {
    const entities = [...this.pendingEntityWrites.values()];
    const relations = [...this.pendingRelationWrites.values()];
    this.pendingEntityWrites.clear();
    this.pendingRelationWrites.clear();

    for (const entity of entities) {
      await this.writeEntity(entity);
    }
    for (const relation of relations) {
      await this.writeRelation(relation);
    }
  }

  async close(): Promise<void> {
    await this.persist();
    await this.driver.close();
  }

  private async loadSnapshot(): Promise<GraphSnapshot> {
    const entities = await this.readEntities();
    const relations = await this.readRelations();
    return { entities, relations };
  }

  private async readEntities(): Promise<GraphEntity[]> {
    return this.executeRead(async (session) => {
      const result = await session.run(
        `MATCH (e:DwEntity)
         RETURN e.id AS id, e.name AS name, e.type AS type, e.description AS description,
                e.sourceDocumentIds AS sourceDocumentIds, e.factIds AS factIds,
                e.confidence AS confidence, e.createdAt AS createdAt, e.updatedAt AS updatedAt`
      );
      return result.records.map((record) => ({
        id: String(record.get("id")),
        name: String(record.get("name")),
        type: String(record.get("type")) as EntityType,
        description: optionalString(record.get("description")),
        sourceDocumentIds: asStringArray(record.get("sourceDocumentIds")),
        factIds: asStringArray(record.get("factIds")),
        confidence: String(record.get("confidence") || "medium") as Confidence,
        createdAt: String(record.get("createdAt") || new Date().toISOString()),
        updatedAt: String(record.get("updatedAt") || new Date().toISOString())
      }));
    });
  }

  private async readRelations(): Promise<GraphRelation[]> {
    return this.executeRead(async (session) => {
      const result = await session.run(
        `MATCH (a:DwEntity)-[r:DwRel]->(b:DwEntity)
         RETURN r.id AS id, a.id AS fromEntityId, b.id AS toEntityId, r.type AS type,
                r.evidence AS evidence, r.sourceDocumentId AS sourceDocumentId, r.factId AS factId,
                r.confidence AS confidence, r.status AS status, r.createdAt AS createdAt`
      );
      return result.records.map((record) => ({
        id: String(record.get("id")),
        fromEntityId: String(record.get("fromEntityId")),
        toEntityId: String(record.get("toEntityId")),
        type: String(record.get("type")) as RelationType,
        evidence: String(record.get("evidence") || ""),
        sourceDocumentId: optionalString(record.get("sourceDocumentId")),
        factId: optionalString(record.get("factId")),
        confidence: String(record.get("confidence") || "medium") as Confidence,
        status: String(record.get("status") || "active") as GraphRelation["status"],
        createdAt: String(record.get("createdAt") || new Date().toISOString())
      }));
    });
  }

  private async writeEntity(entity: GraphEntity): Promise<void> {
    await this.executeWrite(async (session) => {
      await session.run(
        `MERGE (e:DwEntity {id: $id})
         SET e.name = $name,
             e.type = $type,
             e.description = $description,
             e.sourceDocumentIds = $sourceDocumentIds,
             e.factIds = $factIds,
             e.confidence = $confidence,
             e.createdAt = coalesce(e.createdAt, $createdAt),
             e.updatedAt = $updatedAt`,
        {
          id: entity.id,
          name: entity.name,
          type: entity.type,
          description: entity.description ?? null,
          sourceDocumentIds: entity.sourceDocumentIds,
          factIds: entity.factIds,
          confidence: entity.confidence,
          createdAt: entity.createdAt,
          updatedAt: entity.updatedAt
        }
      );
    });
  }

  private async writeRelation(relation: GraphRelation): Promise<void> {
    await this.executeWrite(async (session) => {
      await session.run(
        `MERGE (a:DwEntity {id: $fromEntityId})
         ON CREATE SET a.name = $fromEntityId, a.type = 'other', a.sourceDocumentIds = [], a.factIds = [],
                       a.confidence = 'low', a.createdAt = $createdAt, a.updatedAt = $createdAt
         MERGE (b:DwEntity {id: $toEntityId})
         ON CREATE SET b.name = $toEntityId, b.type = 'other', b.sourceDocumentIds = [], b.factIds = [],
                       b.confidence = 'low', b.createdAt = $createdAt, b.updatedAt = $createdAt
         MERGE (a)-[r:DwRel {id: $id}]->(b)
         ON CREATE SET r.createdAt = $createdAt
         SET r.type = $type,
             r.evidence = $evidence,
             r.sourceDocumentId = $sourceDocumentId,
             r.factId = $factId,
             r.confidence = $confidence,
             r.status = CASE
               WHEN r.status = 'conflict' AND $status = 'active' THEN r.status
               WHEN r.status = 'conflict' OR $status = 'conflict' THEN 'conflict'
               ELSE $status
             END`,
        {
          id: relation.id,
          fromEntityId: relation.fromEntityId,
          toEntityId: relation.toEntityId,
          type: relation.type,
          evidence: relation.evidence,
          sourceDocumentId: relation.sourceDocumentId ?? null,
          factId: relation.factId ?? null,
          confidence: relation.confidence,
          status: relation.status,
          createdAt: relation.createdAt
        }
      );
    });
  }

  private async executeRead<T>(fn: (session: Session) => Promise<T>): Promise<T> {
    const session = this.driver.session({
      database: this.database,
      defaultAccessMode: neo4j.session.READ
    });
    try {
      return await fn(session);
    } finally {
      await session.close();
    }
  }

  private async executeWrite<T>(fn: (session: Session) => Promise<T>): Promise<T> {
    const session = this.driver.session({
      database: this.database,
      defaultAccessMode: neo4j.session.WRITE
    });
    try {
      return await fn(session);
    } finally {
      await session.close();
    }
  }
}

function optionalString(value: unknown): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  const text = String(value);
  return text.length > 0 ? text : undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => String(item));
}
