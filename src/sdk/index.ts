export interface EvoAgentClientOptions {
  /** API server base URL, e.g. "https://academy.example.com". */
  baseUrl: string;
  /** Per-agent bearer token, format evo_sk_<48 hex>. */
  token: string;
  /** Optional fetch implementation for tests or custom runtimes. */
  fetch?: HttpFetch;
}

export type HttpFetch = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }
) => Promise<HttpResponse>;

export interface HttpResponse {
  ok: boolean;
  status: number;
  statusText: string;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface AskAgentRequest {
  question: string;
  research?: boolean;
}

export interface AskAgentResponse {
  agentId: string;
  question: string;
  knowledgeStatus: "sufficient" | "partial" | "gap" | string;
  confidence: number | string;
  answer: string;
  knownFromMemory: string[];
  knowledgeGaps: string[];
  citations: Array<Record<string, unknown>>;
  graphEvidence: Array<Record<string, unknown>>;
  researchPerformed: boolean;
  llm?: {
    provider?: string;
    model?: string;
  };
  generatedAt: string;
}

export interface EvolutionEvidence {
  growthRunsCompleted: number;
  factsIngested: number;
  taskDeltaImproved: number;
  citationsDelta: number;
  curriculumDone: number;
  curriculumTotal: number;
}

export interface EvolutionCertificate {
  stage: string;
  certifiedAt: string;
  proofSnapshotId?: string;
  evidence: EvolutionEvidence;
}

export interface AgentCardResponse {
  agentId: string;
  shortName: string;
  name: string;
  domain: string;
  status: "idle" | "learning" | "blocked" | "failed" | string;
  evolution: EvolutionCertificate | null;
  assets: {
    memoryChunks: number;
    graphEntities: number;
    curriculumDone: number;
    curriculumTotal: number;
  };
  generatedAt: string;
}

export class EvoAgentApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown
  ) {
    super(message);
    this.name = "EvoAgentApiError";
  }
}

export class EvoAgentClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchImpl: HttpFetch;

  constructor(options: EvoAgentClientOptions) {
    if (!options.baseUrl.trim()) {
      throw new Error("baseUrl is required");
    }
    if (!options.token.trim()) {
      throw new Error("token is required");
    }
    const defaultFetch = globalThis.fetch as unknown as HttpFetch | undefined;
    if (!options.fetch && !defaultFetch) {
      throw new Error("fetch is not available; pass options.fetch");
    }
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token.trim();
    this.fetchImpl = options.fetch ?? defaultFetch!;
  }

  async askAgent(agentId: string, request: AskAgentRequest): Promise<AskAgentResponse> {
    const question = request.question.trim();
    if (!question) {
      throw new Error("question is required");
    }
    return this.request<AskAgentResponse>(`/v1/agents/${encodeURIComponent(agentId)}/ask`, {
      method: "POST",
      body: JSON.stringify({
        question,
        research: request.research === true
      })
    });
  }

  async getAgentCard(agentId: string): Promise<AgentCardResponse> {
    return this.request<AgentCardResponse>(`/v1/agents/${encodeURIComponent(agentId)}/card`, {
      method: "GET"
    });
  }

  async getOpenApiSpec(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>("/v1/openapi.json", {
      method: "GET",
      auth: false
    });
  }

  private async request<T>(
    path: string,
    options: { method: "GET" | "POST"; body?: string; auth?: boolean }
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json"
    };
    if (options.body) {
      headers["Content-Type"] = "application/json";
    }
    if (options.auth !== false) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: options.method,
      headers,
      body: options.body
    });
    const payload = await parseJsonResponse(response);
    if (!response.ok) {
      throw new EvoAgentApiError(readErrorMessage(payload, response), response.status, payload);
    }
    return payload as T;
  }
}

async function parseJsonResponse(response: HttpResponse): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    const text = await response.text();
    return text ? { error: text } : null;
  }
}

function readErrorMessage(payload: unknown, response: HttpResponse): string {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const maybe = (payload as Record<string, unknown>).error;
    if (typeof maybe === "string" && maybe.trim()) {
      return maybe;
    }
  }
  return response.statusText || `HTTP ${response.status}`;
}
