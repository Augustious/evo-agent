# Active Context

## 当前阶段

**双表面产品体验已落地并完成 UI 收口**：Workspace（使用）+ Growth Lab（成长/运维）。

Phase 1–4 主路径均已完成；当前焦点是可观察成长 + 可消费问答，功能迭代待用户下一轮定方向。

## 用户路径

| 路由 | 用途 |
|------|------|
| `/workspace` | 左栏选 Agent + 记忆优先问答（主 CTA） |
| `/lab` | 内容柱 880px：Agent 列表 → 协作窄卡 → 自治\|审核双列 |
| `/lab/agents/:id` | 成长图谱、知识图谱、成长证明、学习循环 |

## 关键能力（已落地）

- 平台：Registry（dw-1 / macro-1）、异步 GrowthLoop、LLM 绑定、能力分级
- 协作 / 定时自治 / 双通道审核（human + autonomy）+ Judgment Memory
- Workspace：`GET /api/workspace/catalog`、`POST /api/agents/:id/ask`
- 成长证明：`GET/POST /api/agents/:id/growth-proof`（5 道固定验收题）
- 知识图谱：`GET /api/agents/:id/graph` + SVG 环形可视化
- UI：Fraunces + Manrope；Lab 协作区限宽对齐，结果限高滚动

## 验证基线

- `npm test` 91/91
- `npm run build:observatory` 通过
- `npm run smoke:workspace-ux` PASS（improvedQuestions=4）

## 运行

```bash
npm run qa:server          # 127.0.0.1:8787
npm run dev:observatory    # 127.0.0.1:5173 → 默认 /workspace
```

## 下一步（待定）

1. 真实 Tavily 端到端再验协作 / 自治 / 成长对比
2. push / 开 PR
3. Workspace「写一版」报道 CTA；ANN / 每 Agent Neo4j 命名空间
