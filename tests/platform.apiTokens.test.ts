import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  FileApiTokenStore,
  extractBearerToken,
  hashApiToken
} from "../src/platform/apiTokens.js";
import {
  appendApiUsage,
  readApiUsage,
  summarizeApiUsage,
  type ApiUsageEvent
} from "../src/platform/apiUsage.js";

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "evo-tokens-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("issue returns plaintext once and persists only the hash", async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, "api-tokens.json");
    const store = await FileApiTokenStore.open(file);
    const issued = await store.issue("dw-1", "partner-app");

    assert.match(issued.plaintext, /^evo_sk_[0-9a-f]{48}$/);
    assert.equal(issued.record.agentId, "dw-1");
    assert.equal(issued.record.label, "partner-app");
    assert.equal(issued.record.useCount, 0);

    const onDisk = await readFile(file, "utf8");
    assert.ok(!onDisk.includes(issued.plaintext), "plaintext must never be persisted");
    assert.ok(onDisk.includes(hashApiToken(issued.plaintext)), "hash is persisted");
  });
});

test("check enforces agent binding, unknown token, and revocation", async () => {
  await withTempDir(async (dir) => {
    const store = await FileApiTokenStore.open(join(dir, "tokens.json"));
    const issued = await store.issue("dw-1", "app");

    const ok = store.check("dw-1", issued.plaintext);
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.record.id, issued.record.id);

    const wrongAgent = store.check("dw-2", issued.plaintext);
    assert.deepEqual({ ok: wrongAgent.ok, status: wrongAgent.ok ? 0 : wrongAgent.status }, { ok: false, status: 403 });

    const unknown = store.check("dw-1", "evo_sk_000000000000000000000000000000000000000000000000");
    assert.equal(unknown.ok, false);
    if (!unknown.ok) assert.equal(unknown.status, 401);

    const missing = store.check("dw-1", null);
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.status, 401);

    const wrongPrefix = store.check("dw-1", "sk_other_format");
    assert.equal(wrongPrefix.ok, false);

    const revoked = await store.revoke("dw-1", issued.record.id);
    assert.ok(revoked?.revokedAt);
    const afterRevoke = store.check("dw-1", issued.plaintext);
    assert.equal(afterRevoke.ok, false);
    if (!afterRevoke.ok) assert.equal(afterRevoke.status, 403);
  });
});

test("reopen restores records; listForAgent never exposes hashes", async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, "tokens.json");
    const store = await FileApiTokenStore.open(file);
    const a = await store.issue("dw-1", "a", "2026-08-19T00:00:00.000Z");
    await store.issue("dw-1", "b", "2026-08-19T01:00:00.000Z");
    await store.issue("dw-2", "c", "2026-08-19T02:00:00.000Z");

    const reopened = await FileApiTokenStore.open(file);
    const list = reopened.listForAgent("dw-1");
    assert.equal(list.length, 2);
    assert.equal(list[0]?.label, "b", "sorted by createdAt desc");
    for (const item of list) {
      assert.ok(!("tokenHash" in item), "hash must not leak via listing");
    }
    assert.equal(reopened.listForAgent("dw-2").length, 1);

    const stillValid = reopened.check("dw-1", a.plaintext);
    assert.equal(stillValid.ok, true);
  });
});

test("markUsed tracks count and lastUsedAt; revoke of other agent is a no-op", async () => {
  await withTempDir(async (dir) => {
    const store = await FileApiTokenStore.open(join(dir, "tokens.json"));
    const issued = await store.issue("dw-1", "app");
    store.markUsed(issued.record.id, "2026-08-19T00:00:00.000Z");
    store.markUsed(issued.record.id, "2026-08-19T01:00:00.000Z");
    const listed = store.listForAgent("dw-1")[0];
    assert.equal(listed?.useCount, 2);
    assert.equal(listed?.lastUsedAt, "2026-08-19T01:00:00.000Z");

    const noop = await store.revoke("dw-2", issued.record.id);
    assert.equal(noop, null, "cannot revoke a token bound to another agent");
  });
});

test("extractBearerToken parses Authorization header", () => {
  assert.equal(extractBearerToken("Bearer evo_sk_abc"), "evo_sk_abc");
  assert.equal(extractBearerToken("bearer  evo_sk_abc "), "evo_sk_abc");
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken("Basic xyz"), null);
  assert.equal(extractBearerToken("Bearer "), null);
});

test("usage log appends, tolerates corrupt lines, filters by agent, summarizes", async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, "usage.jsonl");
    const event = (over: Partial<ApiUsageEvent>): ApiUsageEvent => ({
      ts: "2026-08-19T00:00:00.000Z",
      tokenId: "tok_a",
      agentId: "dw-1",
      endpoint: "ask",
      ms: 42,
      status: 200,
      ...over
    });
    await appendApiUsage(file, event({}));
    await appendApiUsage(file, event({ tokenId: "tok_b", endpoint: "card", ts: "2026-08-19T02:00:00.000Z" }));
    await appendApiUsage(file, event({ agentId: "dw-2", ts: "2026-08-19T01:00:00.000Z" }));
    await appendApiUsage(file, { not: "an event" } as unknown as ApiUsageEvent);

    const all = await readApiUsage(file);
    assert.equal(all.length, 3, "corrupt line skipped");

    const dw1 = await readApiUsage(file, "dw-1");
    assert.equal(dw1.length, 2);

    const summary = summarizeApiUsage("dw-1", dw1);
    assert.equal(summary.totalCalls, 2);
    assert.deepEqual(summary.byEndpoint, { ask: 1, card: 1 });
    assert.deepEqual(summary.byToken, { tok_a: 1, tok_b: 1 });
    assert.equal(summary.lastCalledAt, "2026-08-19T02:00:00.000Z");

    const empty = await readApiUsage(join(dir, "missing.jsonl"), "dw-1");
    assert.deepEqual(empty, []);
  });
});
