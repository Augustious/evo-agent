import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import type { AgentSummary } from "./api";
import { createAgent } from "./api";

const STATUS_LABEL: Record<AgentSummary["status"], string> = {
  idle: "空闲",
  learning: "学习中",
  blocked: "阻塞",
  failed: "失败"
};

export function AgentList({
  agents,
  onCreated
}: {
  agents: AgentSummary[];
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [domain, setDomain] = useState("");
  const [persona, setPersona] = useState("");
  const [learningGoals, setLearningGoals] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createAgent({
        name: name.trim(),
        shortName: shortName.trim(),
        domain: domain.trim(),
        persona: persona.trim(),
        learningGoals: learningGoals
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
      });
      setOpen(false);
      setName("");
      setShortName("");
      setDomain("");
      setPersona("");
      setLearningGoals("");
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="agent-list">
      <div className="panel section">
        <div className="output-head">
          <h3 style={{ margin: 0 }}>平台 Agent</h3>
          <button className="refresh-btn" type="button" onClick={() => setOpen((value) => !value)}>
            {open ? "收起创建" : "创建新 Agent"}
          </button>
        </div>
        {open ? (
          <form className="growth-form" onSubmit={onSubmit} style={{ marginTop: 12 }}>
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
              <input value={persona} onChange={(event) => setPersona(event.target.value)} required disabled={busy} />
            </label>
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
            <button className="primary-btn" type="submit" disabled={busy}>
              {busy ? "创建中…" : "创建 Agent"}
            </button>
            {error ? <p className="muted">{error}</p> : null}
          </form>
        ) : null}
      </div>

      {agents.map((agent) => (
        <Link key={agent.id} to={`/lab/agents/${encodeURIComponent(agent.id)}`} className="panel agent-row">
          <div>
            <h2>
              <span className="agent-code">{agent.shortName}</span> {agent.name}
            </h2>
            <p className="agent-meta">{agent.domain}</p>
          </div>
          <div className="metric-strip" aria-label="成长指标摘要">
            <span className="status-pill" data-status={agent.status}>
              {STATUS_LABEL[agent.status]}
            </span>
            <span className="metric-chip">
              记忆 <strong>{agent.metrics.memoryChunks}</strong>
            </span>
            <span className="metric-chip">
              实体 <strong>{agent.metrics.graphEntities}</strong>
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}
