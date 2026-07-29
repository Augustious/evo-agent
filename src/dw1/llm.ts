import type { HttpFetch } from "./http.js";
import { defaultHttpFetch } from "./http.js";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCompletionRequest {
  model?: string;
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
}

export interface LlmClient {
  complete(request: LlmCompletionRequest): Promise<string>;
}

export interface LlmAdapterOptions {
  baseUrl?: string;
  fetcher?: HttpFetch;
  model?: string;
}

export class OllamaChatAdapter implements LlmClient {
  private readonly baseUrl: string;
  private readonly fetcher: HttpFetch;
  private readonly model: string;

  constructor(options: LlmAdapterOptions = {}) {
    this.baseUrl = trimTrailingSlash(options.baseUrl ?? process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434");
    this.fetcher = options.fetcher ?? defaultHttpFetch;
    this.model = options.model ?? process.env.DW1_LLM_MODEL ?? "batiai/gemma4-26b:iq4";
  }

  async complete(request: LlmCompletionRequest): Promise<string> {
    const response = await this.fetcher(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: request.model ?? this.model,
        messages: request.messages,
        stream: false,
        // Gemma-style thinking models may put tokens only in `thinking` unless disabled.
        think: false,
        format: request.json ? "json" : undefined,
        options: {
          num_predict: request.maxTokens ?? 256,
          temperature: request.temperature ?? 0.1
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama chat failed with ${response.status} ${response.statusText}`);
    }

    const payload = asRecord(await response.json());
    const message = asRecord(payload.message);
    const content = asString(message.content).trim();
    if (content.length > 0) {
      return content;
    }

    // Safety net for models that still emit structured text only in `thinking`.
    return asString(message.thinking).trim();
  }
}

export class OpenAiCompatibleChatAdapter implements LlmClient {
  private readonly baseUrl: string;
  private readonly fetcher: HttpFetch;
  private readonly model: string;
  private readonly apiKey?: string;

  constructor(options: LlmAdapterOptions & { apiKey?: string } = {}) {
    this.baseUrl = trimTrailingSlash(options.baseUrl ?? process.env.OPENAI_BASE_URL ?? "http://127.0.0.1:8000/v1");
    this.fetcher = options.fetcher ?? defaultHttpFetch;
    this.model = options.model ?? process.env.DW1_LLM_MODEL ?? "batiai/gemma4-26b:iq4";
    this.apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
  }

  async complete(request: LlmCompletionRequest): Promise<string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const response = await this.fetcher(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: request.model ?? this.model,
        messages: request.messages,
        max_tokens: request.maxTokens ?? 256,
        temperature: request.temperature ?? 0.1,
        response_format: request.json ? { type: "json_object" } : undefined
      })
    });

    if (!response.ok) {
      throw new Error(`OpenAI-compatible chat failed with ${response.status} ${response.statusText}`);
    }

    const payload = asRecord(await response.json());
    const choices = Array.isArray(payload.choices) ? payload.choices.map(asRecord) : [];
    const first = choices[0];
    const message = asRecord(first?.message);
    return asString(message.content);
  }
}

export function createLlmClientFromEnv(env: NodeJS.ProcessEnv = process.env): LlmClient {
  if (env.OPENAI_BASE_URL || env.OPENAI_API_KEY) {
    return new OpenAiCompatibleChatAdapter({
      apiKey: env.OPENAI_API_KEY,
      baseUrl: env.OPENAI_BASE_URL,
      model: env.DW1_LLM_MODEL
    });
  }

  return new OllamaChatAdapter({
    baseUrl: env.OLLAMA_HOST,
    model: env.DW1_LLM_MODEL
  });
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
