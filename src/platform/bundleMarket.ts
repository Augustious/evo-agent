import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { EvolutionCertificate } from "./agentRecord.js";
import type { AgentBundle } from "./agentBundle.js";
import { parseAgentBundle } from "./agentBundle.js";
import { normalizeEvolution } from "./evolution.js";

export interface BundleMarketListing {
  id: string;
  sourceAgentId: string;
  agentId: string;
  shortName: string;
  name: string;
  domain: string;
  title: string;
  summary: string;
  certified: boolean;
  evolution: EvolutionCertificate | null;
  assets: {
    memoryChunks: number;
    graphEntities: number;
    graphRelations: number;
    evalQuestions: number;
  };
  license: string;
  priceCents?: number;
  currency?: string;
  publishedAt: string;
  unpublishedAt?: string;
}

export interface PublishBundleInput {
  bundle: AgentBundle;
  title?: string;
  summary?: string;
  license?: string;
  priceCents?: number;
  currency?: string;
  /** Defaults to true: the marketplace is for proven assets. */
  requireCertified?: boolean;
  now?: string;
}

interface BundleMarketItem {
  listing: BundleMarketListing;
  bundle: AgentBundle;
}

interface BundleMarketFile {
  listings: BundleMarketItem[];
}

export class FileBundleMarketStore {
  private readonly items = new Map<string, BundleMarketItem>();

  private constructor(private readonly filePath: string) {}

  static async open(filePath: string): Promise<FileBundleMarketStore> {
    const store = new FileBundleMarketStore(filePath);
    try {
      const raw = await readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as BundleMarketFile;
      for (const item of parsed.listings ?? []) {
        const normalized = normalizeMarketItem(item);
        if (normalized) {
          store.items.set(normalized.listing.id, normalized);
        }
      }
    } catch {
      // Missing or corrupt marketplace starts empty; publish() recreates it.
    }
    return store;
  }

  async publish(input: PublishBundleInput): Promise<BundleMarketListing> {
    const bundle = parseAgentBundle(input.bundle);
    const evolution = normalizeEvolution(bundle.manifest.evolution);
    const requireCertified = input.requireCertified !== false;
    if (requireCertified && !evolution) {
      throw new Error("certified evolution certificate is required before marketplace publishing");
    }
    const listing: BundleMarketListing = {
      id: `mkt_${randomBytes(8).toString("hex")}`,
      sourceAgentId: bundle.sourceAgentId,
      agentId: bundle.manifest.id,
      shortName: bundle.manifest.shortName,
      name: bundle.manifest.name,
      domain: bundle.manifest.domain,
      title: input.title?.trim() || `${bundle.manifest.shortName} cognitive asset`,
      summary: input.summary?.trim() || summarizeBundle(bundle, evolution),
      certified: Boolean(evolution),
      evolution,
      assets: {
        memoryChunks: bundle.memoryChunks.length,
        graphEntities: bundle.graph.entities.length,
        graphRelations: bundle.graph.relations.length,
        evalQuestions: bundle.manifest.evalSuite.length
      },
      license: input.license?.trim() || "commercial-evaluation",
      priceCents: normalizeOptionalInteger(input.priceCents),
      currency: input.currency?.trim().toUpperCase() || undefined,
      publishedAt: input.now ?? new Date().toISOString()
    };
    this.items.set(listing.id, { listing, bundle });
    await this.persist();
    return { ...listing };
  }

  list(options: { includeUnpublished?: boolean } = {}): BundleMarketListing[] {
    return [...this.items.values()]
      .map((item) => item.listing)
      .filter((listing) => options.includeUnpublished || !listing.unpublishedAt)
      .map((listing) => ({ ...listing, evolution: normalizeEvolution(listing.evolution) }))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  getBundle(listingId: string): AgentBundle | null {
    const item = this.items.get(listingId);
    if (!item || item.listing.unpublishedAt) {
      return null;
    }
    return parseAgentBundle(item.bundle);
  }

  async unpublish(listingId: string, now = new Date().toISOString()): Promise<BundleMarketListing | null> {
    const item = this.items.get(listingId);
    if (!item) return null;
    if (!item.listing.unpublishedAt) {
      item.listing.unpublishedAt = now;
      await this.persist();
    }
    return { ...item.listing };
  }

  async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const file: BundleMarketFile = { listings: [...this.items.values()] };
    await writeFile(this.filePath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  }
}

function normalizeMarketItem(value: unknown): BundleMarketItem | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!record.listing || typeof record.listing !== "object" || !record.bundle) return null;
  try {
    const bundle = parseAgentBundle(record.bundle);
    const listing = normalizeListing(record.listing, bundle);
    return listing ? { listing, bundle } : null;
  } catch {
    return null;
  }
}

function normalizeListing(value: unknown, bundle: AgentBundle): BundleMarketListing | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || typeof record.publishedAt !== "string") return null;
  const evolution = normalizeEvolution(record.evolution) ?? normalizeEvolution(bundle.manifest.evolution);
  return {
    id: record.id,
    sourceAgentId: typeof record.sourceAgentId === "string" ? record.sourceAgentId : bundle.sourceAgentId,
    agentId: typeof record.agentId === "string" ? record.agentId : bundle.manifest.id,
    shortName: typeof record.shortName === "string" ? record.shortName : bundle.manifest.shortName,
    name: typeof record.name === "string" ? record.name : bundle.manifest.name,
    domain: typeof record.domain === "string" ? record.domain : bundle.manifest.domain,
    title: typeof record.title === "string" ? record.title : `${bundle.manifest.shortName} cognitive asset`,
    summary: typeof record.summary === "string" ? record.summary : summarizeBundle(bundle, evolution),
    certified: Boolean(evolution),
    evolution,
    assets: normalizeAssets(record.assets, bundle),
    license: typeof record.license === "string" ? record.license : "commercial-evaluation",
    priceCents: normalizeOptionalInteger(record.priceCents),
    currency: typeof record.currency === "string" ? record.currency : undefined,
    publishedAt: record.publishedAt,
    unpublishedAt: typeof record.unpublishedAt === "string" ? record.unpublishedAt : undefined
  };
}

function normalizeAssets(value: unknown, bundle: AgentBundle): BundleMarketListing["assets"] {
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const num = (key: string, fallback: number): number =>
    typeof record[key] === "number" && Number.isFinite(record[key]) ? record[key] : fallback;
  return {
    memoryChunks: num("memoryChunks", bundle.memoryChunks.length),
    graphEntities: num("graphEntities", bundle.graph.entities.length),
    graphRelations: num("graphRelations", bundle.graph.relations.length),
    evalQuestions: num("evalQuestions", bundle.manifest.evalSuite.length)
  };
}

function normalizeOptionalInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function summarizeBundle(bundle: AgentBundle, evolution: EvolutionCertificate | null): string {
  const stage = evolution ? evolution.stage.toUpperCase() : "UNCERTIFIED";
  return `${bundle.manifest.shortName} (${stage}) for ${bundle.manifest.domain}: ${bundle.memoryChunks.length} memories, ${bundle.graph.entities.length} entities.`;
}
