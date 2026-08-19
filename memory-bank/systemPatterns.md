# System Patterns

## 阶段架构原则

- **Phase 1（已完成）**：DW-1 作为可测试核心库，能力集中在 `src/dw1/`。
- **Phase 2（进行中）**：以 DW-1 验证成长可观察与更强记忆体，但必须抽出平台边界，避免继续把 UI / Neo4j / 调度写死为「仅 DW-1」。
- **Phase 3+**：Agent Registry + 通用 GrowthLoop，垂直 Agent 只提供领域策略插件。

## 目标平台边界（Phase 2 起预留）

| 边界 | 职责 | 说明 |
|------|------|------|
| `AgentRuntime` | Agent 配置、生命周期、LLM 绑定 | Phase 2 可先接口 + DW-1 适配器 |
| `GrowthLoop` | 可调度学习循环：缺口→任务→探索→入库→指标 | 与财经新闻语义解耦 |
| `MemoryBackend` | `RagStore` + `GraphStore` 组合与命名空间 | File → Neo4j / 向量库可替换 |
| `Reviewer` | 入库前规则 + LLM 质检 | Phase 2 轻量角色，非完整多 Agent |
| `Observatory` | Vite + React 成长观察台 | 读快照/API，不内嵌 API Key |

垂直模块（如 `src/dw1/`）只负责：Persona、任务规划策略、来源策略、事实/报道领域规则。

## DW-1 模块边界（Phase 1 基线，仍有效）

DW-1 当前采用轻量 TypeScript 核心库实现，目录为 `src/dw1/`。模块边界如下：

- `types.ts`：领域类型，包括 `AgentProfile`、`NewsTask`、`SourceDocument`、`ExtractedFact`、`VerificationResult`、`MemoryChunk`、`MemoryAnswer`、`NewsReport`。
- `profile.ts`：DW-1 身份配置、禁止范围、来源策略和系统提示词生成。
- `planner.ts`：将用户输入拆解为事实核验、市场反应、地域背景和报道生成任务。
- `sourcePipeline.ts`：搜索适配器、来源去重、来源分级、摘要和地域标签抽取。
- `factVerification.ts`：事实抽取、实体/数字识别、事实分组、多源核验和冲突检测。
- `memory.ts`：轻量内存 RAG 与文件型持久化；关键词 / hybrid / vector 检索；`ensureEmbeddings` 写入可选向量。
- `embeddings.ts`：EmbeddingClient 与 local/Ollama/OpenAI-compatible 适配器；余弦相似度。
- `memoryQa.ts`：记忆优先问答；`answerFromMemory` / `answerFromMemorySemantic`；可附带 `graphEvidence`；显式标记知识缺口与学习建议。
- `memoryResearch.ts`：记忆不足时的受控补搜；硬限制轮次/查询/结果数，回写记忆后二次作答；可透传 `graph`。
- `graphStore.ts`：`InMemoryGraphStore` / `FileGraphStore`；实体检索与关系列表。
- `graphExtraction.ts`：启发式从事实与核验结果生成实体/关系（含 `conflicts_with` 冲突边）。
- `graphLlmExtraction.ts`：`ingestFactsIntoGraphWithLlm`；启发式保底 + LLM 增强；失败 `llm_fallback`。
- `reviewDashboard.ts`：静态审阅面板；含 Memory Q&A 快照、图谱总览、图谱命中明细（Phase 2 降为导出/调试）。
- `reporting.ts`：基于来源和核验结果生成带引用、置信度和风险提示的新闻报道。
- `observability.ts`：生成任务状态、来源等级、事实数量、冲突数量和低置信度信号快照。
- `http.ts`：封装可注入的 `HttpFetch`，真实运行时使用 `globalThis.fetch`，测试中注入 mock。
- `webSearchAdapters.ts`：Tavily、Serper 真实搜索适配器与环境变量工厂。
- `webPageParser.ts`：网页正文解析器和搜索结果正文增强适配器。
- `index.ts`：公共导出入口。

## DW-1 数据流

