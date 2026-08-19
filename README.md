# Evo-Agent

Agent Academy prototype: train cognitive assets, certify real growth with an EVO badge, then expose the certified agent through a commercial `/v1` API and Bundle marketplace.

## Run Locally

```bash
npm install
npm run qa:server
npm run dev:observatory
```

The local API binds to `127.0.0.1:8787` by default.

## Commercial API Flow

1. Certify the agent in Lab (`/lab/agents/:id` → Proof → EVO).
2. Issue a per-agent token from Lab Settings, or with curl:

```bash
curl -s -X POST http://127.0.0.1:8787/api/agents/dw-1/tokens \
  -H "Content-Type: application/json" \
  -d '{"label":"partner-app-prod"}'
```

The plaintext `evo_sk_*` token is returned once. The server stores only a SHA-256 hash.

3. Call the public `/v1` surface:

```bash
curl -s -X POST http://127.0.0.1:8787/v1/agents/dw-1/ask \
  -H "Authorization: Bearer evo_sk_your_token" \
  -H "Content-Type: application/json" \
  -d '{"question":"What are the latest market risks?", "research": false}'
```

## TypeScript SDK

The SDK is exported as `evo-agent/sdk`.

```ts
import { EvoAgentClient } from "evo-agent/sdk";

const client = new EvoAgentClient({
  baseUrl: "http://127.0.0.1:8787",
  token: process.env.EVO_AGENT_TOKEN!
});

const card = await client.getAgentCard("dw-1");
console.log(card.shortName, card.evolution?.stage);

const result = await client.askAgent("dw-1", {
  question: "What changed in Asian markets?",
  research: false
});

console.log(result.knowledgeStatus, result.answer);
```

Handle API errors explicitly:

```ts
import { EvoAgentApiError } from "evo-agent/sdk";

try {
  await client.askAgent("dw-1", { question: "..." });
} catch (error) {
  if (error instanceof EvoAgentApiError && error.status === 403) {
    // token revoked or bound to another agent
  }
}
```

## Bundle Marketplace

Certified assets can be listed from Lab Settings or through the local API:

```bash
curl -s -X POST http://127.0.0.1:8787/api/agents/dw-1/market/publish \
  -H "Content-Type: application/json" \
  -d '{"title":"DW-1 Certified Finance Asset","priceCents":9900,"currency":"USD"}'
```

Marketplace rules:

- By default, only Bundles with an `EvolutionCertificate` can be listed.
- Listing exposes title, summary, assets, license, price, and EVO certificate.
- Download returns the full Bundle; the certificate remains in `manifest.evolution`.
- Unpublish hides the listing and blocks future download, but keeps provenance in the marketplace file.

Useful endpoints:

```text
GET  /api/market/listings
POST /api/agents/:id/market/publish
GET  /api/market/listings/:id/bundle
POST /api/market/listings/:id/unpublish
GET  /v1/openapi.json
```

## Verification

```bash
npm test
npm run build:observatory
```
