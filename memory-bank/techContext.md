# Tech Context

## 当前技术栈（Phase 1 基线）

- 运行环境：Node.js，ESM。
- 语言：TypeScript，启用 `strict`、`noUncheckedIndexedAccess`、`noImplicitOverride`。
- 包管理：npm。
- 测试：Node 内置 `node:test` 与 `node:assert/strict`。
- 运行时依赖：无第三方运行时依赖（核心库）。
- 开发依赖：`typescript`、`@types/node`。

## Phase 2 技术方向

- **观察台 UI（2A 已完成）**：`apps/observatory` — Vite + React + React Router；双表面 `/workspace`（使用）与 `/lab`（成长）。字体 Fraunces + Manrope。
- **观察 API**：`qa:server` 提供 agents / growth / collaboration / autonomy / review-queue / workspace catalog / ask / growth-proof / graph。
- **平台层**：`src/platform/` — Registry、成长快照、协作、自治、审核队列、Judgment Memory、成长证明。
- **图谱后端（2B）**：`Neo4jGraphStore` + File fallback；UI 侧 SVG 知识图谱。
- **向量后端**：FileRagStore + Embedding；ANN 待评估。
- **审核**：规则 + 可选 LLM escalate；`autoReviewMode`（human_only / hybrid / autonomy_preferred）。
- **成长循环（2C）**：`runDw1GrowthCycle`；异步 POST 202 + 轮询。
- 运行时依赖：`neo4j-driver`（启用 Neo4j 时）。
- 命令：`qa:server`、`dev:observatory`、`build:observatory`、`smoke:workspace-ux`、`smoke:dw1-neo4j`。
- 禁止在浏览器端暴露 API Key。

## 项目命令

- `npm run build`：执行 TypeScript 编译。
- `npm test`：先编译，再运行 `dist/tests/**/*.test.js`。
- `npm run smoke:dw1-llm`：使用本地或 OpenAI-compatible LLM 执行 DW-1 结构化来源分析冒烟测试。
- `npm run smoke:dw1-context-optimizer`：验证可选第三方 Context Optimizer；未显式启用时安全跳过，不调用外部模型。
- `npm run smoke:dw1-llm-pipeline`：运行真实搜索 + 本地 LLM 的双通道事实抽取冒烟测试。
- `npm run smoke:dw1-memory`：验证文件型持久化记忆写入、重载和检索。
- `npm run smoke:dw1-memory-qa`：验证记忆优先问答（已知结论 / 缺口 / 学习建议）。
- `npm run smoke:dw1-embeddings`：验证本地 hybrid 检索；设置 `DW1_EMBEDDING_SMOKE_OLLAMA=true` 时额外测 Ollama 释义余弦。
- `npm run smoke:dw1-memory-research`：验证记忆不足时的受控补搜、回写与二次作答。
- `npm run smoke:dw1-memory-research:real`：真实搜索 API 受控补搜冒烟（默认不整页解析）。
- `npm run qa:server`：本机问答 + 观察 API（`127.0.0.1:8787`）；含 `/api/agents`。
- `npm run dev:observatory`：启动 Vite 成长观察台（`127.0.0.1:5173`，proxy `/api`）。
- `npm run build:observatory`：构建观察台生产包。
- `npm run smoke:dw1-graph`：轻量 GraphRAG 冒烟。
- `npm run smoke:dw1-graph-llm`：LLM 图谱增强冒烟；`DW1_GRAPH_LLM_SMOKE=true` 时要求真实 LLM 成功。
- `npm run smoke:dw1-review`：生成静态 HTML 审阅面板到 `data/dw1-review-smoke.html`。
- `npm run smoke:dw1-real`：加载 `.env`/`.env.local`，使用真实搜索 API 和网页解析执行 DW-1 冒烟测试。该命令不会打印 API Key。
- `npm run smoke:dw1-real:batch`：运行 3 个真实财经新闻主题的批量冒烟测试，使用较小 `maxResults` 控制成本。
- `npm run smoke:dw1-real:expanded`：运行 5 个扩展财经主题的低成本真实冒烟测试；脚本限制每场景前 2 条 query、每 query 最多 2 个结果，并隔离单场景超时。可用 `DW1_EXPANDED_SCENARIO_FILTER=<keyword>` 只运行匹配主题。

