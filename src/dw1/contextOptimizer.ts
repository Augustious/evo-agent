import { distillSourceForContext, type ContextDistillationOptions } from "./contextDistillation.js";
import type { LlmClient } from "./llm.js";
import { OpenAiCompatibleChatAdapter } from "./llm.js";
import type { SourceDocument } from "./types.js";

export interface ContextOptimizer {
  optimize(source: SourceDocument, options?: ContextDistillationOptions): Promise<string>;
}

export class DeterministicContextOptimizer implements ContextOptimizer {
  async optimize(source: SourceDocument, options: ContextDistillationOptions = {}): Promise<string> {
    return distillSourceForContext(source, options);
  }
}

export class LlmContextOptimizer implements ContextOptimizer {
  constructor(private readonly client: LlmClient) {}

  async optimize(source: SourceDocument, options: ContextDistillationOptions = {}): Promise<string> {
    const deterministicContext = distillSourceForContext(source, {
      ...options,
      maxCharacters: Math.max(options.maxCharacters ?? 1_400, 1_400)
    });

    try {
      const optimized = await this.client.complete({
        json: false,
        maxTokens: 420,
        temperature: 0,
        messages: [
          {
            role: "system",
            content:
              "You are a context optimization model for financial news analysis. Compress the input into a concise evidence packet. Keep dates, numbers, named entities, causal claims, source caveats, and contradictions. Do not add facts."
          },
          {
            role: "user",
            content: deterministicContext
          }
        ]
      });
      const normalized = optimized.replace(/\s+/g, " ").trim();
      if (normalized.length < 80) {
        return deterministicContext;
      }

      return normalized.length > (options.maxCharacters ?? 1_400)
        ? `${normalized.slice(0, (options.maxCharacters ?? 1_400) - 1)}…`
        : normalized;
    } catch {
      return deterministicContext;
    }
  }
}

export function createContextOptimizerFromEnv(env: NodeJS.ProcessEnv = process.env): ContextOptimizer {
  if (env.DW1_CONTEXT_OPTIMIZER_ENABLED !== "true") {
    return new DeterministicContextOptimizer();
  }

  if (!env.DW1_CONTEXT_OPTIMIZER_BASE_URL) {
    return new DeterministicContextOptimizer();
  }

  return new LlmContextOptimizer(
    new OpenAiCompatibleChatAdapter({
      apiKey: env.DW1_CONTEXT_OPTIMIZER_API_KEY,
      baseUrl: env.DW1_CONTEXT_OPTIMIZER_BASE_URL,
      model: env.DW1_CONTEXT_OPTIMIZER_MODEL
    })
  );
}
