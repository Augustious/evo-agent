# Progress

## 2026-07-28

### 已完成

- 阅读 `evo-agent.md` 原始 PRD。
- 完善 `memory-bank/projectBrief.md`，将项目愿景细化为可执行需求基线。
- 明确 MVP 范围：单 Agent 学习闭环优先，不提前实现完整多 Agent 与复杂 GraphRAG。
- 补充用户场景、功能需求、非功能需求、验收标准、风险应对和待澄清问题。
- 更新 `memory-bank/activeContext.md`，记录本次分析依据与范围决策。
- 创建 npm + TypeScript 项目基线。
- 实现 Dreamwest-One（DW-1）经济金融新闻专家核心库。
- 实现 DW-1 任务规划、来源采集抽象、来源分级、事实抽取、多源核验、内存 RAG、报道生成和观察快照。
- 补齐 `memory-bank/productContext.md`、`memory-bank/systemPatterns.md`、`memory-bank/techContext.md`。
- 添加 `tests/dw1.test.ts`，覆盖 DW-1 验收流。
- 运行 `npm test` 通过。
- 实现 `TavilySearchAdapter`、`SerperSearchAdapter` 和 `createSearchAdapterFromEnv()`。
- 实现 `parseWebPage()` 与 `PageParsingSearchAdapter`，支持真实网页正文解析与搜索结果正文增强。
- 添加 `.env.example`，记录 `TAVILY_API_KEY` 与 `SERPER_API_KEY` 配置。
- 添加 `tests/dw1.adapters.test.ts`，使用 mock fetch 验证真实搜索和网页解析适配器。
- 再次运行 `npm test` 通过，当前共 7 个测试通过。
- 添加 `scripts/dw1-real-smoke.mjs` 和 `smoke:dw1-real` 命令。
- 将误放在 `.env.example` 的真实 Key 迁移到被忽略的 `.env`，并恢复 `.env.example` 为占位模板。
- 使用 `TAVILY_API_KEY` 完成真实外网冒烟测试。
- 根据真实结果修正来源分级：社交/视频平台优先降级为 `social`，来源等级主要依据域名和来源机构，不再因标题/摘要中出现 Fed 等词汇提升等级。
- 清理 Tavily raw content 中的 Markdown 图片/链接噪声。
- 优化官方站点正文抽取：优先选择 `article`、`main`、`role=main`、`id/class=content` 等主体区域，剔除 header/nav/footer/aside 以及 class/id 中带 footer、header、nav、social、share、banner、breadcrumb、connect 等噪声块。
- 对 noisy provider raw content 触发网页重抓，避免直接使用 Tavily 中包含导航噪声的 `raw_content`。
- 清理 `.gov` 横幅、官方社交链接、HTML 数字实体等样板噪声。
- 添加 `scripts/dw1-real-batch-smoke.mjs` 和 `smoke:dw1-real:batch` 命令，覆盖 3 个真实财经新闻主题。
- 优化来源排序，综合来源可信度和任务关键词相关性，而不是只按来源等级排序。
- 进一步加入 latest 任务的时效性评分、历史/档案页惩罚、根路径首页惩罚和社交来源硬性降权。
- 批量冒烟结果：3 个主题均采集到来源、抽取事实、生成核验组和记忆命中，报告置信度均为 `medium`。
- Fed 场景 top source 已从历史页/首页/社交帖改善为财经媒体事件页。
- 修复批量抓取过程中的 Node fetch listener warning。
- 探测本地 LLM 服务：Ollama 可达，OpenAI-compatible/LM Studio 常见端口不可达。
- 发现 PRD 模型名与本地实际模型名不一致：PRD 为 `batiai/gamma4-26b:iq4`，实际可用为 `batiai/gemma4-26b:iq4`。
- 实现 Ollama 与 OpenAI-compatible LLM 适配器。
- 实现 `analyzeSourceWithLlm()`，支持对来源进行结构化摘要、关键事实和风险提示分析。
- 添加 `scripts/dw1-llm-smoke.mjs` 和 `smoke:dw1-llm` 命令。
- 使用本地 `batiai/gemma4-26b:iq4` 完成真实 LLM 冒烟测试，返回摘要和 2 条关键事实。
- 实现 LLM fact extraction，将 LLM keyFacts 转换为标准 `ExtractedFact`。
- 实现启发式事实与 LLM 事实去重合并。
- 添加 `scripts/dw1-llm-pipeline-smoke.mjs` 和 `smoke:dw1-llm-pipeline` 命令。
- 真实搜索 + LLM pipeline 冒烟通过：8 个来源、43 条启发式事实、1 条 LLM fact、44 条合并事实、44 个核验组。
- 为本地 26B 模型增加 `maxTokens` 限制，并将 pipeline LLM 输入压缩为标题、摘要和前 500 字正文，避免长上下文超时。
- 当 LLM 输出不可解析时，fallback 到来源摘要生成可追溯事实，避免主流程中断。
- 实现 Context Optimizer：默认本地确定性提炼，支持可选第三方大模型辅助提炼，再将精简证据包传入 DW-1 LLM。
- 添加 `DW1_CONTEXT_OPTIMIZER_ENABLED`、`DW1_CONTEXT_OPTIMIZER_MODEL`、`DW1_CONTEXT_OPTIMIZER_BASE_URL`、`DW1_CONTEXT_OPTIMIZER_API_KEY` 配置占位。
- 真实 pipeline 冒烟在 Context Optimizer 接入后通过，保持 8 个来源、43 条启发式事实、1 条 LLM fact、44 条合并事实、44 个核验组。
- 为 `ExtractedFact` 增加 `extractionMethod`，标记 `heuristic`、`llm` 和 `llm_fallback`。
- 报道生成已展示事实抽取通道统计，并对 LLM fallback 事实加入风险提示。
- 真实 pipeline 报告生成通过：报告置信度 `medium`，风险提示 3 条。
- 实现 `FileRagStore`，支持文件型持久化记忆加载、落盘和检索。
- 添加 `data/` 到 `.gitignore`，避免本地记忆文件误提交。
- 添加 `scripts/dw1-memory-smoke.mjs` 和 `smoke:dw1-memory` 命令。
- 持久化记忆冒烟通过：2 个 chunk、2 个检索命中。
- 实现 `buildReviewDashboard()`，汇总任务、来源、事实通道、冲突、单源、低置信、记忆命中和报道版本。
- 实现 `renderReviewDashboardHtml()`，生成零依赖静态 HTML 审阅面板。
- 添加 `scripts/dw1-review-smoke.mjs` 和 `smoke:dw1-review` 命令，输出 `data/dw1-review-smoke.html`。
- 实现 `assessPageQuality()` 和 `assessSourcesQuality()`，自动识别短正文、导航噪声、样板文本和弱摘要。
- 审阅面板 Top Sources 已展示页面质量分和质量标记。
- 审阅面板冒烟通过：HTML 4030 bytes、1 个 report、1 个 flagged fact。
- 添加 `expandedRealSmokeScenarios`，覆盖外汇、债券、大宗商品、地缘避险和科技财报五类主题。
- 添加 `scripts/dw1-real-expanded-smoke.mjs` 和 `smoke:dw1-real:expanded` 命令。
- 扩展真实冒烟已加入请求超时、场景超时和单场景失败隔离，避免个别网页拖住整轮验证。
- 为扩展场景增加可选 `queries` 覆盖，并支持 `DW1_EXPANDED_SCENARIO_FILTER` 只运行匹配主题。
- 优化地缘避险主题查询后，单独地缘场景真实冒烟通过：sources=4，facts=24，confidence=`medium`，avgPageQuality=72.5。
- 扩展真实冒烟通过：5 个主题全部成功采集来源并生成中等置信度报告。
- 实现 `readSmokeHistory()` 和 `appendSmokeRun()`，支持 expanded smoke 历史记录追加和保留最近 N 次运行。
- expanded smoke 已将运行摘要写入 `data/dw1-expanded-smoke-history.json`，最近一次地缘过滤运行 stored history runs=1。
- 审阅面板已接入 Smoke Trends，展示最近运行的时间、过滤条件、成功场景数和平均质量分。
- 审阅面板趋势冒烟通过：HTML 4282 bytes、1 个 report、1 个 flagged fact、1 条 smoke history run。
- 添加 `scripts/dw1-context-optimizer-smoke.mjs` 和 `smoke:dw1-context-optimizer` 命令。
- Context Optimizer provider 冒烟在未显式启用第三方模型时安全跳过，未调用外部模型或打印 Key。
- 当前 `npm test` 通过，38 个测试全绿。
- 将静态审阅面板升级为低风险交互版：关键词搜索、事实通道筛选、质量标记筛选、来源 `<details>` 展开。
- 审阅面板交互冒烟通过：HTML 7428 bytes、1 个 report、1 个 flagged fact、1 条 smoke history run。
- 当前仍保持零依赖静态 HTML，先验证交互信息架构，再决定是否引入 React/Shadcn。
- 已配置 DeepSeek 作为第三方 Context Optimizer：`deepseek-v4-flash` + `https://api.deepseek.com`（Key 仅存于被忽略的 `.env`）。
- DeepSeek provider 冒烟通过：latency≈455ms，Used external optimizer output=true，未打印 API Key。
- Context Optimizer smoke 已记录 latency、deterministic/optimized 字符数、压缩比与是否使用外部输出。
- `smoke:dw1-llm-pipeline` 已升级为 A/B 对比：同一批来源分别走确定性提炼与 DeepSeek Optimizer。
- 真实 A/B 结果：sources=9，heuristic=48；A latency=7762ms / B latency=4243ms（DeepSeek 快约 3.5s）；两侧均为 1 条 LLM fallback 事实，combined=48，confidence=`medium`。说明 DeepSeek 显著降低 LLM 通道延迟，但本轮 top source 为播客页，结构化事实质量仍受来源噪声限制。
- 已实现 P1 来源质量门禁：`podcast_or_audio` / `aggregator_page` 质量标记；排序对播客 -16、聚合页 -14；LLM 选源跳过低质量页（有替代时）。
- 门禁后重跑 pipeline：top source 已从 Podtail 播客变为文章《Fed rate cuts could prove to be a boon for Southeast Asian economies》。
- 攻坚 keyFacts：根因是 Gemma thinking 模型把输出放进 `thinking`、`content` 为空。Ollama adapter 已设 `think:false`，并在 content 为空时回退读取 thinking。
- 修复后再跑 pipeline：A/B 均为 `llm=2 fallback=0`，latency≈1.6–1.8s，combined=49，confidence=`medium`。DeepSeek 本轮不再显著更快（+198ms），因为本地关闭 thinking 后本身已很快。
- Smoke Trends 已升级为交互对比：过滤条件下拉、最多双运行勾选对比（成功率/平均质量/Delta）、展开查看场景明细。
- 已再跑 expanded smoke：history runs=2；5 场景中 4 成功、科技财报场景超时；审阅面板已刷新（HTML 13790 bytes，Smoke history runs: 2），可做真实双运行对比。
- P2 已完成：`sourceRank` 并入 `assessPageQuality().score / 10`，高质量正文可压过同主题薄页/噪声页。
- 科技财报场景已加 query override；单独过滤冒烟通过：sources=4，facts=19，confidence=`medium`，avgPageQuality=82.5。
- 全量 expanded smoke 5/5 成功：全部 confidence=`medium`；科技财报未再超时。
- React/Shadcn 评估结论：暂缓；先继续打磨静态审阅面板与来源质量。
- 定义页降权已落地：`definition_page` 标记、排序 -14、LLM 选源跳过；外汇场景 query override 后 top source 变为 Nasdaq EM FX 市场页（不再是 definition 页）；history runs=5。
- 当前 `npm test` 通过，49 个测试全绿。