## 已建立源码结构

- `src/dw1/`：DW-1 核心领域库。
- `src/platform/`：平台观察快照与 Agent 列表适配（Phase 2A）。
- `apps/observatory/`：Vite + React 成长观察台。
- `tests/dw1.test.ts`：DW-1 验收流测试。
- `tests/platform.growthSnapshot.test.ts`：平台成长快照测试。
- `tests/dw1.adapters.test.ts`：真实搜索与网页解析适配器测试，使用 mock fetch。
- `scripts/dw1-real-smoke.mjs`：真实 Tavily/Serper 搜索 + 网页解析 + DW-1 报道闭环冒烟脚本。
- `scripts/dw1-real-batch-smoke.mjs`：三主题真实批量冒烟脚本。
- `scripts/dw1-real-expanded-smoke.mjs`：五主题低成本真实扩展冒烟脚本。
- `scripts/dw1-context-optimizer-smoke.mjs`：第三方 Context Optimizer 可选 provider 冒烟脚本。
- `scripts/dw1-llm-smoke.mjs`：本地 LLM 结构化来源分析冒烟脚本。
- `scripts/dw1-llm-pipeline-smoke.mjs`：真实搜索 + LLM fact extraction 冒烟脚本。
- `scripts/dw1-memory-smoke.mjs`：持久化记忆冒烟脚本。
- `scripts/dw1-memory-qa-smoke.mjs`：记忆优先问答冒烟脚本。
- `scripts/dw1-graph-smoke.mjs`：轻量 GraphRAG 冒烟脚本。
- `scripts/dw1-graph-llm-smoke.mjs`：LLM 图谱增强冒烟脚本。
- `scripts/dw1-review-smoke.mjs`：静态审阅面板冒烟脚本（含 Q&A / 图谱命中）。
- `scripts/dw1-qa-server.mjs`：本机问答 HTTP 服务。
- `dist/`：TypeScript 编译产物，不应作为手写源码维护。

## 当前实现状态

DW-1 当前以可测试核心库形式实现，具备任务规划、来源采集抽象、来源分级、事实抽取、多源核验、持久化记忆、轻量 GraphRAG、记忆优先问答、受控补搜、报道生成和观察快照。

已实现审阅面板入口：

- `buildReviewDashboard()`：汇总任务状态、来源等级、事实抽取通道、冲突/单源/低置信事实、记忆命中、报告版本、可选 Memory Q&A 与 Graph 快照。
- `renderReviewDashboardHtml()`：零依赖静态 HTML 渲染器，使用语义化 HTML、响应式卡片、表格和状态标签。
- 交互能力：关键词搜索、事实通道筛选、质量标记筛选、来源 `<details>` 展开摘要与 URL；前端通过 `data-review-row` 即时过滤。
- Memory Q&A 区：引用筛选、图谱命中筛选、补搜元数据展开；不在浏览器内实时搜索。
- GraphRAG 区：实体/关系计数与 top 列表。
- `assessPageQuality()` / `assessSourcesQuality()`：对解析后的来源正文进行质量评分，标记 `short_text`、`navigation_noise`、`boilerplate_heavy`、`weak_summary`、`podcast_or_audio`、`aggregator_page`。
- `selectSourcesForLlm()`：LLM 选源门禁，跳过播客/聚合页/定义页及低分页；仅当全部被跳过时才回退原排序。
- 来源排序对播客/音频页额外 -16，对聚合页/定义页额外 -14，避免 wire 品牌播客或百科解释页压制市场报道。
- `sourceRank` 已并入页面质量分：`assessPageQuality(source).score / 10`（约 0–10），与信任分、时效分、相关性叠加。
- 页面质量新增 `definition_page`（what is / definition / wiki / glossary 等）。
- 审阅面板 Top Sources 已展示质量分和质量标记。
- 审阅面板已读取 `data/dw1-expanded-smoke-history.json` 并展示交互式 Smoke Trends：过滤条件下拉、最多 2 次运行勾选对比（成功率/平均质量/Delta）、展开场景明细（topic/sources/confidence/quality）。
- 输出样例：`data/dw1-review-smoke.html`。

