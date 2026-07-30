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