## 2026-07-29

### 已完成

- 完成 P0 记忆优先问答：新增 `src/dw1/memoryQa.ts` 与 `answerFromMemory()`。
- 回答区分【已知知识库结论】【知识缺口】【建议学习查询】，并输出可溯源 citations。
- 明确边界：不调用新搜索、不把模型推断写成事实；缺口时 `knowledgeStatus=gap`。
- 添加 `tests/dw1.memoryQa.test.ts`（gap / sufficient / partial / 空问题）。
- 添加 `scripts/dw1-memory-qa-smoke.mjs` 与 `smoke:dw1-memory-qa`。
- 冒烟通过：sufficient + confidence=`high`；无关问题返回 gap + 3 条学习建议。
- 当前 `npm test` 通过，53 个测试全绿。
- 同步刷新 `activeContext.md`（此前仍停留在 38 tests / 定义页任务）。

### 当前项目状态

- Phase 1 MVP 最小闭环已完成；**Phase 2A/2B/2C 主路径已落地**。
- DW-1：记忆问答、受控补搜、File/Neo4j Graph、Reviewer、Observatory、可调度 GrowthLoop。
- Tavily 真实成长已验证；`npm test` 79/79。
- 下一步：Neo4j 真实部署冒烟（可选）或进入 **Phase 3 平台化**。

