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

- 项目已从纯文档阶段进入可测试核心库阶段。
- DW-1 已具备单 Agent MVP 核心领域能力，并补齐「基于记忆的问答」闭环缺口。
- 当前已实现真实搜索 API 与网页解析适配器，并使用 Tavily 完成外网冒烟测试。
- 当前已接入本地 Ollama LLM adapter，并完成真实 LLM 冒烟测试。
- 当前已接入文件型持久化记忆层、记忆优先问答，以及零依赖交互式静态 HTML 审阅面板；仍未接入向量数据库、图数据库或正式 React UI。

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

### 下一步建议

1. 可选：提交当前分支增量 commit。
2. 后续再评估 Neo4j；当前 FileGraphStore 足够 MVP。
3. 继续暂缓 React/Shadcn。

### 技术债与风险

- 官方站点正文抽取已有明显改善，但仍需要跨站点样本集验证。
- 来源排序已有时效性和社交降权，但仍应在更大真实样本集上校准权重。
- 本地确定性向量适合离线测试，真实释义召回应使用 `DW1_EMBEDDING_PROVIDER=ollama`。
- `FileRagStore` / `FileGraphStore` 适合 MVP；规模上来后需 ANN / 图数据库。
- LLM 图谱抽取依赖本地/兼容模型可用性；失败时回退启发式。
- 真实补搜默认依赖搜索 snippet/raw，质量低于整页解析路径。
