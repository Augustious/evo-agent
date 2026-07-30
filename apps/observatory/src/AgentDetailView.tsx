import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import type { AgentDetail, GrowthRunRecord } from "./api";
import { fetchGrowthRun, startGrowthRun } from "./api";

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

export function AgentDetailView({
  agent,
  onGrew
}: {
  agent: AgentDetail;
  onGrew: () => void;
}) {
  const { summary, metrics } = { summary: agent.summary, metrics: agent.summary.metrics };
  const [topic, setTopic] = useState("Federal Reserve rate decision impact on Asian equities");
  const [region, setRegion] = useState("Asia");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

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
          `完成：${run.rounds.length} 轮 · 记忆 ${run.initialMetrics.memoryChunks}→${run.finalMetrics.memoryChunks} · 实体 ${run.initialMetrics.graphEntities}→${run.finalMetrics.graphEntities}${run.llm ? ` · ${run.llm.provider}/${run.llm.model}` : ""}`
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
      <Link className="back-link" to="/lab">
        ← 返回成长实验室
      </Link>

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
        <div className="metrics-board" aria-label="成长指标">
          <MetricCard label="记忆块" value={metrics.memoryChunks} max={Math.max(metrics.memoryChunks, 1)} />
          <MetricCard label="来源块" value={metrics.sourceChunks} max={Math.max(metrics.memoryChunks, 1)} />
          <MetricCard label="事实块" value={metrics.factChunks} max={Math.max(metrics.memoryChunks, 1)} />
          <MetricCard label="图谱实体" value={metrics.graphEntities} max={Math.max(metrics.graphEntities, metrics.graphRelations, 1)} />
          <MetricCard label="图谱关系" value={metrics.graphRelations} max={Math.max(metrics.graphEntities, metrics.graphRelations, 1)} />
          <MetricCard label="冲突关系" value={metrics.conflictRelations} max={Math.max(metrics.conflictRelations, 3)} tone="warn" />
        </div>
      </section>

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
        {run.llm ? ` · LLM ${run.llm.provider}/${run.llm.model}` : ""}
      </div>
      <ul className="round-list">
        {run.rounds.map((round) => (
          <li key={`${run.id}-${round.index}`}>
            R{round.index + 1} {round.taskTitle} · 来源 +{round.newSourceCount} · 事实 +{round.newFactCount} ·{" "}
            {round.status}
            {` · 记忆 ${round.metricsBefore.memoryChunks}→${round.metricsAfter.memoryChunks}`}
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