### 已完成（续：轻量向量检索）

- 新增 `src/dw1/embeddings.ts`：`DeterministicLocalEmbeddingAdapter`、`OllamaEmbeddingAdapter`、`OpenAiCompatibleEmbeddingAdapter`、`createEmbeddingClientFromEnv()`。
- `MemoryChunk` 增加可选 `embedding`；`retrieve` 支持 `keyword` / `hybrid` / `vector`。
- 新增 `ensureEmbeddings()` 与 `retrieveSemantic()`；文本未变时 upsert 保留已有向量。
- `answerFromMemorySemantic()` 走 hybrid 检索后作答。
- 添加 `tests/dw1.embeddings.test.ts`、`smoke:dw1-embeddings`，并更新 `.env.example`。
- 验证：`npm test` 58/58；Ollama `nomic-embed-text` 释义余弦≈0.5565。

### 已完成（续：受控补搜）

- 新增 `src/dw1/memoryResearch.ts`：`answerWithControlledResearch()`。
- 流程：记忆优先作答 → 仅 gap/partial 补搜 → 抽事实回写记忆 → 二次作答；回答含【本轮补搜补充】与补搜元数据。
- 硬限制与超时保护；质量门禁复用 `selectSourcesForLlm`；充分记忆时跳过搜索。
- 添加 `tests/dw1.memoryResearch.test.ts` 与 `smoke:dw1-memory-research`。
- 当前 `npm test` 通过，61 个测试全绿。

### 已完成（续：审阅面板挂载 Q&A）

