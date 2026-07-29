# Active Context

## 当前任务

已完成「审阅面板展示图谱命中」：`ReviewMemoryQaSnapshot.graphEvidence` + 面板「图谱命中」表与筛选；`smoke:dw1-review` 验证 graphHits=2。

此前已完成「LLM 实体/关系抽取」：`ingestFactsIntoGraphWithLlm()` 启发式保底 + LLM 增强，失败 `llm_fallback`；`DW1_GRAPH_LLM=true` 可在 `qa:server` 启用。

## 已完成决策

- 首个垂直 Agent 确认为 Dreamwest-One，简称 DW-1。
- MVP 先单 Agent 闭环；完整 Neo4j/多 Agent 仍后置。
- GraphRAG 首版采用零依赖文件图谱，不做复杂可视化。
- 本地基座模型规范名：`batiai/gemma4-26b:iq4`。
- React/Shadcn 暂缓。

## 当前实现要点

- 记忆问答 / 受控补搜 / 轻量向量 / 审阅面板 / `qa:server` / 文件 GraphRAG / LLM 图谱抽取。
- 导出审阅：`data/dw1-qa-review.html`（可配 `DW1_QA_REVIEW_FILE`）。
- 图谱文件：`data/dw1-qa-server-graph.json` / `data/dw1-graph-smoke.json`。
- 审阅 Q&A 快照含引用筛选 + 图谱命中筛选。

## 验证结果

- `npm test`：70/70 全绿。
- `npm run smoke:dw1-review`：Memory Q&A graph hits=2，含「图谱命中」区块。
- `DW1_GRAPH_LLM_SMOKE=true npm run smoke:dw1-graph-llm`：此前 method=`mixed` 已验证。

## 当前开放问题

- 尚未接入生产级向量库 / Neo4j。
- 正式 React/Shadcn UI 仍暂缓。
- 可选：为当前分支做增量 commit。
