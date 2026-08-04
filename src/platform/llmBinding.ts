import {
  createLlmClientFromEnv,
  OllamaChatAdapter,
  OpenAiCompatibleChatAdapter,
  type LlmClient
} from "../dw1/llm.js";
import type { AgentLlmBinding } from "./agentRecord.js";

export interface ResolvedLlmClient {
  client: LlmClient;
  provider: AgentLlmBinding["provider"];
  model: string;
}

export interface LlmProbeResult {
  ok: boolean;
  provider: AgentLlmBinding["provider"];
  model: string;
  latencyMs: number;
  preview?: string;
  error?: string;
}

/**
 * Resolve an LLM client from an Agent registry binding.
 * Secrets are never read from the registry — only from env var names.
 */
export function createLlmClientFromBinding(
  binding: AgentLlmBinding | undefined,
  env: NodeJS.ProcessEnv = process.env
): ResolvedLlmClient {
  const provider = binding?.provider ?? "env_default";
  const model =
    binding?.model?.trim() ||
    env.DW1_LLM_MODEL?.trim() ||
    "batiai/gemma4-26b:iq4";

  if (provider === "env_default") {
    return {
      client: createLlmClientFromEnv(env),
      provider,
      model
    };
  }

  if (provider === "ollama") {
    return {
      client: new OllamaChatAdapter({
        baseUrl: binding?.baseUrl || env.OLLAMA_HOST,
        model
      }),
      provider,
      model
    };
  }

  const apiKeyEnv = binding?.apiKeyEnv || "OPENAI_API_KEY";
  return {
    client: new OpenAiCompatibleChatAdapter({
      baseUrl: binding?.baseUrl || env.OPENAI_BASE_URL,
      apiKey: env[apiKeyEnv],
      model
    }),
    provider,
    model
  };
}

/** Short completion probe; never logs API keys. */
export async function probeLlmBinding(
  binding: AgentLlmBinding | undefined,
  env: NodeJS.ProcessEnv = process.env
): Promise<LlmProbeResult> {
  const started = Date.now();
  try {
    const resolved = createLlmClientFromBinding(binding, env);
    const text = await resolved.client.complete({
      messages: [{ role: "user", content: "Reply with exactly: ok" }],
      maxTokens: 16,
      temperature: 0
    });
    const preview = text.trim().slice(0, 80);
    return {
      ok: preview.length > 0,
      provider: resolved.provider,
      model: resolved.model,
      latencyMs: Date.now() - started,
      preview,
      error: preview.length > 0 ? undefined : "empty model response"
    };
  } catch (error) {
    const resolvedProvider = binding?.provider ?? "env_default";
    const model =
      binding?.model?.trim() || env.DW1_LLM_MODEL?.trim() || "batiai/gemma4-26b:iq4";
    return {
      ok: false,
      provider: resolvedProvider,
      model,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}