1. 用户提交 `NewsTaskInput`。
2. `createNewsTaskPlan()` 生成四类任务。
3. `createSearchAdapterFromEnv()` 可基于 `TAVILY_API_KEY` 或 `SERPER_API_KEY` 创建真实搜索适配器。
4. `PageParsingSearchAdapter` 可包装搜索适配器，为结果补充网页正文。
5. `collectSources()` 通过 `SearchAdapter` 获取候选来源并完成去重、分级和摘要。
6. `extractFactsFromSources()` 抽取结构化事实。
7. `verifyFacts()` 对事实进行多源验证和冲突标记。
8. `InMemoryRagStore.addMany()` / `FileRagStore` 写入来源与事实记忆。
9. `ingestFactsIntoGraph()` / `ingestFactsIntoGraphWithLlm()` 将事实写入轻量图谱（可选 LLM 增强）。
10. `generateNewsReport()` 生成报道。
11. `buildObservationSnapshot()` / `buildReviewDashboard()` 输出审阅面板所需统计（含 graph / memoryQa）。
12. `answerFromMemory()` / `answerFromMemorySemantic()` 可对后续问题做记忆优先问答，并可附带图谱证据。
13. `answerWithControlledResearch()` 在 gap/partial 时按硬限制补搜并回写记忆，再二次作答；充分记忆时跳过搜索。
14. `toReviewMemoryQaSnapshot()` 将问答/补搜/`graphEvidence` 挂入审阅面板 HTML，供离线审阅。
15. `qa:server` 提供本机 HTTP 入口；`DW1_GRAPH_LLM=true` 时用 LLM 增强图谱入库；可导出审阅 HTML。

Phase 2 将在此流之上增加：`GrowthLoop` 调度多轮迭代、`Reviewer` 入库门禁、Observatory 订阅成长指标、`Neo4jGraphStore` 可选后端。

## 设计原则

- 运行时不绑定具体搜索 API，当前已提供 Tavily 与 Serper 适配器，内部爬虫也应实现 `SearchAdapter`。
- HTTP 能力必须可注入，避免测试依赖真实网络。
- 记忆与图谱通过接口抽象；File 后端用于本地/测试，Neo4j 用于 Phase 2 主路径。
- 事实核验采用保守策略：单源为低置信度，数字冲突时显式标记，不自动裁决。
- 图谱冲突边 `conflicts_with` 不可被后续 active 关系覆盖。
- 报道生成不输出投资建议，风险提示始终包含「不构成投资建议」。
- 政体与地域背景作为分析变量，不替代来源证据。
- LLM 增强路径必须有启发式/确定性回退，失败不得阻断主流程。
- 观察台不持有 API Key；密钥留在本机服务端 / 核心库运行时。

## 价值闭环阶段（VC-5～VC-9）

Phase 1–4 能力建设已完成。后续演进按 **价值闭环** 推进，不重开 Phase 编号：

| 阶段 | 边界焦点 |
|------|----------|
| VC-5 | 叙事：Cognitive Asset vs Compute Provider |
| VC-6 | 证明：per-agent `evalSuite` Task Delta（非全局固定题） |
| VC-7 | 定义：Growth Charter — **已落地** |
| VC-8 | 执行：课程驱动 GrowthLoop + BYO LLM — **已落地** |
| VC-9 | 消费：Agent Bundle + 跨模型资产保留 — **已落地** |

### Agent Bundle（VC-9）

- `kind: evo-agent-bundle`：manifest（含 charter/llm 绑定元数据 + **evolution 证书**）+ memoryChunks + graph + optional proof
- **不含**模型权重；`apiKeyEnv` 仅为环境变量名
- 跨模型验收：同一记忆问答在切换 compute binding 后 status/citations 应保持

### 进化认证（Evolution Certificate）

- 模块：`src/platform/evolution.ts`；证书存于 `AgentRecord.evolution`（徽章制，**永不改 id/shortName**）。
- 发证门槛（三条件 AND，且证据须新于上次认证）：completed run 有事实入库 / Task Delta ≥1 题改善 / 课程 done ≥ max(1, ⌈1/3⌉)。
- 阶段递增 `evo-1 → evo-2`：每阶段要求新训练 + 新证明快照，防止一次训练反复领证。
- API：`GET /api/agents/:id/evolution` 预览资格；`POST .../evolution/certify` 200 发证 / 409 返回中文未达标原因。
- 证书随 Bundle manifest 导出并在导入时保留 = 资产 provenance（Q2 商业化基础）。

### 公开 API 产品化（/v1，Q2）

- **双面分离**：`/api/*` = 本地管理面（无鉴权，绑 127.0.0.1）；`/v1/*` = 商业化计费面（Bearer 鉴权 + 计量）。
- **Token**：`src/platform/apiTokens.ts` — per-agent 令牌 `evo_sk_<48hex>`，**只存 SHA-256**（明文签发时返回一次）；可吊销；`useCount/lastUsedAt` 随调用更新。
- **管理端点**：`POST/GET /api/agents/:id/tokens`、`POST .../tokens/:tokenId/revoke`、`GET /api/agents/:id/usage`。
- **计费面端点**：`POST /v1/agents/:id/ask`（精简载荷，剥离运维字段）、`GET /v1/agents/:id/card`（公开名片含 EVO 证书，免计量）、`GET /v1/openapi.json`（免鉴权）。
- **错误语义**：401 无/坏 token · 403 吊销或跨 agent · 404 agent 不存在 · 405 方法不符。
- **计量**：`src/platform/apiUsage.ts` — `data/agents/api-usage.jsonl` 追加日志为唯一事实源，读取时聚合（byEndpoint/byToken/lastCalledAt）。
- **OpenAPI**：TS 单源 `openapiSpec.ts`（零新依赖）；`openapi/evo-agent-v1.yaml` 为阅读版，以运行时 JSON 为准。