- `buildReviewDashboard` 支持可选 `memoryQa`；新增 `toReviewMemoryQaSnapshot()`。
- 静态 HTML 增加「记忆问答 / 受控补搜」区：状态标签、完整回答、已知结论/缺口/建议查询、引用筛选、补搜元数据展开。
- 明确边界：面板不发起实时搜索，避免暴露 API Key；快照由 CLI/smoke 注入。
- `smoke:dw1-review` 已跑受控补搜并写入 `data/dw1-review-smoke.html`（约 23KB）。
- 当前 `npm test` 通过，61 个测试全绿。

### 已完成（续：模型命名文档清理）

- 统一文档基座模型名为 `batiai/gemma4-26b:iq4`：`evo-agent.md`、`projectBrief.md`、`systemPatterns.md`、`techContext.md`、`lessons.md`、`activeContext.md`。
- 保留“早期 PRD 误写 gamma4”的历史说明，避免再次按旧名配置。

### 已完成（续：真实补搜冒烟 + 本地问答服务）

- 新增 `smoke:dw1-memory-research:real`：Tavily/Serper 真实受控补搜；默认不整页解析以避免超时；可通过 `DW1_RESEARCH_PARSE_PAGES=true` 开启。
- 真实冒烟通过：elapsed≈2.6s，newSources=4，newFacts=21，final status=`sufficient`。
- 新增 `qa:server`：零依赖 `node:http`，仅绑定 `127.0.0.1`；`GET /health`、`GET /`、`POST /qa`；Key 留在服务端。
- 本地服务验证：`research=true` 返回 sufficient，sources=4，facts=21。

### 已完成（续：审阅导出 + 轻量 GraphRAG）

- `qa:server` 新增 `POST /export-review`、`GET /review.html`；`/qa` 支持 `exportReview`。
- 新增 `graphStore.ts` / `graphExtraction.ts`：`FileGraphStore`、`ingestFactsIntoGraph()`。
- 冲突核验写入 `conflicts_with` 边且不可被 active 覆盖。
- 审阅面板新增「轻量 GraphRAG」区与实体计数指标。
- `smoke:dw1-graph` 通过；`npm test` 64/64。

### 已完成（续：图谱证据并入问答）

- `answerFromMemory` / 受控补搜 / `qa:server` 透传 `graph`。
- 回答正文新增【图谱证据】；`MemoryAnswer.graphEvidence` 结构化返回。
- 仅图谱命中时标记 `partial`，并提示需补齐可核验事实。
- `graphMinScore` 默认 0.25，避免 `the` 等停用词造成误命中。
- `npm test` 66/66；`smoke:dw1-memory-qa` 通过。

### 已完成（续：LLM 图谱抽取）

- 新增 `graphLlmExtraction.ts`：`extractGraphCandidatesWithLlm` / `parseGraphExtraction` / `ingestFactsIntoGraphWithLlm`。
- 策略：启发式保底 + LLM 增强；失败不阻断主流程（`llm_fallback`）。
- `smoke:dw1-graph-llm`；`qa:server` 支持 `DW1_GRAPH_LLM=true`。
- 真实本地模型冒烟：method=`mixed`，entities=7，LLM applied entities=4 / relations=2。
- `npm test` 70/70。

### 已完成（续：审阅面板图谱命中）

- `ReviewMemoryQaSnapshot.graphEvidence` + `ReviewMemoryQaGraphHitView`。
- 静态审阅面板新增「图谱命中」表与 `data-qa-filter="graph"` 筛选。
- `smoke:dw1-review` 接入 `InMemoryGraphStore`，验证 graphHits=2。
- `qa:server` 的 `toReviewMemoryQaSnapshot(lastAnswer)` 自动带上图谱命中。
- 已提交：`d4cecd6`（分支 `cursor/dw1-memory-qa-graphrag`）。

### 已完成（续：Phase 2 文档对齐）

- 审阅 `projectBrief.md`：确认 Phase 1 最小闭环已达成，方向未偏离「自进化平台」；过时决策（React 暂缓、Neo4j 后置）已纠正。
- 重写阶段目标：Phase 1 完成 / Phase 2 近期 / Phase 3 平台化 / Phase 4 自治协作。
- 用户确认：UI = Vite + React；优先级 = 2A Observatory → 2C DW-1 学习循环 → 2B Neo4j/审核质检。
- 同步更新：`activeContext.md`、`productContext.md`、`systemPatterns.md`、`techContext.md`、本文件。

### 已完成（续：Phase 2A 成长观察台）

- 新增 `src/platform/`：平台只读成长快照类型与组装逻辑（不绑定财经语义）。
- 新增 DW-1 观察适配：`listRegisteredAgentSummaries` / `getDw1AgentDetail`。
- 扩展 `qa:server`：`GET /api/agents`、`GET /api/agents/:id`，CORS 支持 Observatory。
- 新增 `apps/observatory`（Vite + React + React Router）：Agent 列表、详情、成长指标、时间线、有效输出。
- 根脚本：`dev:observatory` / `build:observatory`。
- 验证：`npm test` 73/73；观察台 production build 通过；API 读取现有 memory/graph/smoke history 成功。

