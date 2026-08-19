/**
 * OpenAPI 3.1 contract for the public /v1 commercial surface.
 * Single source of truth in TS (zero new deps); served at GET /v1/openapi.json.
 */
export function buildOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: "3.1.0",
    info: {
      title: "Evo-Agent Public API",
      version: "1.0.0",
      description:
        "商业化调用面：调用已认证 Agent 的认知资产。鉴权使用 per-agent Bearer token（evo_sk_*），" +
        "由平台方通过管理端点签发。每个 token 绑定单一 Agent，可吊销、按调用计量。",
      "x-product": "Agent Academy — sell access to certified cognitive assets, not compute."
    },
    servers: [{ url: "http://127.0.0.1:8787", description: "Local academy instance" }],
    security: [{ bearerAuth: [] }],
    paths: {
      "/v1/agents/{agentId}/ask": {
        post: {
          operationId: "askAgent",
          summary: "Ask a certified agent",
          description:
            "商业化问答。返回精简载荷（answer/confidence/citations/graphEvidence），不含内部运维字段。每次成功调用计入计量日志。",
          parameters: [{ $ref: "#/components/parameters/agentId" }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AskRequest" },
                examples: {
                  simple: { value: { question: "英伟达最近财报的核心风险是什么？" } },
                  withResearch: { value: { question: "本周美联储决议影响？", research: true } }
                }
              }
            }
          },
          responses: {
            "200": {
              description: "回答成功",
              content: { "application/json": { schema: { $ref: "#/components/schemas/AskResponse" } } }
            },
            "400": { $ref: "#/components/responses/BadRequest" },
            "401": { $ref: "#/components/responses/Unauthorized" },
            "403": { $ref: "#/components/responses/Forbidden" },
            "404": { $ref: "#/components/responses/NotFound" },
            "503": { $ref: "#/components/responses/ResearchUnavailable" }
          }
        }
      },
      "/v1/agents/{agentId}/card": {
        get: {
          operationId: "getAgentCard",
          summary: "Public agent card with evolution certificate",
          description:
            "调用方自检「我调的是谁、是否通过真实训练认证」。免计量，但仍需有效 token。",
          parameters: [{ $ref: "#/components/parameters/agentId" }],
          responses: {
            "200": {
              description: "名片",
              content: { "application/json": { schema: { $ref: "#/components/schemas/AgentCardResponse" } } }
            },
            "401": { $ref: "#/components/responses/Unauthorized" },
            "403": { $ref: "#/components/responses/Forbidden" },
            "404": { $ref: "#/components/responses/NotFound" }
          }
        }
      },
      "/v1/openapi.json": {
        get: {
          operationId: "getOpenApiSpec",
          summary: "This document",
          security: [],
          responses: { "200": { description: "OpenAPI 3.1 JSON" } }
        }
      }
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Per-agent token issued by the platform, format `evo_sk_<48 hex>`."
        }
      },
      parameters: {
        agentId: {
          name: "agentId",
          in: "path",
          required: true,
          schema: { type: "string" },
          description: "Agent id, e.g. `dw1`."
        }
      },
      schemas: {
        AskRequest: {
          type: "object",
          required: ["question"],
          properties: {
            question: { type: "string", minLength: 1 },
            research: {
              type: "boolean",
              default: false,
              description: "true 时执行受控检索增强（需平台配置搜索密钥）。"
            }
          },
          additionalProperties: false
        },
        AskResponse: {
          type: "object",
          required: ["agentId", "question", "knowledgeStatus", "confidence", "answer", "citations", "generatedAt"],
          properties: {
            agentId: { type: "string" },
            question: { type: "string" },
            knowledgeStatus: { type: "string", enum: ["sufficient", "partial", "gap"] },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            answer: { type: "string" },
            knownFromMemory: { type: "array", items: { type: "string" } },
            knowledgeGaps: { type: "array", items: { type: "string" } },
            citations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  url: { type: "string" },
                  detail: { type: "string" }
                }
              }
            },
            graphEvidence: { type: "array", items: { type: "object" } },
            researchPerformed: { type: "boolean" },
            llm: {
              type: "object",
              properties: { provider: { type: "string" }, model: { type: "string" } },
              description: "实际算力绑定（BYO LLM 元信息，供调用方审计）。"
            },
            generatedAt: { type: "string", format: "date-time" }
          }
        },
        AgentCardResponse: {
          type: "object",
          required: ["agentId", "shortName", "name", "status"],
          properties: {
            agentId: { type: "string" },
            shortName: { type: "string" },
            name: { type: "string" },
            domain: { type: "string" },
            status: { type: "string", enum: ["idle", "learning", "blocked", "failed"] },
            evolution: {
              type: ["object", "null"],
              description: "EVO 阶段证书；null = 尚未通过真实训练认证。",
              properties: {
                stage: { type: "string", example: "evo-1" },
                certifiedAt: { type: "string", format: "date-time" },
                proofSnapshotId: { type: "string" },
                evidence: {
                  type: "object",
                  properties: {
                    growthRunsCompleted: { type: "integer" },
                    factsIngested: { type: "integer" },
                    taskDeltaImproved: { type: "integer" },
                    citationsDelta: { type: "integer" },
                    curriculumDone: { type: "integer" },
                    curriculumTotal: { type: "integer" }
                  }
                }
              }
            },
            assets: {
              type: "object",
              properties: {
                memoryChunks: { type: "integer" },
                graphEntities: { type: "integer" },
                curriculumDone: { type: "integer" },
                curriculumTotal: { type: "integer" }
              }
            },
            generatedAt: { type: "string", format: "date-time" }
          }
        },
        Error: {
          type: "object",
          required: ["error"],
          properties: { error: { type: "string" } }
        }
      },
      responses: {
        BadRequest: {
          description: "参数错误",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
        },
        Unauthorized: {
          description: "缺失或无效 token",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
        },
        Forbidden: {
          description: "token 已吊销或不属于该 Agent",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
        },
        NotFound: {
          description: "Agent 不存在",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
        },
        ResearchUnavailable: {
          description: "请求了受控检索但平台未配置搜索密钥",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
        }
      }
    }
  };
}
