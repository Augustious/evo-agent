import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { GraphEntity, GraphRelation, MemoryChunk } from "../dw1/types.js";
import type {
  AgentLlmBinding,
  AgentRecord,
  CreateAgentInput,
  EvolutionCertificate
} from "./agentRecord.js";
import { normalizeEvolution } from "./evolution.js";
import type { GrowthCharter } from "./growthCharter.js";
import { normalizeCharter } from "./growthCharter.js";
import type { GrowthProofState } from "./growthProof.js";
import { readGrowthProofState } from "./growthProof.js";

export const AGENT_BUNDLE_VERSION = 1 as const;

export interface AgentBundleManifest {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  persona: string;
  boundaries: string[];
  forbiddenActions: string[];
  reportingPrinciples: string[];
  learningGoals: string[];
  evalSuite: AgentRecord["evalSuite"];
  charter: GrowthCharter;
  growthKind: AgentRecord["growthKind"];
  /** Compute binding without secrets (apiKeyEnv name only). */
  llm: AgentLlmBinding;
  /** Evolution certificate proves the exported asset passed real training. */
  evolution?: EvolutionCertificate | null;
}

export interface AgentBundle {
  version: typeof AGENT_BUNDLE_VERSION;
  kind: "evo-agent-bundle";
  exportedAt: string;
  sourceAgentId: string;
  manifest: AgentBundleManifest;
  memoryChunks: MemoryChunk[];
  graph: {
    entities: GraphEntity[];
    relations: GraphRelation[];
  };
  growthProof?: GrowthProofState | null;
  notes: string[];
}

export interface ExportAgentBundleInput {
  record: AgentRecord;
  memoryChunks: MemoryChunk[];
  entities: GraphEntity[];
  relations: GraphRelation[];
  growthProof?: GrowthProofState | null;
  exportedAt?: string;
}

export interface ImportAgentBundleResult {
  createInput: CreateAgentInput;
  memoryChunks: MemoryChunk[];
  graph: {
    entities: GraphEntity[];
    relations: GraphRelation[];
  };
  growthProof?: GrowthProofState | null;
  sourceAgentId: string;
}

export function buildAgentBundle(input: ExportAgentBundleInput): AgentBundle {
  const record = input.record;
  return {
    version: AGENT_BUNDLE_VERSION,
    kind: "evo-agent-bundle",
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    sourceAgentId: record.id,
    manifest: {
      id: record.id,
      name: record.name,
      shortName: record.shortName,
      domain: record.domain,
      persona: record.persona,
      boundaries: [...record.boundaries],
      forbiddenActions: [...record.forbiddenActions],
      reportingPrinciples: [...record.reportingPrinciples],
      learningGoals: [...record.learningGoals],
      evalSuite: record.evalSuite.map((item) => ({ ...item })),
      charter: normalizeCharter(record.charter, record.domain),
      growthKind: record.growthKind,
      llm: {
        provider: record.llm.provider,
        model: record.llm.model,
        baseUrl: record.llm.baseUrl,
        apiKeyEnv: record.llm.apiKeyEnv
      },
      evolution: normalizeEvolution(record.evolution)
    },
    memoryChunks: input.memoryChunks.map((chunk) => ({ ...chunk })),
    graph: {
      entities: input.entities.map((entity) => ({ ...entity })),
      relations: input.relations.map((relation) => ({ ...relation }))
    },
    growthProof: input.growthProof ?? null,
    notes: [
      "Cognitive Asset export: memory + graph + charter + proof.",
      "LLM weights are NOT included; bind your own compute after import.",
      "apiKeyEnv is an environment variable name only — no secret material.",
      input.record.evolution
        ? `Evolution certificate ${input.record.evolution.stage} certified at ${input.record.evolution.certifiedAt} travels with this bundle.`
        : "No evolution certificate yet — certify real training before distribution."
    ]
  };
}