### 已完成（续：Phase 2C DW-1 自我学习循环）

- 新增 `src/dw1/growthLoop.ts`：`runDw1GrowthCycle()`（任务规划 → 有限轮探索 → 记忆/图谱入库 → 报道）。
- 新增 `src/platform/growthLoopTypes.ts` / `growthRunStore.ts`：成长运行记录与落盘。
- 扩展观察快照：时间线/输出/焦点纳入 growth runs；Agent 状态可显示 `learning`。
- API：`POST /api/agents/dw-1/growth/runs`、`GET /api/agents/dw-1/growth/runs`。
- Observatory：详情页可启动成长循环，展示轮次增量与报告。
- 验证：`npm test` 75/75；`build:observatory` 通过。

### 已完成（续：Phase 2B Neo4j / 审核质检）

- 新增 `src/dw1/reviewer.ts`：入库前规则质检（reject / flag / pass）。
- 成长循环、受控补搜、qa:server 图谱写入前接入 Reviewer。
- 新增 `Neo4jGraphStore`（neo4j-driver）与 `openGraphStoreFromEnv()`；失败自动 File fallback。
- 依赖：`neo4j-driver`；`.env.example` 增加 `DW1_GRAPH_BACKEND` / `NEO4J_*`。
- 验证：`npm test` 79/79；Tavily 真实成长循环此前已通过。

### 已完成（续：Docker Neo4j 真实冒烟）

- 新增 `docker-compose.neo4j.yml`（neo4j:5-community，端口 7474/7687）。
- 新增 `smoke:dw1-neo4j`：写实体/关系、冲突保留、retrieve、重开读回。
- 结果：**PASSED**（entities=2, relations=2, conflict preserved, retrieve hits=2）。
- 工厂 `DW1_GRAPH_BACKEND=neo4j` 可成功打开 neo4j 后端。

### Phase 2 状态

- 2A Observatory ✅
- 2C GrowthLoop ✅（含 Tavily 真实成长）
- 2B Neo4j 适配 + Reviewer ✅（含 Docker 真实连通冒烟）

### 下一步建议

1. Phase 3：Agent Registry、独立 LLM 绑定、第二垂直 Agent。
2. 工程可选：push / 开 PR；成长 POST 改为异步。
3. 可选：LLM 审核通道增强；ANN 向量库评估。

### 技术债与风险

- 官方站点正文抽取已有明显改善，但仍需要跨站点样本集验证。
- 来源排序已有时效性和社交降权，但仍应在更大真实样本集上校准权重。
- 本地确定性向量适合离线测试，真实释义召回应使用 `DW1_EMBEDDING_PROVIDER=ollama`。
- Neo4j 适配器已就绪，但默认仍 File；生产需明确部署与备份策略。
- Reviewer 当前为规则质检；LLM 审核角色可继续增强。
- 真实补搜默认依赖搜索 snippet/raw，质量低于整页解析路径。
- 成长循环 POST 当前同步等待完成；长任务可后续改为异步 + 轮询。
- ANN 向量库仍未接入，规模上来后再评估。

### 已完成（续：Phase 3 LLM 绑定 + 异步成长）

- `createLlmClientFromBinding()`：按 Agent Registry 的 provider/model/baseUrl/apiKeyEnv 解析 LLM。
- GrowthLoop 支持注入 LLM 做启发式+LLM 事实合并；run 记录写入 `llm` 元数据。
- 成长 API 改为异步：POST 返回 202/`running`，后台执行并 upsert；新增 GET `/growth/runs/:runId`。
- Observatory 提交后轮询至 completed/failed。
- 验证：HTTP 202 → poll completed（macro-1 记忆 21→49）；`npm test` 83/83。

### 已完成（续：Phase 4 自治与协作）

- **4D 能力分级**：`assertCapabilityAllowed`；允许 read/search/learn/collaborate；硬拒 publish/trade/external_write。
- **4A 协作**：`runCollaborationJob`（证据 + 背景 Agent → 合成简报）；API `GET/POST /api/collaboration/jobs`（202 异步）；成长 run 落盘。
- **4B 有限自治**：`planAutonomyTick` + `GET/POST /api/autonomy` + `POST /api/autonomy/tick`（可 force）。
- **4C 审核队列**：成长 flagged → `needs_review`；可选 LLM 仅 escalate；`GET/POST /api/review-queue`。
- Observatory 首页 `Phase4Panel`：协作 / 自治 / 审核队列。
- 验证：`npm test` **87/87**；`build:observatory` 通过。

### 已完成（续：Workspace / Growth Lab 双表面）

- 顶栏「使用 | 成长」；默认 `/workspace`。
- Agent 名片/选择条：场景句、问一下 / 看成长证明。
- `POST /api/agents/:id/ask`、`GET /api/workspace/catalog`。
- 成长证明：`GET/POST /api/agents/:id/growth-proof`（baseline / compare，5 道固定验收题）。
- `npm run smoke:workspace-ux`：学习后评测题明显改善（improvedQuestions=4）。
- 验证：`npm test` **91/91**；observatory build 通过。

