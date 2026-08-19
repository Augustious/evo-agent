import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import type { AgentDetail, AgentLlmBinding, GrowthRunRecord } from "./api";
import {
  exportAgentBundle,
  fetchGrowthRun,
  probeAgentLlm,
  runCrossModelCheck,
  startGrowthRun,
  updateAgentLlm
} from "./api";

const STATUS_LABEL = {
  idle: "空闲",
  learning: "学习中",
  blocked: "阻塞",
  failed: "失败"
} as const;

const KIND_LABEL = {
  smoke_run: "学习运行",
  qa: "问答",
  learning: "成长循环",
  report: "报道",
  briefing: "简报"
} as const;

export type AgentDetailPane = "overview" | "learn" | "settings" | "all";

export function AgentDetailView({
  agent,
  onGrew,
  pane = "all",
  showBackLink = true,
  compactOverview = false
}: {
  agent: AgentDetail;
  onGrew: () => void;
  pane?: AgentDetailPane;
  showBackLink?: boolean;
  /** 详情页工具条已展示身份时，概览只保留状态与课程摘要 */
  compactOverview?: boolean;
}) {
  const { summary, metrics } = { summary: agent.summary, metrics: agent.summary.metrics };
  const showOverview = pane === "all" || pane === "overview";
  const showLearn = pane === "all" || pane === "learn";
  const showSettings = pane === "all" || pane === "settings";
  const defaultTopic =
    agent.charter?.curriculum.find((item) => item.status !== "done")?.topic ||
    agent.learningFocus[0] ||
    "Federal Reserve rate decision impact on Asian equities";
  const [topic, setTopic] = useState(defaultTopic);
  const [region, setRegion] = useState("Asia");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [llmProvider, setLlmProvider] = useState<AgentLlmBinding["provider"]>(
    agent.llm?.provider || "env_default"
  );
  const [llmModel, setLlmModel] = useState(agent.llm?.model || "");
  const [llmBaseUrl, setLlmBaseUrl] = useState(agent.llm?.baseUrl || "");
  const [llmApiKeyEnv, setLlmApiKeyEnv] = useState(agent.llm?.apiKeyEnv || "OPENAI_API_KEY");
  const [llmBusy, setLlmBusy] = useState(false);
  const [llmMessage, setLlmMessage] = useState<string | null>(null);
  const [bundleMessage, setBundleMessage] = useState<string | null>(null);
  const [storageNote, setStorageNote] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("已提交成长任务，正在异步执行…");
    try {
      let run = await startGrowthRun(summary.id, {
        topic: topic.trim(),
        region: region.trim() || undefined,
        maxRounds: 2,
        useLlm: true
      });
      while (run.status === "running") {
        await sleep(1500);
        run = await fetchGrowthRun(summary.id, run.id);
        setMessage(
          `学习中：${run.topic}${run.llm ? ` · LLM ${run.llm.model}` : ""} · 已完成轮次 ${run.rounds.length}`
        );
      }
      if (run.status === "failed") {
        setMessage(`失败：${run.error || "unknown error"}`);
      } else {
        setMessage(
          `完成：${run.rounds.length} 轮 · 记忆 ${run.initialMetrics.memoryChunks}→${run.finalMetrics.memoryChunks} · 实体 ${run.initialMetrics.graphEntities}→${run.finalMetrics.graphEntities}${run.learningPlan ? ` · 计划 ${run.learningPlan.source}` : ""}${run.llm ? ` · ${run.llm.provider}/${run.llm.model}` : ""}`
        );
      }
      onGrew();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="detail-grid">
      {showBackLink && !compactOverview ? (
        <Link className="back-link" to="/lab">
          ← 返回成长实验室
        </Link>
      ) : null}

      {showOverview ? (
        compactOverview ? (
          <section className="lab-agent-strip" aria-label="Agent 概览">
            <div className="lab-agent-strip-main">
              {showBackLink ? (
                <Link className="back-link" to="/lab">
                  ← 名册
                </Link>
              ) : null}
              <span className="status-pill" data-status={busy ? "learning" : summary.status}>
                {busy ? STATUS_LABEL.learning : STATUS_LABEL[summary.status]}
              </span>
              {summary.evolution ? (
                <span
                  className="evo-badge"
                  title={`进化认证于 ${new Date(summary.evolution.certifiedAt).toLocaleString("zh-CN")} · 训练 ${summary.evolution.evidence.growthRunsCompleted} 轮 · 入库事实 ${summary.evolution.evidence.factsIngested} · 验收改善 ${summary.evolution.evidence.taskDeltaImproved} 题`}
                >
                  {summary.evolution.stage.toUpperCase()}
                </span>
              ) : null}
              {agent.charter ? (
                <span className="lab-strip-chip">
                  课程 {agent.charter.curriculum.filter((item) => item.status === "done").length}/
                  {agent.charter.curriculum.length}
                </span>
              ) : null}
              <span className="lab-strip-chip muted" title="资产规模，非任务证明">
                资产 记忆 {metrics.memoryChunks} · 实体 {metrics.graphEntities}
              </span>
            </div>
            {agent.charter?.curriculum.find((item) => item.status !== "done") ? (
              <p className="lab-strip-next muted">
                下一步：{agent.charter.curriculum.find((item) => item.status !== "done")?.topic}
              </p>
            ) : null}
          </section>
        ) : (
          <section className="panel detail-hero">
            <div className="detail-hero-top">
              <div>
                <h2>
                  {summary.name} <span className="muted">({summary.shortName})</span>
                </h2>
                <p className="agent-meta">{summary.domain}</p>
              </div>
              <span className="status-pill" data-status={busy ? "learning" : summary.status}>
                {busy ? STATUS_LABEL.learning : STATUS_LABEL[summary.status]}
              </span>
            </div>
            <p className="persona">{agent.persona}</p>
            {agent.charter ? (
              <p className="muted" style={{ marginTop: 8 }}>
                成长宪章已确认
                {agent.charter.confirmedAt ? ` · ${formatTime(agent.charter.confirmedAt)}` : ""}
                {" · "}
                课程 {agent.charter.curriculum.filter((item) => item.status === "done").length}/
                {agent.charter.curriculum.length}
              </p>
            ) : null}
            <div className="metrics-board" aria-label="资产规模（非任务证明）">
              <MetricCard label="记忆块" value={metrics.memoryChunks} max={Math.max(metrics.memoryChunks, 1)} />
              <MetricCard label="来源块" value={metrics.sourceChunks} max={Math.max(metrics.memoryChunks, 1)} />
              <MetricCard label="事实块" value={metrics.factChunks} max={Math.max(metrics.memoryChunks, 1)} />
              <MetricCard
                label="图谱实体"
                value={metrics.graphEntities}
                max={Math.max(metrics.graphEntities, metrics.graphRelations, 1)}
              />
              <MetricCard
                label="图谱关系"
                value={metrics.graphRelations}
                max={Math.max(metrics.graphEntities, metrics.graphRelations, 1)}
              />
              <MetricCard
                label="冲突关系"
                value={metrics.conflictRelations}
                max={Math.max(metrics.conflictRelations, 3)}
                tone="warn"
              />
            </div>
          </section>
        )
      ) : null}

      {showSettings ? (
      <section className="panel section">
        <h3>资产与带走</h3>
        <p className="muted">
          成长成果在 Agent 命名空间（记忆/图谱/宪章/证明），不在用户模型目录。可导出 Bundle 带走；换算力后资产应仍可用。
        </p>
        <div className="phase4-actions">
          <button
            className="primary-btn"
            type="button"
            onClick={async () => {
              setBundleMessage("导出中…");
              try {
                const payload = await exportAgentBundle(summary.id);
                setStorageNote(
                  `${payload.storage.note} · memory ${payload.storage.asset.memoryFile} · graph ${payload.storage.asset.graphFile}`
                );
                const blob = new Blob([JSON.stringify(payload.bundle, null, 2)], {
                  type: "application/json"
                });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = `${summary.id}-bundle.json`;
                anchor.click();
                URL.revokeObjectURL(url);
                setBundleMessage("Bundle 已下载");
              } catch (error) {
                setBundleMessage(error instanceof Error ? error.message : String(error));
              }
            }}
          >
            下载资产 Bundle
          </button>
          <button
            className="refresh-btn"
            type="button"
            onClick={async () => {
              setBundleMessage("跨模型校验中…");
              try {
                const result = await runCrossModelCheck(summary.id, {
                  alternateLlm: { provider: "env_default", model: "asset-independence-probe" }
                });
                setBundleMessage(
                  result.ok
                    ? `跨模型资产保留：通过 · ${result.note}`
                    : `跨模型资产保留：未通过 · ${result.note}`
                );
              } catch (error) {
                setBundleMessage(error instanceof Error ? error.message : String(error));
              }
            }}
          >
            验证换模型仍可用
          </button>
        </div>
        {storageNote ? <p className="muted" style={{ marginTop: 10 }}>{storageNote}</p> : null}
        {bundleMessage ? <p className="muted" style={{ marginTop: 8 }}>{bundleMessage}</p> : null}
      </section>
      ) : null}

      {showSettings ? (
      <section className="panel section">
        <h3>算力绑定（BYO LLM）</h3>
        <p className="muted">模型只是推理算力；成长资产仍在本 Agent 的记忆/图谱中。密钥只写环境变量名。</p>
        <form
          className="growth-form"
          onSubmit={async (event) => {
            event.preventDefault();
            setLlmBusy(true);
            setLlmMessage(null);
            try {
              const llm: AgentLlmBinding = {
                provider: llmProvider,
                model: llmModel.trim() || undefined,
                baseUrl: llmBaseUrl.trim() || undefined,
                apiKeyEnv:
                  llmProvider === "openai_compatible" ? llmApiKeyEnv.trim() || "OPENAI_API_KEY" : undefined
              };
              const saved = await updateAgentLlm(summary.id, llm);
              setLlmMessage(`已保存：${saved.resolved.provider}/${saved.resolved.model}`);
              onGrew();
            } catch (error) {
              setLlmMessage(error instanceof Error ? error.message : String(error));
            } finally {
              setLlmBusy(false);
            }
          }}
        >
          <label>
            Provider
            <select
              value={llmProvider}
              onChange={(event) => setLlmProvider(event.target.value as AgentLlmBinding["provider"])}
              disabled={llmBusy}
            >
              <option value="env_default">env_default（读取 .env）</option>
              <option value="ollama">ollama（本地）</option>
              <option value="openai_compatible">openai_compatible（云/兼容端点）</option>
            </select>
          </label>
          <label>
            Model
            <input
              value={llmModel}
              onChange={(event) => setLlmModel(event.target.value)}
              placeholder="例如 batiai/gemma4-26b:iq4 或 deepseek-chat"
              disabled={llmBusy}
            />
          </label>
          <label>
            Base URL（可选）
            <input
              value={llmBaseUrl}
              onChange={(event) => setLlmBaseUrl(event.target.value)}
              placeholder="http://127.0.0.1:11434 或 https://api.deepseek.com"
              disabled={llmBusy}
            />
          </label>
          {llmProvider === "openai_compatible" ? (
            <label>
              API Key 环境变量名
              <input
                value={llmApiKeyEnv}
                onChange={(event) => setLlmApiKeyEnv(event.target.value)}
                placeholder="OPENAI_API_KEY"
                disabled={llmBusy}
              />
            </label>
          ) : null}
          <div className="phase4-actions">
            <button className="primary-btn" type="submit" disabled={llmBusy}>
              {llmBusy ? "保存中…" : "保存算力绑定"}
            </button>
            <button
              className="refresh-btn"
              type="button"
              disabled={llmBusy}
              onClick={async () => {
                setLlmBusy(true);
                setLlmMessage("探测中…");
                try {
                  const probe = await probeAgentLlm(summary.id, {
                    provider: llmProvider,
                    model: llmModel.trim() || undefined,
                    baseUrl: llmBaseUrl.trim() || undefined,
                    apiKeyEnv:
                      llmProvider === "openai_compatible"
                        ? llmApiKeyEnv.trim() || "OPENAI_API_KEY"
                        : undefined
                  });
                  setLlmMessage(
                    probe.ok
                      ? `探测成功 ${probe.latencyMs}ms · ${probe.provider}/${probe.model} · ${probe.preview || "ok"}`
                      : `探测失败：${probe.error || "unknown"}`
                  );
                } catch (error) {
                  setLlmMessage(error instanceof Error ? error.message : String(error));
                } finally {
                  setLlmBusy(false);
                }
              }}
            >
              健康检查
            </button>
          </div>
        </form>
        {llmMessage ? <p className="muted" style={{ marginTop: 10 }}>{llmMessage}</p> : null}
      </section>
      ) : null}

      {showSettings && agent.charter ? (
        <section className="panel section">
          <h3>成长宪章</h3>
          <p className="muted">价值目标、学习课程与专属验收——创建时量身编译，而非固定模板。</p>
          <h4 style={{ margin: "12px 0 6px", fontSize: 14 }}>价值目标</h4>
          <ul className="focus-list">
            {agent.charter.valueOutcomes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <h4 style={{ margin: "12px 0 6px", fontSize: 14 }}>学习课程</h4>
          <ul className="output-list">
            {agent.charter.curriculum.map((item) => (
              <li key={item.id}>
                <div className="output-head">
                  <strong>
                    P{item.priority} · {item.topic}
                  </strong>
                  <span className="kind-pill">{item.status}</span>
                </div>
                <p className="muted">完成条件：{item.doneWhen}</p>
              </li>
            ))}
          </ul>
          <h4 style={{ margin: "12px 0 6px", fontSize: 14 }}>
            专属验收题（{agent.charter.evalSuite.length}）
          </h4>
          <ul className="focus-list">
            {agent.charter.evalSuite.map((item) => (
              <li key={item.id}>
                <span className="muted">[{item.tag}]</span> {item.question}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {showLearn ? (
      <section className="panel section">
        <h3>启动自我学习</h3>
        <form className="growth-form" onSubmit={onSubmit}>
          <label>
            学习主题
            <input
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              placeholder="例如：Federal Reserve rate decision…"
              required
              disabled={busy}
            />
          </label>
          <label>
            区域（可选）
            <input value={region} onChange={(event) => setRegion(event.target.value)} disabled={busy} />
          </label>
          <button className="primary-btn" type="submit" disabled={busy || !topic.trim()}>
            {busy ? "学习中…" : "开始成长循环"}
          </button>
        </form>
        {message ? <p className="muted" style={{ marginTop: 10 }}>{message}</p> : null}
      </section>
      ) : null}

      {showLearn ? (
      <section className="panel section">
        <h3>成长循环记录</h3>
        {agent.growthRuns.length === 0 ? (
          <p className="muted">尚无成长循环。启动一次学习后，轮次增量会显示在这里。</p>
        ) : (
          <ul className="output-list">
            {agent.growthRuns.map((run) => (
              <GrowthRunItem key={run.id} run={run} />
            ))}
          </ul>
        )}
      </section>
      ) : null}

      {showLearn ? (
      <section className="panel section">
        <h3>学习焦点</h3>
        {agent.learningFocus.length === 0 ? (
          <p className="muted">暂无学习焦点。完成学习运行或图谱入库后会出现在这里。</p>
        ) : (
          <ul className="focus-list">
            {agent.learningFocus.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </section>
      ) : null}

      {showLearn ? (
      <section className="panel section">
        <h3>成长时间线</h3>
        {agent.timeline.length === 0 ? (
          <p className="muted">暂无时间线事件。</p>
        ) : (
          <ol className="timeline">
            {agent.timeline.map((event) => (
              <li key={event.id}>
                <div className="timeline-head">
                  <strong>{event.title}</strong>
                  <span className="kind-pill">{KIND_LABEL[event.kind]}</span>
                </div>
                <div className="muted">{formatTime(event.at)}</div>
                <p className="output-preview">{event.summary}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
      ) : null}

      {showLearn ? (
      <section className="panel section">
        <h3>有效输出</h3>
        {agent.recentOutputs.length === 0 ? (
          <p className="muted">暂无输出。通过成长循环、本机问答或学习运行产生成果后会显示在这里。</p>
        ) : (
          <ul className="output-list">
            {agent.recentOutputs.map((output) => (
              <li key={output.id}>
                <div className="output-head">
                  <strong>{output.title}</strong>
                  <span className="kind-pill">{KIND_LABEL[output.kind]}</span>
                </div>
                <div className="muted">
                  {formatTime(output.generatedAt)}
                  {output.confidence ? ` · 置信度 ${output.confidence}` : ""}
                  {output.knowledgeStatus ? ` · ${output.knowledgeStatus}` : ""}
                </div>
                <p className="output-preview">{output.preview}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      ) : null}

      {showSettings ? (
      <section className="panel section">
        <h3>原则与边界</h3>
        <ul className="principle-list">
          {agent.reportingPrinciples.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="muted" style={{ marginTop: 12 }}>
          禁止：{agent.forbiddenActions.slice(0, 2).join("；")}
        </p>
      </section>
      ) : null}
    </div>
  );
}

function GrowthRunItem({ run }: { run: GrowthRunRecord }) {
  return (
    <li>
      <div className="output-head">
        <strong>{run.topic}</strong>
        <span className="kind-pill">{run.status}</span>
      </div>
      <div className="muted">
        {formatTime(run.startedAt)}
        {run.finishedAt ? ` → ${formatTime(run.finishedAt)}` : ""}
        {` · 记忆 ${run.initialMetrics.memoryChunks}→${run.finalMetrics.memoryChunks}`}
        {` · 实体 ${run.initialMetrics.graphEntities}→${run.finalMetrics.graphEntities}`}
        {run.learningPlan ? ` · ${run.learningPlan.source}/${run.learningPlan.strategy}` : ""}
        {run.llm ? ` · LLM ${run.llm.provider}/${run.llm.model}` : ""}
      </div>
      <ul className="round-list">
        {run.rounds.map((round) => (
          <li key={`${run.id}-${round.index}`}>
            R{round.index + 1} {round.taskTitle} · 来源 +{round.newSourceCount} · 事实 +{round.newFactCount} ·{" "}
            {round.status}
            {` · 记忆 ${round.metricsBefore.memoryChunks}→${round.metricsAfter.memoryChunks}`}
            {round.curriculumItemId ? ` · curr ${round.curriculumItemId}` : ""}
          </li>
        ))}
      </ul>
      {run.report ? <p className="output-preview">{run.report.title}</p> : null}
      {run.error ? <p className="output-preview">错误：{run.error}</p> : null}
    </li>
  );
}

function MetricCard({
  label,
  value,
  max,
  tone
}: {
  label: string;
  value: number;
  max: number;
  tone?: "warn";
}) {
  const ratio = Math.min(100, Math.round((value / Math.max(max, 1)) * 100));
  return (
    <div className={`metric-card ${tone === "warn" ? "tone-warn" : ""}`}>
      <span className="metric-label">{label}</span>
      <strong>{value}</strong>
      <span className="metric-fill" aria-hidden="true">
        <i style={{ width: `${ratio}%` }} />
      </span>
    </div>
  );
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("zh-CN", { hour12: false });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