### TS SDK 与 Bundle 证书分发市场（Q2-B/C）

- **SDK 入口**：`src/sdk/index.ts`，包导出 `evo-agent/sdk`；`EvoAgentClient({ baseUrl, token, fetch? })` 封装 `askAgent` / `getAgentCard` / `getOpenApiSpec`。
- **SDK 错误语义**：非 2xx 抛 `EvoAgentApiError(status, body)`，调用方可按 401/403/404 做产品化处理；SDK 不持有管理面能力，只调用 `/v1`。
- **Package exports**：`.` 保持 DW-1 入口，`./platform` 导出平台模块，`./sdk` 导出商业调用 SDK；保留 `typesVersions` 便于 TS 解析。
- **Market 模块**：`src/platform/bundleMarket.ts`；`FileBundleMarketStore` 将 listing + bundle 存入 `data/agents/bundle-market.json`。
- **上架规则**：默认 `requireCertified=true`，无 `EvolutionCertificate` 的 Bundle 返回 409；仅内部评估可显式放宽为 uncertified listing。
- **Market API**：`GET /api/market/listings`、`POST /api/agents/:id/market/publish`、`GET /api/market/listings/:id/bundle`、`POST /api/market/listings/:id/unpublish`。
- **分发语义**：listing 暴露 title/summary/domain/assets/evolution/license/price；下载端返回完整 Bundle，证书随 manifest 保留；撤架不删除 provenance，但撤架后不可下载。

### 课程驱动成长（VC-8）

- `planLearningTasks`：pending curriculum → 任务；否则 `news_research` / `general_research` fallback
- Growth run 记录 `learningPlan` 与 round.`curriculumItemId`
- 成功入库后 `advanceCurriculumAfterRun` 更新 Charter 进度
- BYO：`probeLlmBinding` + per-agent `llm` 绑定（密钥仅 env 名）

### Growth Charter（VC-7）

- 模块：`src/platform/growthCharter.ts`（`compileGrowthCharter` / `confirmGrowthCharter`）
- 持久化：`AgentRecord.charter`；与 `evalSuite` / `learningGoals` 同步
- API：`POST /api/agents/charter/draft` → 审阅；`POST /api/agents` 带 `charter` 时必须 `charterConfirmed=true`
- UI：创建两步向导（定义 → 确认宪章）；Lab 详情「设置」Tab 展示价值目标 / 课程 / 验收题
- 旧 registry 无 charter 时 `hydrate` 从 domain/goals/evalSuite 编译 legacy charter

### Observatory Lab IA（Design System）

- 真相源：`memory-bank/designSystem.md`；角色：`.cursor/rules/roles_designer.mdc`
- `/lab`：主列 Agent 名册 + 侧栏编排（协作 / 自治 / 审核互斥 Tab）；协作结果默认折叠
- `/lab/agents/:id`：概览（身份/资产规模）+ Tab（证明 / 知识 / 培养 / 设置）
- Workspace = 使用资产；Lab = 培养 / 证明 / 编排 — 不得混面

## 资产与算力边界（VC-5）

| 层 | 存什么 | 不存什么 |
|----|--------|----------|
| **Compute** | 用户本地/云模型 endpoint 绑定（provider/model/baseUrl/apiKeyEnv） | 模型权重文件、明文 API Key |
| **Asset** | `memoryFile` / `graphFile` / `growthRunsFile` / growth-proof /（VC-7+）Charter | 用户 Ollama 模型目录 |
| **Runtime** | 本机 `qa:server` 编排学习与问答 | 浏览器端密钥 |

成长 = Asset 增量；换模型不应要求重训 Asset（VC-9 核心验收实验）。

## 后续演进点

- Phase 2A–2C / Phase 3 / Phase 4 主路径 — **已完成**。
- 产品双表面 Workspace / Growth Lab + 成长证明 + 知识/成长图谱可视化 — **已完成**。
- **VC-5～VC-9 价值闭环 — 已完成**（见 `activeContext.md`）。
- 继续增强正文抽取、来源排序权重与跨站点样本集。
- Workspace「写一版」报道 CTA；协作合成可接 LLM 摘要。
- 每 Agent Neo4j 命名空间与 ANN 向量库仍属后续（不阻塞价值闭环）。