已实现持久化记忆与轻量向量入口：

- `InMemoryRagStore`：同步内存检索基线；`retrieve(mode=keyword|hybrid|vector)`。
- `FileRagStore`：文件型持久化 RAG store，启动时 `open()` 加载 JSON 文件，运行中复用内存检索，任务后 `persist()` 落盘（含 optional embedding）。
- `ensureEmbeddings()` / `retrieveSemantic()`：按需生成向量并做 hybrid 检索。
- `DeterministicLocalEmbeddingAdapter`：默认离线向量（`DW1_EMBEDDING_PROVIDER=local`）。
- `OllamaEmbeddingAdapter`：默认模型 `nomic-embed-text`（`DW1_EMBEDDING_PROVIDER=ollama`）。
- `answerFromMemory()` / `answerFromMemorySemantic()`：记忆优先问答；可返回 `graphEvidence`。
- `answerWithControlledResearch()`：记忆不足时受控补搜。
- `readSmokeHistory()` / `appendSmokeRun()`：读写 expanded smoke 趋势历史，默认写入 `data/dw1-expanded-smoke-history.json`，用于跨运行对比。
- `data/`：本地持久化记忆目录，已加入 `.gitignore`。

已实现轻量 GraphRAG：

- `InMemoryGraphStore` / `FileGraphStore`：实体与关系持久化。
- `ingestFactsIntoGraph()`：启发式实体/关系抽取；冲突核验写入 `conflicts_with`。
- `ingestFactsIntoGraphWithLlm()`：启发式保底 + LLM 增强；失败 `llm_fallback`。
- 环境开关：`DW1_GRAPH_LLM=true`（qa:server）、`DW1_GRAPH_LLM_SMOKE=true`（smoke 强制真实 LLM）。
- `graphMinScore` 默认 0.25，降低停用词误命中。

已实现 LLM 增强入口：

- `OllamaChatAdapter`：默认连接 `http://127.0.0.1:11434`。
- `OpenAiCompatibleChatAdapter`：支持 `OPENAI_BASE_URL` / `OPENAI_API_KEY`。
- `createLlmClientFromEnv()`：有 OpenAI-compatible 配置时优先使用，否则使用 Ollama。
- `distillSourceForContext()`：本地确定性上下文提炼，优先保留标题、来源、摘要、数字、日期、金融关键词和相关证据句。
- `DeterministicContextOptimizer`：默认上下文优化器，不依赖外部模型。
- `LlmContextOptimizer`：可选第三方大模型上下文优化器，用于先将网页内容压缩成证据包，再传给 DW-1 LLM。
- `createContextOptimizerFromEnv()`：仅当 `DW1_CONTEXT_OPTIMIZER_ENABLED=true` 且配置了 `DW1_CONTEXT_OPTIMIZER_BASE_URL` 时启用外部 optimizer，否则自动回退本地确定性提炼。
- `analyzeSourceWithLlm()`：对单个 `SourceDocument` 生成结构化 `summary`、`keyFacts`、`riskNotes`。
- `extractFactsFromSourceWithLlm()` / `extractFactsFromSourcesWithLlm()`：将 LLM `keyFacts` 转为标准 `ExtractedFact`。
- `combineHeuristicAndLlmFacts()`：合并启发式事实与 LLM 事实，并按 statement 去重。
- `ExtractedFact.extractionMethod`：记录事实来源通道，取值为 `heuristic`、`llm` 或 `llm_fallback`。
- `generateNewsReport()`：支持接收事实列表，在正文中展示启发式/LLM/fallback 统计，并在风险提示中标注 LLM fallback。

