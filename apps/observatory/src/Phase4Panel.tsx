import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import type { AgentSummary } from "./api";
import {
  fetchAutonomy,
  fetchCollaborationJob,
  fetchCollaborationJobs,
  fetchReviewQueue,
  resolveReviewItem,
  startCollaboration,
  triggerAutonomyTick,
  updateAutonomy,
  type AutonomyState,
  type CollaborationJob,
  type ReviewQueueItem
} from "./phase4Api";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function Phase4Panel({ agents }: { agents: AgentSummary[] }) {
  const [autonomy, setAutonomy] = useState<AutonomyState | null>(null);
  const [jobs, setJobs] = useState<CollaborationJob[]>([]);
  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [recentResolved, setRecentResolved] = useState<ReviewQueueItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [goal, setGoal] = useState("Asian equity reaction to latest Fed policy signal");
  const [region, setRegion] = useState("Asia");
  const [evidenceId, setEvidenceId] = useState(agents[0]?.id || "dw-1");
  const [contextId, setContextId] = useState(agents.find((a) => a.id !== agents[0]?.id)?.id || "macro-1");

  const reload = useCallback(async () => {
    const [state, collabJobs, items] = await Promise.all([
      fetchAutonomy(),
      fetchCollaborationJobs(),
      fetchReviewQueue()
    ]);
    setAutonomy(state);
    setJobs(collabJobs.slice(0, 5));
    setQueue(items.filter((item) => item.status === "needs_review").slice(0, 12));
    setRecentResolved(items.filter((item) => item.resolvedBy === "autonomy").slice(0, 5));
  }, []);

  useEffect(() => {
    void reload().catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : String(error));
    });
  }, [reload]);

  useEffect(() => {
    if (agents.length === 0) return;
    setEvidenceId((current) => (agents.some((a) => a.id === current) ? current : agents[0]!.id));
    setContextId((current) => {
      if (agents.some((a) => a.id === current)) return current;
      return agents.find((a) => a.id !== agents[0]?.id)?.id || agents[0]!.id;
    });
  }, [agents]);

  async function onCollab(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("协作任务已提交…");
    try {
      let job = await startCollaboration({
        goal: goal.trim(),
        region: region.trim() || undefined,
        evidenceAgentId: evidenceId,
        contextAgentId: contextId,
        maxRoundsPerAgent: 1
      });
      while (job.status === "running" || job.status === "pending") {
        await sleep(2000);
        job = await fetchCollaborationJob(job.id);
        setMessage(`协作中：${job.participants.length} 参与方已回报`);
      }
      setMessage(
        job.status === "completed"
          ? `协作完成：${job.synthesis?.title || job.goal}`
          : `协作失败：${job.error || "unknown"}`
      );
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function onToggleAutonomy() {
    if (!autonomy) return;
    setBusy(true);
    try {
      const next = await updateAutonomy({ enabled: !autonomy.enabled });
      setAutonomy(next);
      setMessage(next.enabled ? `定时自治已开启（每 ${next.intervalMinutes} 分钟）` : "定时自治已关闭");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function onReviewModeChange(mode: AutonomyState["autoReviewMode"]) {
    setBusy(true);
    try {
      const next = await updateAutonomy({ autoReviewMode: mode });
      setAutonomy(next);
      setMessage(`审核模式 → ${mode}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function onTick(force: boolean) {
    setBusy(true);
    setMessage(force ? "强制触发自治 tick…" : "触发自治 tick…");
    try {
      const result = await triggerAutonomyTick(force);
      setAutonomy(result.state);
      setMessage(
        result.skippedReason
          ? `跳过：${result.skippedReason}`
          : `已触发：${(result.triggeredAgentIds || []).join(", ") || "无"}`
      );
      await sleep(2500);
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function onResolve(itemId: string, status: "accepted" | "rejected") {
    setBusy(true);
    try {
      await resolveReviewItem(itemId, status);
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  const evidence = agents.find((a) => a.id === evidenceId);
  const context = agents.find((a) => a.id === contextId);

  return (
    <div className="lab-ops">
      <section className="panel lab-card collab-card">
        <header className="lab-card-head">
          <div>
            <p className="lab-kicker">Collaboration</p>
            <h3>多 Agent 协作</h3>
            <p className="muted">一次任务：证据采集 → 背景补全 → 合成简报</p>
          </div>
        </header>

        <form className="collab-compact" onSubmit={onCollab}>
          <label className="lab-field">
            <span>目标</span>
            <input value={goal} onChange={(e) => setGoal(e.target.value)} required disabled={busy} />
          </label>
          <label className="lab-field">
            <span>区域</span>
            <input value={region} onChange={(e) => setRegion(e.target.value)} disabled={busy} placeholder="可选，如 Asia" />
          </label>

          <div className="collab-pair" aria-label="协作角色">
            <div className="pair-slot">
              <span className="pair-role">证据</span>
              <strong>{evidence?.shortName || "—"}</strong>
              <select value={evidenceId} onChange={(e) => setEvidenceId(e.target.value)} disabled={busy}>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.shortName}
                  </option>
                ))}
              </select>
            </div>
            <div className="pair-join" aria-hidden="true">
              <span>合成</span>
            </div>
            <div className="pair-slot">
              <span className="pair-role">背景</span>
              <strong>{context?.shortName || "—"}</strong>
              <select value={contextId} onChange={(e) => setContextId(e.target.value)} disabled={busy}>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.shortName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lab-card-actions">
            <button className="primary-btn" type="submit" disabled={busy || !goal.trim() || evidenceId === contextId}>
              {busy ? "执行中…" : "启动协作"}
            </button>
            {evidenceId === contextId ? <span className="form-error">请选两个不同 Agent</span> : null}
          </div>
        </form>

        {jobs[0] ? (
          <div className="collab-outcome">
            <div className="collab-outcome-head">
              <span className="muted">最近一次</span>
              <span className="status-pill" data-status={jobs[0].status === "completed" ? "idle" : "learning"}>
                {jobs[0].status}
              </span>
            </div>
            <p className="collab-outcome-goal">{jobs[0].goal}</p>
            {jobs[0].synthesis ? (
              <pre className="collab-outcome-body">{jobs[0].synthesis.body}</pre>
            ) : (
              <p className="muted">{jobs[0].error || "等待合成…"}</p>
            )}
          </div>
        ) : null}
      </section>

      <div className="lab-ops-split">
        <section className="panel lab-card">
          <header className="lab-card-head">
            <div>
              <p className="lab-kicker">Autonomy</p>
              <h3>有限自治</h3>
            </div>
          </header>
          <p className="muted lab-card-desc">按间隔自动学习；不发稿、不交易。</p>
          <div className="lab-card-actions">
            <button className="refresh-btn" type="button" onClick={onToggleAutonomy} disabled={busy || !autonomy}>
              {autonomy?.enabled ? "关闭" : "开启"}
            </button>
            <button className="refresh-btn" type="button" onClick={() => onTick(false)} disabled={busy}>
              Tick
            </button>
            <button className="primary-btn" type="button" onClick={() => onTick(true)} disabled={busy}>
              强制
            </button>
          </div>
          <label className="lab-field" style={{ marginTop: 12 }}>
            <span>审核模式</span>
            <select
              value={autonomy?.autoReviewMode || "hybrid"}
              disabled={busy || !autonomy}
              onChange={(event) => {
                void onReviewModeChange(event.target.value as AutonomyState["autoReviewMode"]);
              }}
            >
              <option value="human_only">仅人工</option>
              <option value="hybrid">混合</option>
              <option value="autonomy_preferred">自主优先</option>
            </select>
          </label>
          {autonomy ? (
            <p className="muted" style={{ marginTop: 10 }}>
              {autonomy.enabled ? "on" : "off"} · {autonomy.intervalMinutes}m · 上次 {autonomy.lastTickAt || "从未"}
            </p>
          ) : null}
        </section>

        <section className="panel lab-card">
          <header className="lab-card-head">
            <div>
              <p className="lab-kicker">Review</p>
              <h3>审核队列</h3>
            </div>
            <span className="queue-count">{queue.length}</span>
          </header>
          <p className="muted lab-card-desc">待人工项；自主裁决结果可在此纠偏。</p>
          {recentResolved.length > 0 ? (
            <p className="muted review-summary">
              近次自主：{recentResolved.map((item) => item.status).join(" / ")}
            </p>
          ) : null}
          {queue.length === 0 ? <p className="muted">队列为空。</p> : null}
          <ul className="review-stack">
            {queue.slice(0, 4).map((item) => (
              <li key={item.id}>
                <p className="review-statement">{item.statement}</p>
                <div className="lab-card-actions">
                  <button className="primary-btn" type="button" disabled={busy} onClick={() => onResolve(item.id, "accepted")}>
                    接受
                  </button>
                  <button className="refresh-btn" type="button" disabled={busy} onClick={() => onResolve(item.id, "rejected")}>
                    拒绝
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {message ? <p className="lab-toast muted">{message}</p> : null}
    </div>
  );
}
