# System Patterns

## DW-1 模块边界

DW-1 当前采用轻量 TypeScript 核心库实现，目录为 `src/dw1/`。模块边界如下：

- `types.ts`：领域类型，包括 `AgentProfile`、`NewsTask`、`SourceDocument`、`ExtractedFact`、`VerificationResult`、`MemoryChunk`、`MemoryAnswer`、`NewsReport`。
- `profile.ts`：DW-1 身份配置、禁止范围、来源策略和系统提示词生成。
- `planner.ts`：将用户输入拆解为事实核验、市场反应、地域背景和报道生成任务。
- `sourcePipeline.ts`：搜索适配器、来源去重、来源分级、摘要和地域标签抽取。
- `factVerification.ts`：事实抽取、实体/数字识别、事实分组、多源核验和冲突检测。
- `memory.ts`：轻量内存 RAG 与文件型持久化；关键词 / hybrid / vector 检索；`ensureEmbeddings` 写入可选向量。
- `embeddings.ts`：EmbeddingClient 与 local/Ollama/OpenAI-compatible 适配器；余弦相似度。
- `memoryQa.ts`：记忆优先问答；`answerFromMemory` / `answerFromMemorySemantic`；显式标记知识缺口与学习建议。
- `memoryResearch.ts`：记忆不足时的受控补搜；硬限制轮次/查询/结果数，回写记忆后二次作答。
- `graphStore.ts`：内存/文件图谱存储与实体检索。
- `graphExtraction.ts`：从事实与核验结果生成实体/关系候选（含冲突边）。
- `graphLlmExtraction.ts`：LLM 增强实体/关系抽取，失败回退启发式。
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
9. `generateNewsReport()` 生成报道。
10. `buildObservationSnapshot()` / `buildReviewDashboard()` 输出审阅面板所需统计。
11. `answerFromMemory()` / `answerFromMemorySemantic()` 可对后续问题做记忆优先问答：先（混合）检索记忆，再输出已知结论、缺口和建议学习查询。
12. `answerWithControlledResearch()` 在 gap/partial 时按硬限制补搜并回写记忆，再二次作答；充分记忆时跳过搜索。
13. `toReviewMemoryQaSnapshot()` 将问答/补搜结果挂入审阅面板 HTML，供离线审阅。
14. `qa:server` 提供本机 HTTP 入口调用记忆问答/受控补搜；搜索 Key 仅存在于服务端环境。
15. `qa:server` 可导出审阅 HTML，并把补搜事实写入轻量 GraphRAG。

## 设计原则

- 运行时不绑定具体搜索 API，当前已提供 Tavily 与 Serper 适配器，内部爬虫也应实现 `SearchAdapter`。
- HTTP 能力必须可注入，避免测试依赖真实网络。
- MVP 使用内存 RAG，后续可替换为向量数据库，公共输入输出结构保持稳定。
- 事实核验采用保守策略：单源为低置信度，数字冲突时显式标记，不自动裁决。
- 报道生成不输出投资建议，风险提示始终包含“不构成投资建议”。
- 政体与地域背景作为分析变量，不替代来源证据。

## 后续演进点

- 将 `InMemoryRagStore` 替换或扩展为向量数据库。
- 使用真实 API Key 对搜索和网页解析做外网冒烟测试。
- 针对复杂新闻站点补充更强的正文抽取策略。
- 本地 LLM 已接入 `batiai/gemma4-26b:iq4`；继续用 LLM 通道增强事实抽取与报道，并保留启发式 fallback。
- 在 GraphRAG 阶段为 `Entity` 与 `Relation` 引入图存储。
- 在多 Agent 阶段加入审核 Agent，专门处理来源质量和冲突事实。