本地模型事实：规范名称为 `batiai/gemma4-26b:iq4`。早期 PRD 曾误写 `gamma4`；`.env.example`、默认 LLM adapter 与文档均以 `gemma4` 为准。

已实现第一轮真实数据闭环适配器：

- `TavilySearchAdapter`：通过 `TAVILY_API_KEY` 调用 Tavily Search API。
- `SerperSearchAdapter`：通过 `SERPER_API_KEY` 调用 Serper Search API。
- `createSearchAdapterFromEnv()`：优先读取 `TAVILY_API_KEY`，其次读取 `SERPER_API_KEY`。
- `parseWebPage()`：基于 `fetch` 抓取网页 HTML，抽取标题、发布时间和可读正文。
- `PageParsingSearchAdapter`：包装任意 `SearchAdapter`，为搜索结果补充真实网页正文。
- `.env.example`：记录搜索 API Key 与 Graph LLM 开关配置方式。
- `.env`：本地真实 Key 文件，已被 `.gitignore` 忽略。

## 真实冒烟测试结果

已使用 `TAVILY_API_KEY` 运行 `npm run smoke:dw1-real`：

- Sources collected: 21。
- Facts extracted: 106。
- Verification groups: 105。
- Memory hits for query: 5。
- Conflicts: 1。
- Report confidence: `low`。

结果符合 DW-1 的保守新闻原则：存在冲突和大量单源事实时，不提升为高置信度报道。官方站点正文抽取已从页眉/导航噪声改善为正文开头，例如 Federal Reserve FOMC statement 摘要能从发布日期、标题和声明正文开始。

## 真实批量冒烟测试结果

已使用 `TAVILY_API_KEY` 运行 `npm run smoke:dw1-real:batch`：

- Federal Reserve rate decision impact on Asian equities：sources=12，facts=57，verifications=56，confidence=`medium`，conflicts=0，memoryHits=5。
- China central bank reserve requirement ratio impact on property and banks：sources=9，facts=38，verifications=37，confidence=`medium`，conflicts=0，memoryHits=5。
- Europe energy prices impact on inflation and manufacturing：sources=11，facts=62，verifications=62，confidence=`medium`，conflicts=0，memoryHits=5。

批量抓取已取消 Node fetch listener warning。结果证明真实数据闭环可跨多个财经主题运行。来源排序已加入可信度、关键词相关性、发布时间、历史背景页惩罚、首页惩罚和社交来源降权；Fed 场景 top source 已从历史页/首页/社交帖改善为财经媒体事件页。

## 扩展真实主题冒烟结果

已运行 `npm run smoke:dw1-real:expanded`：

- US dollar / emerging market currencies：经定义页降权与 query override 后，sources=4，facts=24，confidence=`medium`，avgPageQuality=90.0；top source 为 Nasdaq EM FX 市场页，不再是 definition/glossary 页。
- US Treasury yields / global bond markets：sources=3，facts=18，confidence=`medium`，avgPageQuality=100.0。
- Oil prices / inflation and airline stocks：sources=4，facts=20，confidence=`medium`，avgPageQuality=82.5，lowQualitySources=1。
- Geopolitical tensions / gold and safe-haven assets：sources=4，facts=24，confidence=`medium`，avgPageQuality=72.5，lowQualitySources=1。该主题已通过 query override 从超时改善为成功。
- Mega-cap technology earnings / Nasdaq futures：经 query override 后单独冒烟通过，sources=4，facts=19，confidence=`medium`，avgPageQuality=82.5，lowQualitySources=1；top source 为 Nasdaq/科技财报市场页。
- `data/dw1-expanded-smoke-history.json` 当前 stored history runs=3（含全量与 earnings 过滤运行）。