### 已完成（续：UI 视觉收口）

- Workspace：左栏 Agent 选择 + 大问答区；字体 Fraunces / Manrope。
- Lab：内容柱 `max-width: 880` 居中；协作窄卡（证据/背景配对槽）+ 结果限高；自治\|审核双列。
- Lab 详情：成长图谱（雷达）+ 知识图谱 SVG（`GET /api/agents/:id/graph`）。
- Judgment Memory + 定时 autonomy scheduler + `autoReviewMode` 双通道审核（此前 Phase 4 增强）。

### Phase 状态总览

- Phase 1 MVP ✅ · Phase 2A/2B/2C ✅ · Phase 3 Registry/LLM/异步成长 ✅ · Phase 4 协作/自治/审核 ✅
- 产品双表面 Workspace / Growth Lab ✅

### 价值闭环（VC-5～VC-9）— 2026-08-03 启用

编号从 VC-5 起，避免与 Phase 1–4 / 早期草案混淆。

| 阶段 | 主题 | 状态 |
|------|------|------|
| VC-5 | 叙事与资产边界（Asset ≠ Model） | ✅ |
| VC-6 | 每 Agent 任务证明（evalSuite Task Delta） | ✅ |
| VC-7 | Growth Charter | ✅ |
| VC-8 | 课程驱动 GrowthLoop + BYO LLM | ✅ |
| VC-9 | Bundle + 跨模型验证 | ✅ 本轮 |

### 已完成（VC-5 / VC-6）

- Memory Bank：`activeContext` / `systemPatterns` / `productContext` 写入 VC-5～9 与资产/算力边界。
- UI 文案：使用台/成长台不再以「训练模型」为主叙事；强调认知资产与专属验收题。
- `AgentRecord.evalSuite` + `resolveEvalSuite` / `MACRO_EVAL_QUESTIONS` / 从 learningGoals 生成。
- growth-proof API 按 Agent 专属题集评测；创建表单可填验收题。
- DW-1 与 MACRO-1 题集分离；旧 registry 无 evalSuite 时 hydrate 回退。

### 已完成（VC-7 Growth Charter）

- `src/platform/growthCharter.ts`：编译 / 确认 / 进度摘要；legacy hydrate。
- `AgentRecord.charter`；create 带 charter 时强制 `charterConfirmed=true`。
- API：`POST /api/agents/charter/draft`；创建写入确认后的宪章。
- UI：两步创建向导；Lab 详情展示价值目标 / 课程 / 验收题。
- 种子 DW-1 / MACRO-1 带完整 Charter；验证：`npm test` **99/99**；observatory build 通过。

### 已完成（VC-8 课程驱动 + BYO LLM）

- `planLearningTasks` / `resolveGrowthTopic`；GrowthLoop 接入 charter + growthKind。
- `advanceCurriculumAfterRun`：有事实入库的课程项 → done。
- Registry `updateLlm` / `updateCharter`；API llm GET/PUT + probe。
- UI：创建可选策略与算力；详情算力绑定与健康检查；Ask 展示模型。
- 验证：`npm test` **104/104**；observatory build 通过。

### 已完成（VC-9 Bundle + 跨模型）

- `agentBundle.ts`：export/import Cognitive Asset；不含模型权重。
- API：`GET /api/agents/:id/bundle`、`POST /api/agents/bundle/import`、`POST .../cross-model-check`。
- UI：详情导出/跨模型校验；列表导入 Bundle；Workspace 文案强化资产消费。
- 验证：`npm test` **108/108**；observatory build 通过。

### 已完成（Design Director + Lab IA 改版）

- 升级 `.cursor/rules/roles_designer.mdc` 为 Design Director（JTBD / IA / 否决权 / Evo 约束）。
- 充实 `memory-bank/designSystem.md`：双表面语义、Lab 信息架构、anti-patterns、token 约定。
- `/lab`：名册主列 + 编排侧栏；协作/自治/审核互斥 Tab；协作结果默认折叠。
- `/lab/agents/:id`：概览条 + 证明/知识/培养/设置分区；避免模块雪崩。
- 验证：`build:observatory` 通过。

### 已完成（Lab 视觉纠偏 — 轻重 / 溢出 / 留白）

- 名册升为整块主面板；编排降为 320px 次栏（更轻背景 + 内部滚动）。
- 审核：2 行截断 + 展开全文；容器 `min-width:0` / `overflow` 防冲出。
- `app-shell` 拓宽至 ~1680，Lab 用满宽度，去掉无意义大留白。
- 去掉说明书式页标题；详情概览压缩；名册资产指标降权并显示相对更新时间。
- 验证：`build:observatory` 通过。

### 下一步建议

1. 浏览器验收 Lab 新布局（375 / 1280）。
2. 真实搜索端到端再验协作 / 自治 / Bundle 往返。
3. push / 开 PR（若需要）。

