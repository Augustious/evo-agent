import assert from "node:assert/strict";
import test from "node:test";

import {
  EvoAgentApiError,
  EvoAgentClient,
  type HttpFetch,
  type HttpResponse
} from "../src/sdk/index.js";

function jsonResponse(status: number, body: unknown): HttpResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    async json() {
      return body;
    },
    async text() {
      return JSON.stringify(body);
    }
  };
}

test("EvoAgentClient asks an agent with bearer auth and trimmed base URL", async () => {
  const calls: Array<{ url: string; init?: Parameters<HttpFetch>[1] }> = [];
  const fetchMock: HttpFetch = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse(200, {
      agentId: "dw-1",
      question: "What changed?",
      knowledgeStatus: "sufficient",
      confidence: 0.9,
      answer: "A lot.",
      knownFromMemory: [],
      knowledgeGaps: [],
      citations: [],
      graphEvidence: [],
      researchPerformed: false,
      generatedAt: "2026-08-19T00:00:00.000Z"
    });
  };

  const client = new EvoAgentClient({
    baseUrl: "http://example.test/",
    token: "evo_sk_token",
    fetch: fetchMock
  });

  const answer = await client.askAgent("dw-1", { question: " What changed? ", research: true });
  assert.equal(answer.agentId, "dw-1");
  assert.equal(calls[0]?.url, "http://example.test/v1/agents/dw-1/ask");
  assert.equal(calls[0]?.init?.method, "POST");
  assert.equal(calls[0]?.init?.headers?.Authorization, "Bearer evo_sk_token");
  assert.equal(calls[0]?.init?.headers?.["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(calls[0]?.init?.body ?? "{}"), {
    question: "What changed?",
    research: true
  });
});

test("EvoAgentClient reads public card and OpenAPI spec", async () => {
  const urls: string[] = [];
  const fetchMock: HttpFetch = async (url, init) => {
    urls.push(`${init?.headers?.Authorization ?? "no-auth"} ${url}`);
    if (url.endsWith("/card")) {
      return jsonResponse(200, {
        agentId: "dw-1",
        shortName: "DW-1",
        name: "Dreamwest-One",
        domain: "finance",
        status: "idle",
        evolution: null,
        assets: { memoryChunks: 1, graphEntities: 2, curriculumDone: 0, curriculumTotal: 0 },
        generatedAt: "2026-08-19T00:00:00.000Z"
      });
    }
    return jsonResponse(200, { openapi: "3.1.0" });
  };

  const client = new EvoAgentClient({ baseUrl: "http://api.test", token: "evo_sk_token", fetch: fetchMock });
  const card = await client.getAgentCard("dw-1");
  const spec = await client.getOpenApiSpec();

  assert.equal(card.shortName, "DW-1");
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(urls[0], "Bearer evo_sk_token http://api.test/v1/agents/dw-1/card");
  assert.equal(urls[1], "no-auth http://api.test/v1/openapi.json");
});

test("EvoAgentClient throws typed API errors", async () => {
  const client = new EvoAgentClient({
    baseUrl: "http://api.test",
    token: "evo_sk_bad",
    fetch: async () => jsonResponse(403, { error: "token revoked" })
  });

  await assert.rejects(
    () => client.getAgentCard("dw-1"),
    (error) => {
      assert.ok(error instanceof EvoAgentApiError);
      assert.equal(error.status, 403);
      assert.equal(error.message, "token revoked");
      assert.deepEqual(error.body, { error: "token revoked" });
      return true;
    }
  );
});

test("EvoAgentClient validates required inputs", () => {
  assert.throws(() => new EvoAgentClient({ baseUrl: "", token: "x", fetch: async () => jsonResponse(200, {}) }));
  assert.throws(() => new EvoAgentClient({ baseUrl: "http://api.test", token: "", fetch: async () => jsonResponse(200, {}) }));

  const client = new EvoAgentClient({
    baseUrl: "http://api.test",
    token: "evo_sk_token",
    fetch: async () => jsonResponse(200, {})
  });
  assert.rejects(() => client.askAgent("dw-1", { question: "   " }), /question is required/);
});