## 本地 LLM 冒烟测试结果

已使用 Ollama 运行 `npm run smoke:dw1-llm`：

- Model: `batiai/gemma4-26b:iq4`。
- Summary successfully returned。
- Key facts: 2。
- Risk notes: 0。

## Context Optimizer Provider 冒烟结果

已运行 `npm run smoke:dw1-context-optimizer`（DeepSeek）：

- Provider: `https://api.deepseek.com`
- Model: `deepseek-v4-flash`
- Latency: ≈455ms
- Deterministic characters: 600
- Optimized characters: 638
- Used external optimizer output: true
- 脚本不打印 API Key；Key 仅存在于被忽略的 `.env`。

## LLM 双通道 Pipeline 冒烟结果

已运行 `npm run smoke:dw1-llm-pipeline`（DeepSeek Optimizer A/B，P1 门禁 + think:false 后）：

- Sources: 9。
- Heuristic facts: 48。
- Top source：`Fed rate cuts could prove to be a boon for Southeast Asian economies`。
- A) Deterministic：LLM latency=1623ms，LLM facts=2（llm=2, fallback=0），combined=49，confidence=`medium`。
- B) DeepSeek Optimizer：LLM latency=1821ms，LLM facts=2（llm=2, fallback=0），combined=49，confidence=`medium`。
- Delta：B 比 A 慢约 198ms；事实质量本轮持平且均无 fallback。

`OllamaChatAdapter` 现默认发送 `think: false`，并在 `content` 为空时回退读取 `message.thinking`。本地 26B 模型在较长网页正文上曾触发 Ollama headers timeout；当前 pipeline 先提炼证据包再交给 DW-1 LLM，限制 `maxTokens`，并强化 JSON 解析与明文恢复。

## 持久化记忆冒烟结果

已运行 `npm run smoke:dw1-memory`：

- File: `data/dw1-memory-smoke.json`。
- Chunks: 2。
- Hits: 2。
- Top hit: `memory-memory-smoke-source`。

## 轻量 GraphRAG / LLM 图谱冒烟结果

- `smoke:dw1-graph`：启发式入库与冲突边写入通过。
- `DW1_GRAPH_LLM_SMOKE=true npm run smoke:dw1-graph-llm`：method=`mixed`，LLM applied entities≈4 / relations≈2。

## 审阅面板冒烟结果

已运行 `npm run smoke:dw1-review`：

- Output: `data/dw1-review-smoke.html`。
- HTML bytes: ≈27341。
- Reports: 1。
- Flagged facts: 1。
- Smoke history runs: 5。
- Memory Q&A research: true；graph hits: 2。
- 已包含审阅筛选、来源详情展开、Smoke Trends、记忆问答、图谱命中与轻量 GraphRAG 区。

## 尚未接入 / 后续待建能力

- 已实现并完成 Tavily 外网冒烟测试。
- 已实现网页正文解析器，并完成针对 Federal Reserve 官方站点的导航、页眉、页脚、`.gov` 横幅和社交链接噪声优化。
- 已接入本地 Ollama LLM adapter，并以实际可用的 `batiai/gemma4-26b:iq4` 完成结构化分析、双通道 pipeline 与图谱抽取冒烟。
- 已接入文件型持久化记忆层与文件图谱；**已实现 Neo4jGraphStore 适配（可选启用，默认 File fallback）**。
- **尚未实现轻量 LLM 审核增强与生产 ANN**（可后续迭代）。
- **已实现可调度 GrowthLoop**（Phase 2C）与 Vite + React 成长观察台（Phase 2A）与规则 Reviewer（Phase 2B）。

这些能力应通过适配器和模块替换接入，避免破坏 DW-1 当前领域类型和测试基线；平台能力上提时保持 `src/dw1/` 为垂直策略实现。
