import { useCallback, useEffect, useMemo, useState } from "react";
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

type OpsTab = "collab" | "autonomy" | "review";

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
  const [tab, setTab] = useState<OpsTab>("review");
  const [goal, setGoal] = useState("Asian equity reaction to latest Fed policy signal");
  const [region, setRegion] = useState("Asia");
  const [evidenceId, setEvidenceId] = useState(agents[0]?.id || "dw-1");
  const [contextId, setContextId] = useState(agents.find((a) => a.id !== agents[0]?.id)?.id || "macro-1");
  const [tabSeeded, setTabSeeded] = useState(false);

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

  useEffect(() => {
    if (tabSeeded) return;
    if (queue.length > 0) {
      setTab("review");
      setTabSeeded(true);
    } else if (autonomy !== null) {
      setTab("collab");
      setTabSeeded(true);
    }
  }, [queue.length, autonomy, tabSeeded]);

  const latestJob = jobs[0];
  const autonomyLabel = useMemo(() => {
    if (!autonomy) return "读取中…";
    return autonomy.enabled
      ? `已开启 · 每 ${autonomy.intervalMinutes} 分钟`
      : "已关闭";
  }, [autonomy]);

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
    setMessage(force ? "强制触发自治检查…" : "触发自治检查…");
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
    <aside className="lab-ops" aria-label="运维编排">
      <header className="lab-ops-head">
        <h2 className="lab-section-title">编排</h2>
      </header>

      <div className="lab-tabs" role="tablist" aria-label="编排类型">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "collab"}
          className={tab === "collab" ? "lab-tab active" : "lab-tab"}
          onClick={() => setTab("collab")}
        >
          协作
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "autonomy"}
          className={tab === "autonomy" ? "lab-tab active" : "lab-tab"}
          onClick={() => setTab("autonomy")}
        >
          自治
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "review"}
          className={tab === "review" ? "lab-tab active" : "lab-tab"}
          onClick={() => setTab("review")}
        >
          审核
          {queue.length > 0 ? <span className="lab-tab-badge">{queue.length}</span> : null}
        </button>
      </div>

      {tab === "collab" ? (
        <div className="lab-tab-panel" role="tabpanel">
          <p className="muted lab-card-desc">一次任务：证据采集 → 背景补全 → 合成简报。</p>
          <form className="collab-compact" onSubmit={onCollab}>
            <label className="lab-field">
              <span>目标</span>
              <input value={goal} onChange={(e) => setGoal(e.target.value)} required disabled={busy} />
            </label>
            <label className="lab-field">
              <span>区域</span>
              <input
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                disabled={busy}
                placeholder="可选，如 Asia"
              />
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
              <button
                className="primary-btn"
                type="submit"
                disabled={busy || !goal.trim() || evidenceId === contextId || agents.length < 2}
              >
                {busy ? "执行中…" : "启动协作"}
              </button>
              {evidenceId === contextId ? <span className="form-error">请选两个不同 Agent</span> : null}
            </div>
          </form>

          {latestJob ? (
            <details className="collab-outcome">
              <summary className="collab-outcome-summary">
                <span>最近协作</span>
                <span className="status-pill" data-status={latestJob.status === "completed" ? "idle" : "learning"}>
                  {latestJob.status}
                </span>
              </summary>
              <p className="collab-outcome-goal">{latestJob.goal}</p>
              {latestJob.synthesis ? (
                <pre className="collab-outcome-body">{latestJob.synthesis.body}</pre>
              ) : (
                <p className="muted">{latestJob.error || "等待合成…"}</p>
              )}
            </details>
          ) : (
            <p className="muted">尚无协作记录。</p>
          )}
        </div>
      ) : null}

      {tab === "autonomy" ? (
        <div className="lab-tab-panel" role="tabpanel">
          <p className="muted lab-card-desc">按间隔自动学习；不发稿、不交易。</p>
          <p className="lab-ops-status">{autonomyLabel}</p>
          {autonomy?.lastTickAt ? (
            <p className="muted">上次检查 {autonomy.lastTickAt}</p>
          ) : (
            <p className="muted">尚未执行过检查</p>
          )}
          <div className="lab-card-actions" style={{ marginTop: 12 }}>
            <button className="refresh-btn" type="button" onClick={onToggleAutonomy} disabled={busy || !autonomy}>
              {autonomy?.enabled ? "关闭定时" : "开启定时"}
            </button>
            <button className="refresh-btn" type="button" onClick={() => onTick(false)} disabled={busy}>
              检查一次
            </button>
            <button className="primary-btn" type="button" onClick={() => onTick(true)} disabled={busy}>
              强制执行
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
        </div>
      ) : null}

      {tab === "review" ? (
        <div className="lab-tab-panel" role="tabpanel">
          <p className="muted lab-card-desc">待人工确认的入库项。</p>
          {recentResolved.length > 0 ? (
            <p className="muted review-summary">
              近次自主：{recentResolved.map((item) => item.status).join(" / ")}
            </p>
          ) : null}
          {queue.length === 0 ? <p className="muted">队列为空。</p> : null}
          <ul className="review-stack">
            {queue.slice(0, 6).map((item) => (
              <ReviewQueueRow
                key={item.id}
                item={item}
                busy={busy}
                onResolve={onResolve}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {message ? <p className="lab-toast muted">{message}</p> : null}
    </aside>
  );
}

function ReviewQueueRow({
  item,
  busy,
  onResolve
}: {
  item: ReviewQueueItem;
  busy: boolean;
  onResolve: (itemId: string, status: "accepted" | "rejected") => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = item.statement.length > 96;

  return (
    <li className="review-row">
      <p className={expanded ? "review-statement is-expanded" : "review-statement"}>
        {item.statement}
      </p>
      {long ? (
        <button
          type="button"
          className="review-expand"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "收起" : "展开全文"}
        </button>
      ) : null}
      <div className="lab-card-actions">
        <button
          className="primary-btn"
          type="button"
          disabled={busy}
          onClick={() => onResolve(item.id, "accepted")}
        >
          接受
        </button>
        <button
          className="refresh-btn"
          type="button"
          disabled={busy}
          onClick={() => onResolve(item.id, "rejected")}
        >
          拒绝
        </button>
      </div>
    </li>
  );
}
