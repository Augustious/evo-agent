import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/**
 * Agent API tokens ("调用令牌"): the commercial surface of the academy.
 * Buyers receive a per-agent bearer token; only the sha256 hash is persisted,
 * so the plaintext is shown exactly once at issuance.
 */
export interface ApiTokenRecord {
  /** Internal id, e.g. "tok_01J...". Never the secret itself. */
  id: string;
  /** sha256 hex of the plaintext token. */
  tokenHash: string;
  agentId: string;
  /** Human label, e.g. "partner-app-prod". */
  label: string;
  createdAt: string;
  revokedAt?: string;
  lastUsedAt?: string;
  useCount: number;
}

export interface IssuedApiToken {
  record: ApiTokenRecord;
  /** Plaintext, returned exactly once. Format: evo_sk_<48 hex>. */
  plaintext: string;
}

export type ApiTokenCheck =
  | { ok: true; record: ApiTokenRecord }
  | { ok: false; status: 401 | 403; error: string };

interface TokenFile {
  tokens: ApiTokenRecord[];
}

const TOKEN_PREFIX = "evo_sk_";

export function hashApiToken(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

/** Constant-time-ish hash compare (lengths are fixed, so this is sufficient). */
function hashEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Extract the bearer secret from an Authorization header value. */
export function extractBearerToken(authorization: string | undefined | null): string | null {
  if (!authorization) return null;
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token ? token : null;
}

export class FileApiTokenStore {
  private tokens = new Map<string, ApiTokenRecord>();

  private constructor(private readonly filePath: string) {}

  static async open(filePath: string): Promise<FileApiTokenStore> {
    const store = new FileApiTokenStore(filePath);
    try {
      const raw = await readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as TokenFile;
      for (const token of parsed.tokens ?? []) {
        const normalized = normalizeTokenRecord(token);
        if (normalized) {
          store.tokens.set(normalized.id, normalized);
        }
      }
    } catch {
      // Missing or corrupt file starts empty; first persist() creates it.
    }
    return store;
  }

  async issue(agentId: string, label: string, now = new Date().toISOString()): Promise<IssuedApiToken> {
    const plaintext = `${TOKEN_PREFIX}${randomBytes(24).toString("hex")}`;
    const record: ApiTokenRecord = {
      id: `tok_${randomBytes(8).toString("hex")}`,
      tokenHash: hashApiToken(plaintext),
      agentId,
      label: label.trim() || "default",
      createdAt: now,
      useCount: 0
    };
    this.tokens.set(record.id, record);
    await this.persist();
    return { record, plaintext };
  }

  /** Validate a plaintext bearer token for a specific agent. */
  check(agentId: string, plaintext: string | null): ApiTokenCheck {
    if (!plaintext || !plaintext.startsWith(TOKEN_PREFIX)) {
      return { ok: false, status: 401, error: "missing bearer token" };
    }
    const hash = hashApiToken(plaintext);
    for (const record of this.tokens.values()) {
      if (!hashEquals(record.tokenHash, hash)) continue;
      if (record.revokedAt) {
        return { ok: false, status: 403, error: "token revoked" };
      }
      if (record.agentId !== agentId) {
        return { ok: false, status: 403, error: "token not valid for this agent" };
      }
      return { ok: true, record };
    }
    return { ok: false, status: 401, error: "invalid token" };
  }

  /** Mark a successful use; persists lazily via markUsedAndPersist. */
  markUsed(tokenId: string, now = new Date().toISOString()): void {
    const record = this.tokens.get(tokenId);
    if (!record) return;
    record.lastUsedAt = now;
    record.useCount += 1;
  }

  async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const file: TokenFile = { tokens: [...this.tokens.values()] };
    await writeFile(this.filePath, JSON.stringify(file, null, 2), "utf8");
  }

  async revoke(agentId: string, tokenId: string, now = new Date().toISOString()): Promise<ApiTokenRecord | null> {
    const record = this.tokens.get(tokenId);
    if (!record || record.agentId !== agentId) return null;
    if (!record.revokedAt) {
      record.revokedAt = now;
      await this.persist();
    }
    return record;
  }

  /** Public listing never exposes the hash. */
  listForAgent(agentId: string): Array<Omit<ApiTokenRecord, "tokenHash">> {
    return [...this.tokens.values()]
      .filter((record) => record.agentId === agentId)
      .map(({ tokenHash: _hash, ...rest }) => rest)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

function normalizeTokenRecord(value: unknown): ApiTokenRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.id !== "string" ||
    typeof record.tokenHash !== "string" ||
    typeof record.agentId !== "string" ||
    typeof record.createdAt !== "string"
  ) {
    return null;
  }
  return {
    id: record.id,
    tokenHash: record.tokenHash,
    agentId: record.agentId,
    label: typeof record.label === "string" ? record.label : "default",
    createdAt: record.createdAt,
    revokedAt: typeof record.revokedAt === "string" ? record.revokedAt : undefined,
    lastUsedAt: typeof record.lastUsedAt === "string" ? record.lastUsedAt : undefined,
    useCount: typeof record.useCount === "number" && Number.isFinite(record.useCount) ? record.useCount : 0
  };
}
