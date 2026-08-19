import { FileGraphStore } from "./graphStore.js";
import { Neo4jGraphStore } from "./neo4jGraphStore.js";

export type GraphBackendKind = "file" | "neo4j";

export interface GraphStoreOpenResult {
  kind: GraphBackendKind;
  store: FileGraphStore | Neo4jGraphStore;
  warning?: string;
}

/**
 * Open graph backend from env.
 * - DW1_GRAPH_BACKEND=neo4j + NEO4J_URI → Neo4j (fallback to file on failure)
 * - otherwise FileGraphStore
 */
export async function openGraphStoreFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  filePath = env.DW1_QA_GRAPH_FILE || "data/dw1-qa-server-graph.json"
): Promise<GraphStoreOpenResult> {
  const backend = (env.DW1_GRAPH_BACKEND || "file").toLowerCase();
  if (backend !== "neo4j") {
    return { kind: "file", store: await FileGraphStore.open(filePath) };
  }

  const uri = env.NEO4J_URI?.trim();
  const username = env.NEO4J_USERNAME?.trim() || env.NEO4J_USER?.trim() || "neo4j";
  const password = env.NEO4J_PASSWORD?.trim() || "";
  if (!uri || !password) {
    const store = await FileGraphStore.open(filePath);
    return {
      kind: "file",
      store,
      warning: "DW1_GRAPH_BACKEND=neo4j but NEO4J_URI/NEO4J_PASSWORD missing; fell back to FileGraphStore"
    };
  }

  try {
    const store = await Neo4jGraphStore.open({
      uri,
      username,
      password,
      database: env.NEO4J_DATABASE?.trim() || undefined
    });
    return { kind: "neo4j", store };
  } catch (error) {
    const store = await FileGraphStore.open(filePath);
    return {
      kind: "file",
      store,
      warning: `Neo4j unavailable (${error instanceof Error ? error.message : String(error)}); fell back to FileGraphStore`
    };
  }
}
