import { Neo4jGraphStore } from "../dist/src/dw1/neo4jGraphStore.js";

const uri = process.env.NEO4J_URI || "bolt://127.0.0.1:7687";
const username = process.env.NEO4J_USERNAME || process.env.NEO4J_USER || "neo4j";
const password = process.env.NEO4J_PASSWORD || "evo-agent-dev";
const database = process.env.NEO4J_DATABASE || "neo4j";

const now = new Date().toISOString();
const runId = Date.now().toString(36);

console.log("Neo4j smoke");
console.log("===========");
console.log(`URI: ${uri}`);
console.log(`User: ${username}`);
console.log(`Database: ${database}`);

const store = await Neo4jGraphStore.open({ uri, username, password, database });

const entityA = {
  id: `smoke-org-${runId}`,
  name: "Federal Reserve",
  type: "org",
  description: "US central bank",
  sourceDocumentIds: ["smoke-source"],
  factIds: ["smoke-fact"],
  confidence: "high",
  createdAt: now,
  updatedAt: now
};

const entityB = {
  id: `smoke-event-${runId}`,
  name: "Rate Decision",
  type: "event",
  description: "Policy rate announcement",
  sourceDocumentIds: ["smoke-source"],
  factIds: ["smoke-fact"],
  confidence: "medium",
  createdAt: now,
  updatedAt: now
};

store.upsertEntity(entityA);
store.upsertEntity(entityB);
store.addRelation({
  id: `smoke-rel-${runId}`,
  fromEntityId: entityA.id,
  toEntityId: entityB.id,
  type: "announced_by",
  evidence: "smoke test relation",
  sourceDocumentId: "smoke-source",
  factId: "smoke-fact",
  confidence: "medium",
  status: "active",
  createdAt: now
});
store.addRelation({
  id: `smoke-conflict-${runId}`,
  fromEntityId: entityA.id,
  toEntityId: entityB.id,
  type: "conflicts_with",
  evidence: "smoke conflict",
  confidence: "low",
  status: "conflict",
  createdAt: now
});
// Attempt overwrite conflict with active — must not win.
store.addRelation({
  id: `smoke-conflict-${runId}`,
  fromEntityId: entityA.id,
  toEntityId: entityB.id,
  type: "conflicts_with",
  evidence: "should not overwrite",
  confidence: "high",
  status: "active",
  createdAt: now
});

await store.persist();
await store.close();

const reopened = await Neo4jGraphStore.open({ uri, username, password, database });
const entities = reopened.listEntities().filter((entity) => entity.id.includes(runId));
const relations = reopened.listRelations().filter((relation) => relation.id.includes(runId));
const conflict = relations.find((relation) => relation.id === `smoke-conflict-${runId}`);

console.log(`Entities written/read: ${entities.length}`);
console.log(`Relations written/read: ${relations.length}`);
console.log(`Conflict preserved: ${conflict?.status === "conflict"}`);
console.log(`Retrieve hits: ${reopened.retrieve("Federal Reserve rate", 3).length}`);

await reopened.close();

if (entities.length < 2 || relations.length < 2 || conflict?.status !== "conflict") {
  console.error("Neo4j smoke FAILED");
  process.exit(1);
}

console.log("Neo4j smoke PASSED");
