# Active Context

## 当前任务

已完成「导出问答到审阅面板」与「轻量 GraphRAG」：
- `qa:server` 支持 `POST /export-review`、`GET /review.html`，以及 `/qa` 的 `exportReview`。
- `FileGraphStore` + `ingestFactsIntoGraph()`；冲突边不覆盖；审阅面板展示图谱快照。

## 已完成决策

- 首个垂直 Agent 确认为 Dreamwest-One，简称 DW-1。
- MVP 先单 Agent 闭环；完整 Neo4j/多 Agent 仍后置。
- GraphRAG 首版采用零依赖文件图谱，不做复杂可视化。
- 本地基座模型规范名：`batiai/gemma4-26b:iq4`。
- React/Shadcn 暂缓。

## 当前实现要点

- 记忆问答 / 受控补搜 / 轻量向量 / 审阅面板 / `qa:server` / 文件 GraphRAG。
- 导出审阅：`data/dw1-qa-review.html`（可配 `DW1_QA_REVIEW_FILE`）。
- 图谱文件：`data/dw1-qa-server-graph.json` / `data/dw1-graph-smoke.json`。

## 验证结果

- `npm test`：64/64 全绿。
- `smoke:dw1-graph`：entities=6，relations=13，conflict=1。
- 真实受控补搜与 `qa:server` 此前已验证。

## 当前开放问题

- 尚未接入生产级向量库 / Neo4j。
- 图谱抽取仍为启发式，未接 LLM 实体关系抽取。
- 正式 React/Shadcn UI 仍暂缓。
