import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createLlmClientFromBinding } from "../src/platform/llmBinding.js";

describe("llm binding resolver", () => {
  it("resolves ollama binding with explicit model", () => {
    const resolved = createLlmClientFromBinding(
      {
        provider: "ollama",
        model: "batiai/gemma4-26b:iq4",
        baseUrl: "http://127.0.0.1:11434"
      },
      {}
    );
    assert.equal(resolved.provider, "ollama");
    assert.equal(resolved.model, "batiai/gemma4-26b:iq4");
    assert.equal(typeof resolved.client.complete, "function");
  });

  it("falls back to env_default using process env model", () => {
    const resolved = createLlmClientFromBinding(
      { provider: "env_default" },
      { DW1_LLM_MODEL: "test-model", OLLAMA_HOST: "http://127.0.0.1:11434" }
    );
    assert.equal(resolved.provider, "env_default");
    assert.equal(resolved.model, "test-model");
  });
});
