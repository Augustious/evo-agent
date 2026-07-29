# 项目需求文档 (PRD): 自进化多智能体系统 (Project: Evo-Agent)

**版本：** 1.0  
**状态：** 草案 (Draft)  
**当前运行环境/基座模型：** `batiai/gemma4-26b:iq4` (Local Deployment；PRD 旧名 `gamma4` 为笔误，以本地 Ollama 实际模型名为准)

---

## 1. 项目愿景 (Project Vision)
构建一个能够通过互联网自主学习、自我构建知识图谱、并最终能够胜任特定领域专业工作的**自进化多智能体系统 (Self-Evolving Multi-Agent System, SEMAS)**。系统不再是静态的问答工具，而是具有“成长性”的数字专家。

---

## 2. 核心设计理念 (Core Philosophy)
**感知 (Perception) $\rightarrow$ 认知 (Cognition) $\rightarrow$ 构建 (Construction) $\rightarrow$ 执行 (Execution)**
*   **自主性 (Autonomy):** Agent 拥有独立的学习目标，而非被动响应。
*   **演化性 (Evolution):** 知识库随时间推移从碎片化走向结构化。
*   **专业性 (Specialization):** 通过角色分工，实现领域深度的垂直覆盖。

---

## 3. 功能需求 (Functional Requirements)

### 3.1 独立角色与学习规划 (Role & Learning Plan)
*   **[FR-1.1] 角色定义：** 系统支持定义具有不同 `Persona`（人格/角色）的 Agent。每个 Agent 拥有独立的系统提示词（System Prompt）和领域边界。
*   **[FR-1.2] 学习计划生成：** Agent 需根据其角色目标，自主拆解为“学习任务列表”（例如：研究半导体产业链 $\rightarrow$ 搜索行业报告 $\rightarrow$ 学习关键材料术语）。

### 3.2 自主互联网探索 (Autonomous Exploration)
*   **[FR-2.1] 闭环探索机制：** Agent 需具备“搜索-阅读-思考-再搜索”的循环能力。
*   **[FR-2.2] 工具调用：** 集成 Web Search API (如 Tavily, Serper) 和网页解析工具 (如 Playwright, BeautifulSoup)，实现对非结构化互联网信息的获取。

### 3.3 自主构建 RAG 知识图谱 (Self-built GraphRAG)
*   **[FR-3.1] 知识提取：** Agent 在阅读信息后，需自主提取实体 (Entities)、属性 (Attributes) 及关系 (Relations)。
*   **[FR-3.2] 图谱构建：** 将提取的信息转化为结构化的知识图谱（Graph Structure），而非仅仅是向量片段。
*   **[FR-3.3] 知识演化：** 支持对已有知识的更新、合并与冲突检测（例如：当新信息与旧知识矛盾时，触发逻辑校验）。

### 3.4 进化可视化 (Evolution Visibility)
*   **[FR-4.1] 学习轨迹追踪：** 提供可视化界面，展示 Agent 的推理链 (Chain of Thought) 和探索路径。
*   **[FR-4.2] 知识图谱可视化：** 实时展示知识图谱节点的增长、连接密度的变化，让用户直观看到 Agent 的“大脑”是如何变大的。

### 3.5 领域任务执行 (Domain Execution)
*   **[FR-5.1] 知识驱动决策：** 当接收到复杂指令时，Agent 必须调用其构建的 RAG 知识库进行逻辑推理，而非仅靠预训练权重。
*   **[FR-5.2] 交付物输出：** 根据角色能力，输出专业文档、代码、分析报告或决策建议。

---

## 4. 技术架构设计 (Technical Architecture)

| 层级 | 组件 | 技术说明 |
| :--- | :--- | :--- |
| **感知层 (Perception)** | Web Crawler / Search API | 实现对互联网信息的抓取与感知 |
| **认知层 (Cognition)** | **Local LLM: `gemma4-26b:iq4`** | 核心推理引擎，负责任务拆解、信息提取与逻辑判断 |
| **存储层 (Memory)** | **Hybrid RAG Storage** | **Vector DB** (用于语义检索) + **Graph DB** (如 Neo4j, 用于逻辑检索) |
| **控制层 (Orchestration)** | Multi-Agent Framework | 如 AutoGen 或 CrewAI，负责 Agent 间的通信与角色调度 |
| **展示层 (Observability)** | Dashboard | 展示学习进度、知识图谱拓扑结构及推理链路 |

---

## 5. 实施路径 (Implementation Roadmap)

### 第一阶段：原型验证 (MVP - Single Agent)
*   **目标：** 实现“搜索 $\rightarrow$ 总结 $\rightarrow$ 存入向量库”的闭环。
*   **关键任务：** 搭建本地 LLM 环境，集成搜索工具，实现基础的 RAG 检索。

### 第二阶段：知识结构化 (GraphRAG Integration)
*   **目标：** 实现从“文本块”到“知识图谱”的跨越。
*   **关键任务：** 开发实体提取逻辑，引入图数据库，实现 Agent 自动构建 `Entity-Relation-Entity` 的能力。

### 第三阶段：多智能体协同 (Multi-Agent Orchestration)
*   **目标：** 实现不同角色间的协作与对抗。
*   **关键任务：** 设计 Agent 间的通信协议，引入“审核 Agent”机制以解决知识污染问题，实现多角色协同学习。

### 第四阶段：全自主进化系统 (Full Autonomy)
*   **目标：** 实现长期的、无人值守的知识生长。
*   **关键任务：** 建立长短期记忆管理机制，完善可视化监控面板，实现端到端的专业领域任务交付。

---

## 6. 风险与应对 (Risks & Mitigations)

*   **风险 A：知识污染 (Hallucination/Noise)。** 互联网信息存在大量噪音和错误。
    *   *应对：* 引入“多源验证”机制，要求 Agent 必须从多个独立来源交叉验证同一事实。
*   **风险 B：计算成本 (Computation Cost)。** 频繁的推理和图谱构建对算力要求极高。
    *   *应对：* 采用分层推理策略，简单任务使用小模型/轻量化流程，复杂任务才调用高性能推理。
*   **风险 C：知识爆炸导致的复杂度。** 图谱规模过大可能导致检索效率下降。
    *   *应对：* 引入知识剪枝与聚类机制，定期清理冗余或过时的知识节点。