import { useCallback, useEffect, useState } from "react";

import { fetchGrowthProof, runGrowthProof, type GrowthProofState } from "./workspaceApi";
import { useAsync } from "./useAsync";

export function GrowthProofPanel({
  agentId,
  onProofChange
}: {
  agentId: string;
  onProofChange?: (proof: GrowthProofState | null) => void;
}) {
  const loader = useCallback(() => fetchGrowthProof(agentId), [agentId]);
  const { data, error, loading, reload } = useAsync(loader);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [proof, setProof] = useState<GrowthProofState | null>(null);

  const view = proof ?? data;

  useEffect(() => {
    if (data) onProofChange?.(data);
  }, [data, onProofChange]);

  async function onAction(action: "baseline" | "compare") {
    setBusy(true);
    setMessage(action === "baseline" ? "记录基线中…" : "跑成长对比中…");
    try {
      const next = await runGrowthProof(agentId, action);
      setProof(next);
      onProofChange?.(next);
      setMessage(action === "baseline" ? "基线已记录" : "对比完成");
      reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel section">
      <div className="output-head">
        <h3 style={{ margin: 0 }}>成长证明</h3>
        <div className="phase4-actions">
          <button className="refresh-btn" type="button" disabled={busy} onClick={() => onAction("baseline")}>
            记录基线
          </button>
          <button className="primary-btn" type="button" disabled={busy} onClick={() => onAction("compare")}>
            跑成长对比
          </button>
        </div>
      </div>
      <p className="muted">固定 5 道验收题：对比知识状态与引用密度，证明学习后是否更强。</p>
      {loading && !view ? <p className="muted">加载证明…</p> : null}
      {error ? <p className="muted">{error}</p> : null}
      {message ? <p className="muted">{message}</p> : null}

      {view?.judgmentStats ? (
        <p className="muted">
          研判：待审 {view.judgmentStats.pendingReview} · 自主裁决 {view.judgmentStats.autonomyResolved} · 人工{" "}
          {view.judgmentStats.humanResolved} · 纠偏 {view.judgmentStats.humanOverrides}
        </p>
      ) : null}

      {view?.baseline && view?.latest ? (
        <div className="metrics-board" aria-label="证明汇总">
          <div className="metric-card">
            <span className="metric-label">基线 answered</span>
            <strong>{view.baseline.metrics.answered}</strong>
          </div>
          <div className="metric-card">
            <span className="metric-label">当前 answered</span>
            <strong>{view.latest.metrics.answered}</strong>
          </div>
          <div className="metric-card">
            <span className="metric-label">基线引用均</span>
            <strong>{view.baseline.metrics.avgCitations}</strong>
          </div>
          <div className="metric-card">
            <span className="metric-label">当前引用均</span>
            <strong>{view.latest.metrics.avgCitations}</strong>
          </div>
        </div>
      ) : (
        <p className="muted">尚无基线。先点「记录基线」，学习后再「跑成长对比」。</p>
      )}

      {view?.comparison && view.comparison.length > 0 ? (
        <ul className="proof-list">
          {view.comparison.map((item) => (
            <li key={item.questionId}>
              <div className="output-head">
                <strong>{item.question}</strong>
                <span className="muted">{item.note}</span>
              </div>
              <p className="muted">
                {item.before?.knowledgeStatus ?? "—"} → {item.after?.knowledgeStatus ?? "—"} · 引用{" "}
                {item.before?.citationCount ?? 0}→{item.after?.citationCount ?? 0}
                {item.statusImproved ? " · 状态提升" : ""}
              </p>
              {item.after?.answerPreview ? <pre className="phase4-pre">{item.after.answerPreview}</pre> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