export function parseAgentBundle(value: unknown): AgentBundle {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("invalid agent bundle");
  }
  const record = value as Record<string, unknown>;
  if (record.kind !== "evo-agent-bundle") {
    throw new Error("bundle kind must be evo-agent-bundle");
  }
  if (record.version !== AGENT_BUNDLE_VERSION) {
    throw new Error(`unsupported bundle version: ${String(record.version)}`);
  }
  if (!record.manifest || typeof record.manifest !== "object") {
    throw new Error("bundle manifest is required");
  }
  const manifest = record.manifest as Record<string, unknown>;
  const domain = String(manifest.domain || "").trim();
  if (!domain) {
    throw new Error("bundle manifest.domain is required");
  }
  const charter = normalizeCharter(manifest.charter ?? {}, domain);
  const memoryChunks = Array.isArray(record.memoryChunks)
    ? (record.memoryChunks as MemoryChunk[])
    : [];
  const graphRecord =
    record.graph && typeof record.graph === "object" ? (record.graph as Record<string, unknown>) : {};
  return {
    version: AGENT_BUNDLE_VERSION,
    kind: "evo-agent-bundle",
    exportedAt: typeof record.exportedAt === "string" ? record.exportedAt : new Date().toISOString(),
    sourceAgentId: String(record.sourceAgentId || manifest.id || "imported"),
    manifest: {
      id: String(manifest.id || "imported"),
      name: String(manifest.name || "Imported Agent"),
      shortName: String(manifest.shortName || "IMP"),
      domain,
      persona: String(manifest.persona || "Imported specialist"),
      boundaries: Array.isArray(manifest.boundaries) ? manifest.boundaries.map(String) : [],
      forbiddenActions: Array.isArray(manifest.forbiddenActions)
        ? manifest.forbiddenActions.map(String)
        : [],
      reportingPrinciples: Array.isArray(manifest.reportingPrinciples)
        ? manifest.reportingPrinciples.map(String)
        : [],
      learningGoals: Array.isArray(manifest.learningGoals) ? manifest.learningGoals.map(String) : [],
      evalSuite: Array.isArray(manifest.evalSuite)
        ? (manifest.evalSuite as AgentRecord["evalSuite"])
        : charter.evalSuite,
      charter,
      growthKind: manifest.growthKind === "general_research" ? "general_research" : "news_research",
      llm: normalizeLlm(manifest.llm),
      evolution: normalizeEvolution(manifest.evolution)
    },
    memoryChunks,
    graph: {
      entities: Array.isArray(graphRecord.entities) ? (graphRecord.entities as GraphEntity[]) : [],
      relations: Array.isArray(graphRecord.relations) ? (graphRecord.relations as GraphRelation[]) : []
    },
    growthProof:
      record.growthProof && typeof record.growthProof === "object"
        ? (record.growthProof as GrowthProofState)
        : null,
    notes: Array.isArray(record.notes) ? record.notes.map(String) : []
  };
}

export function toCreateInputFromBundle(
  bundle: AgentBundle,
  options: { id?: string; shortName?: string } = {}
): ImportAgentBundleResult {
  const parsed = parseAgentBundle(bundle);
  const shortName = options.shortName?.trim() || `${parsed.manifest.shortName}-IMP`;
  const createInput: CreateAgentInput = {
    id: options.id,
    name: parsed.manifest.name,
    shortName,
    domain: parsed.manifest.domain,
    persona: parsed.manifest.persona,
    boundaries: parsed.manifest.boundaries,
    forbiddenActions: parsed.manifest.forbiddenActions,
    reportingPrinciples: parsed.manifest.reportingPrinciples,
    learningGoals: parsed.manifest.learningGoals,
    evalSuite: parsed.manifest.evalSuite,
    charter: {
      ...parsed.manifest.charter,
      compiledFrom: "user"
    },
    charterConfirmed: true,
    growthKind: parsed.manifest.growthKind,
    llm: parsed.manifest.llm,
    evolution: parsed.manifest.evolution ?? null
  };
  return {
    createInput,
    memoryChunks: parsed.memoryChunks,
    graph: parsed.graph,
    growthProof: parsed.growthProof,
    sourceAgentId: parsed.sourceAgentId
  };
}

export async function writeMemoryFile(filePath: string, chunks: MemoryChunk[]): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(chunks, null, 2)}\n`, "utf8");
}

export async function writeGraphFile(
  filePath: string,
  graph: { entities: GraphEntity[]; relations: GraphRelation[] }
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(graph, null, 2)}\n`, "utf8");
}

export async function writeBundleFile(filePath: string, bundle: AgentBundle): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");
}

export async function readBundleFile(filePath: string): Promise<AgentBundle> {
  const content = await readFile(filePath, "utf8");
  return parseAgentBundle(JSON.parse(content) as unknown);
}

export async function loadOptionalGrowthProof(filePath: string): Promise<GrowthProofState | null> {
  return readGrowthProofState(filePath);
}

/**
 * Core VC-9 assertion helper: memory-first answers must not depend on compute binding.
 */
export function assertAssetIndependentOfCompute(input: {
  before: { knowledgeStatus: string; citationCount: number };
  after: { knowledgeStatus: string; citationCount: number };
}): { ok: boolean; note: string } {
  const statusOk = input.before.knowledgeStatus === input.after.knowledgeStatus;
  const citationsOk = input.before.citationCount === input.after.citationCount;
  if (statusOk && citationsOk) {
    return { ok: true, note: "memory answer stable across compute bindings" };
  }
  return {
    ok: false,
    note: `drift status ${input.before.knowledgeStatus}→${input.after.knowledgeStatus}, citations ${input.before.citationCount}→${input.after.citationCount}`
  };
}

function normalizeLlm(value: unknown): AgentLlmBinding {
  if (!value || typeof value !== "object") {
    return { provider: "env_default" };
  }
  const record = value as Record<string, unknown>;
  const provider = String(record.provider || "env_default");
  if (provider !== "env_default" && provider !== "ollama" && provider !== "openai_compatible") {
    return { provider: "env_default" };
  }
  return {
    provider,
    model: typeof record.model === "string" ? record.model : undefined,
    baseUrl: typeof record.baseUrl === "string" ? record.baseUrl : undefined,
    apiKeyEnv: typeof record.apiKeyEnv === "string" ? record.apiKeyEnv : undefined
  };
}
