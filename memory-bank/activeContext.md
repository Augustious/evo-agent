# Active Context

## 当前阶段

**价值闭环 VC-5～VC-9 已完成；本轮落地「进化认证」（Agent 学院叙事闭环）。**  
产品模型确认：**Agent 学院**——入学（Charter）→ 培养（GrowthLoop）→ 考核（Task Delta）→ **发证（EVO 徽章）**→ 上岗（Bundle / API）。

核心战略：平台卖 **Agent 认知资产的成长与证明**；LLM = 可替换算力（BYO）；成果可导出带走。

## 本轮决策（Q1 进化认证）

- 命名：**保留原名 + 独立 EVO 徽章字段**（用户拍板），`id`/`shortName` 永不变，证书可叠加 evo-1→evo-2。
- 判定真实训练（三条件同时满足，自上次认证后计）：①≥1 轮 completed 且有事实入库；②proof comparison ≥1 题改善或引用增加（快照须新于上次认证）；③课程 done ≥ max(1, ⌈总数/3⌉)。
- 证书载体：`AgentRecord.evolution`（stage/certifiedAt/proofSnapshotId/evidence），随 Bundle manifest 导出，导入保留（资产 provenance）。
- API：`GET /api/agents/:id/evolution`（资格预览）、`POST .../evolution/certify`（达标发证 200 / 未达标 409+reasons）。
- UI：名册行 / Workspace 名片 / 详情概览条显示 EVO 徽章；「证明」Tab 内置阶段证书区（证书 + 三条件清单 + 申请按钮）。

## 价值闭环路线图

| 阶段 | 主题 | 状态 |
|------|------|------|
| **VC-5** | 叙事与资产边界 | ✅ |
| **VC-6** | 每 Agent 任务证明 | ✅ |
| **VC-7** | Growth Charter | ✅ |
| **VC-8** | 课程驱动 GrowthLoop + BYO LLM | ✅ |
| **VC-9** | Bundle + 跨模型验证 | ✅ |
| **UX** | Design Director + Lab IA | ✅ |
| **EVO** | 进化认证（阶段证书） | ✅ |
| **API** | Token + `/v1` + OpenAPI + 计量 | ✅ |
| **SDK** | TS client SDK | ✅ |
| **MARKET** | Bundle 证书分发市场 | ✅ |

## 待办（用户已确认方向）

1. ~~UI 改版~~ ✅ TradingKey 白底财经信息流已上线，并补新手流程入口。
2. ~~Q2 API 产品化~~ ✅ token 鉴权 + `/v1` + OpenAPI + 计量已上线。
3. ~~TS SDK + Bundle 市场~~ ✅ `evo-agent/sdk` client + certified bundle marketplace 已上线（132/132 测试）。
4. ~~商业化 UI + SDK 文档~~ ✅ Lab 设置 Tab 已有 token/usage/market 管理面板；README 已补 SDK/Market 示例。
5. ~~发布包准备~~ ✅ `files` 白名单 + `npm pack --dry-run` 通过（约 100.7kB）。
6. 下一步：提交并创建 PR；浏览器补走查 Workspace / 详情设置商业化面板。

## 运行

```bash
npm run qa:server
npm run dev:observatory
```