### 技术债与风险

- 官方站点正文抽取与来源排序仍需更大真实样本集校准。
- Neo4j 默认未开；多 Agent 尚未独立 Neo4j 命名空间。
- 协作合成简报仍为模板拼接；ANN 未接入。
- Lab 详情概览仍含资产规模指标板；任务证明在「证明」Tab（需用户教育）。

## 2026-08-19

### 已完成（TradingKey 白底适配 + 新手流程优化 + 发布包 dry-run）

- 按用户要求从深色终端改为 **TradingKey 风格白底财经信息流**：`--bg #f5f6f8`、白色 panel、浅灰分层、深色正文、细边框；保留金色 EVO/CTA 与红绿涨跌语义。
- 修正组件配色：图谱节点/标签、growth bar、primary hover、商业化卡片、token secret、状态 pill 在白底下对比度达标。
- 新手流程优化：Lab 首页增加 3 步流程提示（选择/新建 Agent → 证明认证 → 生成 Token/上架 Bundle）；详情设置 Tab 增加商业化流程提示（EVO → Token → Bundle）。
- 入口文案更直白：`设置` 改为 `设置/商业化`；`签发 token` 改为 `生成调用 Token`；`上架 Bundle` 改为 `上架到市场`；`导出 Agent Bundle` 改为 `下载资产 Bundle`；`跨模型资产校验` 改为 `验证换模型仍可用`。
- 发布包准备：`package.json` 增加 `files` 白名单，仅发布 `dist/src`、`README.md`、`openapi/evo-agent-v1.yaml`；`npm pack --dry-run` 从 326 文件降到 125 文件，包体约 100.7kB。
- 验证：`npm run build:observatory` 通过；`npm test` **132/132**；`npm pack --dry-run` 通过。

### 已完成（TS SDK + Bundle 证书分发市场）

- 新增 `src/sdk/index.ts`：`EvoAgentClient` 封装 `askAgent` / `getAgentCard` / `getOpenApiSpec`；支持注入 fetch，适配浏览器/Node/测试；非 2xx 抛 `EvoAgentApiError(status, body)`。
- `package.json` 增加 exports：`.`（DW-1）、`./platform`、`./sdk`；`typesVersions` 同步，后续外部应用可 `import { EvoAgentClient } from "evo-agent/sdk"`。
- 新增 `src/platform/bundleMarket.ts`：`FileBundleMarketStore` 持久化 certified listing + bundle；默认要求 Bundle manifest 含 `EvolutionCertificate` 才能上架，防止未经真实训练证明的资产进入市场。
- Market listing 暴露：title/summary/domain/assets/evolution/license/price；bundle 下载保留完整 manifest 证书；撤架保留 provenance 但不再可下载。
- `qa:server` 新增市场管理端点：`GET /api/market/listings`、`POST /api/agents/:id/market/publish`、`GET /api/market/listings/:id/bundle`、`POST /api/market/listings/:id/unpublish`。
- 新增测试：`tests/sdk.client.test.ts`（SDK Bearer、card/openapi、typed errors、input validation）与 `tests/platform.bundleMarket.test.ts`（证书门槛、证书/资产保留、撤架、内部 uncertified listing）。
- 验证：`npm test` **132/132**；本轮未新增运行时依赖。

### 已完成（商业化 Lab UI + SDK README）

- 新增 `apps/observatory/src/CommercialPanel.tsx`，接入 `/lab/agents/:id` 的「设置」Tab，作为运维/商业化区块，不污染「证明/培养」主路径。
- 面板包含三块：API Token（签发/明文一次展示/吊销/token 调用数）、Usage（总调用、Ask 调用、Top buyer、最近调用）、Bundle Market（EVO 门槛提示、上架、下载 Bundle、撤架）。
- `apps/observatory/src/api.ts` 增加 token/usage/market 前端封装；`App.tsx` 在 settings pane 追加 `CommercialPanel`。
- `styles.css` 增加深色金融风商业化组件样式：分栏卡片、token secret 高对比块、tabular 计量、移动端单列。
- 新增 `README.md`：运行方式、token 签发 curl、`EvoAgentClient` 示例、typed error 示例、Marketplace 上架/下载端点说明。
- 验证：`npm run build:observatory` 通过；`npm test` **132/132**。

### 已完成（Q2 Agent API 产品化）

