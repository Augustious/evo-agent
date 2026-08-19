import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";

import type { AgentLlmBinding, AgentSummary, GrowthCharter } from "./api";
import { createAgent, draftGrowthCharter, importAgentBundle } from "./api";

const STATUS_LABEL: Record<AgentSummary["status"], string> = {
  idle: "空闲",
  learning: "学习中",
  blocked: "阻塞",
  failed: "失败"
};

type WizardStep = "define" | "review";

export function AgentList({
  agents,
  onCreated,
  aside
}: {
  agents: AgentSummary[];
  onCreated: () => void;
  /** 右侧工作面：默认编排；创建向导打开时替换 */
  aside: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<WizardStep>("define");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [domain, setDomain] = useState("");
  const [persona, setPersona] = useState("");
  const [learningGoals, setLearningGoals] = useState("");
  const [evalQuestions, setEvalQuestions] = useState("");
  const [growthKind, setGrowthKind] = useState<"news_research" | "general_research">("general_research");
  const [llmProvider, setLlmProvider] = useState<AgentLlmBinding["provider"]>("env_default");
  const [llmModel, setLlmModel] = useState("");
  const [charter, setCharter] = useState<GrowthCharter | null>(null);
  const [outcomesText, setOutcomesText] = useState("");
  const [curriculumText, setCurriculumText] = useState("");
  const [importMessage, setImportMessage] = useState<string | null>(null);

  function resetForm() {
    setStep("define");
    setName("");
    setShortName("");
    setDomain("");
    setPersona("");
    setLearningGoals("");
    setEvalQuestions("");
    setGrowthKind("general_research");
    setLlmProvider("env_default");
    setLlmModel("");
    setCharter(null);
    setOutcomesText("");
    setCurriculumText("");
    setError(null);
  }

  function parseLines(value: string): string[] {
    return value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  async function onDraft(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const goals = parseLines(learningGoals);
      const evalSuite = parseLines(evalQuestions).map((question, index) => ({
        id: `custom-${index + 1}`,
        question,
        tag: "custom"
      }));
      const drafted = await draftGrowthCharter({
        domain: domain.trim(),
        persona: persona.trim(),
        learningGoals: goals,
        evalSuite: evalSuite.length > 0 ? evalSuite : undefined
      });
      setCharter(drafted);
      setOutcomesText(drafted.valueOutcomes.join("\n"));
      setCurriculumText(drafted.curriculum.map((item) => item.topic).join("\n"));
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmCreate(event: FormEvent) {
    event.preventDefault();
    if (!charter) {
      setError("请先生成成长宪章");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const goals = parseLines(learningGoals);
      const outcomes = parseLines(outcomesText);
      const curriculumTopics = parseLines(curriculumText);
      const nextCharter: GrowthCharter = {
        ...charter,
        valueOutcomes: outcomes.length > 0 ? outcomes : charter.valueOutcomes,
        curriculum:
          curriculumTopics.length > 0
            ? curriculumTopics.map((topic, index) => ({
                id: charter.curriculum[index]?.id || `curr-${index + 1}`,
                topic,
                priority: index + 1,
                doneWhen:
                  charter.curriculum[index]?.doneWhen ||
                  `完成与「${topic}」相关的探索入库，并能用验收题部分作答`,
                status: charter.curriculum[index]?.status || "pending"
              }))
            : charter.curriculum
      };
      await createAgent({
        name: name.trim(),
        shortName: shortName.trim(),
        domain: domain.trim(),
        persona: persona.trim(),
        learningGoals: goals,
        evalSuite: nextCharter.evalSuite,
        charter: nextCharter,
        charterConfirmed: true,
        growthKind,
        llm: {
          provider: llmProvider,
          model: llmModel.trim() || undefined
        }
      });
      setOpen(false);
      resetForm();
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const createPanel = open ? (
    <div className="lab-create-panel">
      <div className="lab-create-steps" aria-label="创建步骤">
        <span className={step === "define" ? "active" : ""}>1. 定义</span>
        <span className={step === "review" ? "active" : ""}>2. 确认宪章</span>
      </div>
      {step === "define" ? (
        <form className="growth-form" onSubmit={onDraft}>
          <p className="muted">先定义身份与目标；系统编译成长宪章后再创建。</p>
          <div className="lab-create-grid">
            <label>
              名称
              <input value={name} onChange={(event) => setName(event.target.value)} required disabled={busy} />
            </label>
            <label>
              简称
              <input
                value={shortName}
                onChange={(event) => setShortName(event.target.value)}
                required
                disabled={busy}
              />
            </label>
            <label>
              领域
              <input value={domain} onChange={(event) => setDomain(event.target.value)} required disabled={busy} />
            </label>
            <label>
              Persona
              <input
                value={persona}
                onChange={(event) => setPersona(event.target.value)}
                required
                disabled={busy}
              />
            </label>
          </div>
          <label>
            学习目标（每行一条）
            <textarea
              value={learningGoals}
              onChange={(event) => setLearningGoals(event.target.value)}
              placeholder="跟踪……"
              disabled={busy}
              rows={3}
            />
          </label>
          <label>
            验收题（可选，每行一题；空则由目标生成）
            <textarea
              value={evalQuestions}
              onChange={(event) => setEvalQuestions(event.target.value)}
              placeholder="这个 Agent 学完后应能回答的问题……"
              disabled={busy}
              rows={3}
            />
          </label>
          <div className="lab-create-grid">
            <label>
              成长策略
              <select
                value={growthKind}
                onChange={(event) =>
                  setGrowthKind(event.target.value as "news_research" | "general_research")
                }
                disabled={busy}
              >
                <option value="general_research">通用探索</option>
                <option value="news_research">新闻研究</option>
              </select>
            </label>
            <label>
              算力 Provider
              <select
                value={llmProvider}
                onChange={(event) => setLlmProvider(event.target.value as AgentLlmBinding["provider"])}
                disabled={busy}
              >
                <option value="env_default">环境默认</option>
                <option value="ollama">Ollama</option>
                <option value="openai_compatible">OpenAI 兼容</option>
              </select>
            </label>
          </div>
          <label>
            算力 Model（可选）
            <input
              value={llmModel}
              onChange={(event) => setLlmModel(event.target.value)}
              placeholder="留空则用环境默认"
              disabled={busy}
            />
          </label>
          <p className="muted">成长写入该 Agent 的记忆/图谱；绑定模型是算力，不是训练目标。</p>
          <button className="primary-btn" type="submit" disabled={busy}>
            {busy ? "编译中…" : "生成成长宪章"}
          </button>
          {error ? <p className="form-error">{error}</p> : null}
        </form>
      ) : (
        <form className="growth-form" onSubmit={onConfirmCreate}>
          <p className="muted">审阅宪章后确认创建。确认前不会产生 Agent。</p>
          <label>
            价值目标（每行一条）
            <textarea
              value={outcomesText}
              onChange={(event) => setOutcomesText(event.target.value)}
              disabled={busy}
              rows={3}
              required
            />
          </label>
          <label>
            学习课程（每行一个主题）
            <textarea
              value={curriculumText}
              onChange={(event) => setCurriculumText(event.target.value)}
              disabled={busy}
              rows={4}
              required
            />
          </label>
          {charter ? (
            <div className="muted" style={{ marginBottom: 8 }}>
              <div>验收题 {charter.evalSuite.length} 道</div>
              <ul className="focus-list">
                {charter.evalSuite.slice(0, 5).map((item) => (
                  <li key={item.id}>{item.question}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="lab-card-actions">
            <button className="refresh-btn" type="button" disabled={busy} onClick={() => setStep("define")}>
              返回修改
            </button>
            <button className="primary-btn" type="submit" disabled={busy || !charter}>
              {busy ? "创建中…" : "确认并创建"}
            </button>
          </div>
          {error ? <p className="form-error">{error}</p> : null}
        </form>
      )}
    </div>
  ) : null;

  return (
    <div className="lab-layout">
      <div className="lab-roster panel">
        <header className="lab-roster-head">
          <h2 className="lab-section-title">名册</h2>
          <div className="lab-roster-actions">
            <label className="refresh-btn lab-file-btn">
              导入
              <input
                type="file"
                accept="application/json,.json"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  setImportMessage("导入中…");
                  try {
                    const text = await file.text();
                    const bundle = JSON.parse(text) as unknown;
                    const result = await importAgentBundle({ bundle });
                    setImportMessage(
                      `已导入 ${result.agent.shortName} · 记忆 ${result.imported.memoryChunks} · 实体 ${result.imported.entities}`
                    );
                    onCreated();
                  } catch (err) {
                    setImportMessage(err instanceof Error ? err.message : String(err));
                  }
                }}
              />
            </label>
            <button
              className="primary-btn"
              type="button"
              onClick={() => {
                if (open) {
                  setOpen(false);
                  resetForm();
                } else {
                  setOpen(true);
                }
              }}
            >
              {open ? "取消" : "新建"}
            </button>
          </div>
        </header>

        {importMessage ? <p className="muted lab-inline-note">{importMessage}</p> : null}

        {agents.length === 0 ? (
          <div className="lab-empty">
            <p>暂无 Agent</p>
            <p className="muted">点「新建」或「导入」。</p>
          </div>
        ) : null}

        <ul className="lab-agent-list">
          {agents.map((agent) => (
            <li key={agent.id}>
              <Link to={`/lab/agents/${encodeURIComponent(agent.id)}`} className="lab-agent-row">
                <div className="lab-agent-identity">
                  <span className="agent-code">{agent.shortName}</span>
                  {agent.evolution ? (
                    <span
                      className="evo-badge"
                      title={`进化认证 ${agent.evolution.stage.toUpperCase()} · ${new Date(agent.evolution.certifiedAt).toLocaleDateString("zh-CN")} · 验收改善 ${agent.evolution.evidence.taskDeltaImproved} 题`}
                    >
                      {agent.evolution.stage.toUpperCase()}
                    </span>
                  ) : null}
                  <div>
                    <h3>{agent.name}</h3>
                    <p className="agent-meta">
                      {agent.domain}
                      <span className="lab-row-updated"> · {formatRelative(agent.updatedAt)}</span>
                    </p>
                  </div>
                </div>
                <div className="lab-agent-meta" aria-label="状态">
                  <span className="status-pill" data-status={agent.status}>
                    {STATUS_LABEL[agent.status]}
                  </span>
                  <span className="lab-asset-muted" title="资产规模，非任务证明">
                    {agent.metrics.memoryChunks}/{agent.metrics.graphEntities}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="lab-work">{open ? createPanel : aside}</div>
    </div>
  );
}

function formatRelative(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const deltaSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (deltaSec < 60) return "刚刚更新";
  if (deltaSec < 3600) return `${Math.floor(deltaSec / 60)} 分钟前`;
  if (deltaSec < 86400) return `${Math.floor(deltaSec / 3600)} 小时前`;
  if (deltaSec < 86400 * 7) return `${Math.floor(deltaSec / 86400)} 天前`;
  return date.toLocaleDateString("zh-CN");
}
