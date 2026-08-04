# Active Context

## 当前阶段

**价值闭环 VC-5～VC-9 主路径已完成。**  
刚完成一轮 **Design Director 角色升级 + `/lab` 信息架构改版**（功能冻结前的体验纠偏）。

核心战略：平台卖 **Agent 认知资产的成长与证明**；LLM = 可替换算力（BYO）；成果可导出带走。

## 设计决策（本次）

- 设计角色升级为 **Design Director**：先 JTBD / IA，再视觉；有权否决「模块平铺」。
- `/lab`：**Primary ≠ Widest**——名册是 ~320px 选择轨；宽面是编排/创建工作面（借鉴 Linear/邮件左选右做）。
- 审核长文本：2 行截断 +「展开全文」；编排栏内部滚动，禁止冲出容器。
- 页面宽度贴近 shell（~1680），去掉无意义大留白。
- 详情概览压缩为状态/课程/下一步条；证明等进 Tab。

## 价值闭环路线图

| 阶段 | 主题 | 状态 |
|------|------|------|
| **VC-5** | 叙事与资产边界 | ✅ |
| **VC-6** | 每 Agent 任务证明 | ✅ |
| **VC-7** | Growth Charter | ✅ |
| **VC-8** | 课程驱动 GrowthLoop + BYO LLM | ✅ |
| **VC-9** | Bundle + 跨模型验证 | ✅ |
| **UX** | Design Director + Lab IA | ✅（本轮） |

## 可选后续

1. 浏览器视觉走查 Lab（Mobile / Desktop）  
2. 真实搜索端到端再验协作 / 自治 / Bundle  
3. push / 开 PR  

## 运行

```bash
npm run qa:server
npm run dev:observatory
```