- 双面分离落地：`/api/*` 管理面（本地）+ `/v1/*` 计费面（Bearer 鉴权 + 计量）。
- 新增 `src/platform/apiTokens.ts`：per-agent 令牌 `evo_sk_*`，sha256 存储（明文仅签发时返回一次）、吊销、useCount/lastUsedAt。
- 新增 `src/platform/apiUsage.ts`：`data/agents/api-usage.jsonl` 追加日志 + 读取聚合（byEndpoint/byToken）。
- 新增 `src/platform/openapiSpec.ts`：OpenAPI 3.1 TS 单源；`openapi/evo-agent-v1.yaml` 阅读版。
- 端点：`POST /v1/agents/:id/ask`（精简商业化载荷）、`GET /v1/agents/:id/card`（公开名片含 EVO 证书）、`GET /v1/openapi.json`；管理面 `POST/GET /api/agents/:id/tokens`、`POST .../revoke`、`GET .../usage`。
- CORS 放行 `Authorization` 头。
- 验证：`npm test` **124/124**（新增 6 个 token/usage 测试）；E2E 冒烟 11 步全过：openapi 200 → 无 token 401 → 签发 201 明文 → card 200 含证书字段 → ask 200 + JSONL 计量落盘 → 跨 agent 403 → 吊销后 403 → 磁盘无明文；冒烟数据已清理。
- 遗留：8788 验证实例受沙箱限制无法在本会话终止，需用户手动 `lsof -ti tcp:8788 | xargs kill`。

### 已完成（UI 改版：TradingKey 深色金融终端）

- 审计 `styles.css` 全部硬编码：30 处 hex + Fraunces 衬线 + 浅色渐变背景，全部清除。
- Token 全换：底 `#0d1117` 三层明度面板（`--panel-solid/raised`）、琥珀金 accent `#d9a441`（CTA/选中/EVO 证书）、语义色 `--up` 绿 / `--down` 红 / `--info` 蓝（学习中）、`--accent-ink` 深字配金按钮。
- 语义落位：idle=绿、learning=蓝、blocked/failed=红；knowledge-chip sufficient/partial/gap = 绿/金/红；证明对比行 delta-chip 涨跌色（`+N` 绿 / 负红）+ 改善行左侧绿条。
- 顶栏紧凑 sticky 工具栏：EA 金标 + 表面名单行，描述性大标题块移除；名册/问答 sticky 偏移同步调整。
- 圆角收紧 20→12/8px，面板去常驻阴影（仅交互态），图谱节点/雷达/生长条全部深色适配。
- 证明面板 JSX：`proof-list` 行加 `data-delta` 涨跌属性 + `delta-chip` 徽章（引用增量 +N / 状态提升）。
- 字体：index.html 去掉 Fraunces，全站 Manrope + tabular-nums。
- 验证：`build:observatory` 通过、`npm test` 118/118；浏览器走查 Lab 深色已生效（截图确认徽章/状态色/金色 CTA）。
- `designSystem.md` token 表已重写为深色主题并记录语义规则。

### 已完成（Q1 进化认证 / 阶段证书）

- 产品确认：Agent 学院模型——入学 Charter → 培养 GrowthLoop → 考核 Task Delta → **发证 EVO 徽章** → 上岗 Bundle/API。命名决策：保留原名 + 独立徽章字段（不改 id/shortName）。
- 新增 `src/platform/evolution.ts`：`evaluateEvolutionEligibility`（三条件判定，自上次认证后计新证据）、`buildEvolutionCertificate`、`nextEvolutionStage`（evo-1→evo-2）、`evoBadgeLabel`、`normalizeEvolution`。
- 三条件门槛：①≥1 轮 completed 成长循环且入库事实 >0；②proof comparison ≥1 题 statusImproved 或 citationsDelta>0（快照须新于上次认证）；③课程 done ≥ max(1, ⌈总数/3⌉)。
- `AgentRecord.evolution` + registry `updateEvolution` 持久化 + hydrate 归一化；Summary/Detail/Catalog 全链路透传。
- Bundle：manifest 携带证书（导出/导入保留），notes 注明证书随资产走——支撑 Q2 商业化「认证过的训练成果」。
- API：`GET /api/agents/:id/evolution`（资格预览）、`POST .../evolution/certify`（200 发证 / 409+中文 reasons）；认证后刷新 runtime 缓存。
- UI：名册行 / Workspace 名片 / 详情概览条 EVO 徽章（琥珀金，tabular-nums）；「证明」Tab 阶段证书区（当前证书 + 三条件清单 ✓/✗ + 申请按钮 + 未达标原因）。
- 验证：`npm test` **118/118**（新增 10 个进化测试）；`build:observatory` 通过。
- E2E 冒烟：真实数据 DW-1 正确判为未达标（基线晚于训练 → 无 Task Delta）；临时 Agent evosmoke 全链路 200 发证 → 名册徽章 → Bundle 证书 → 重复认证 409 防护；冒烟数据已清理。

### 待办（用户已确认方向）

1. ~~UI 改版~~ ✅ 已改为 TradingKey 白底财经信息流，并补新手流程入口。
2. ~~Q2 API/SDK/Market~~ ✅ token + `/v1` + OpenAPI + TS SDK + Bundle 市场已完成。
3. 待办：提交并创建 PR；浏览器补走查 Workspace / 详情设置商业化面板。

### 技术债与风险（新增）

- 进化认证阈值（课程 1/3）为经验值，需在真实使用中校准。
- 证书暂无密码学签名；Bundle 分发场景需后续加签防篡改。
