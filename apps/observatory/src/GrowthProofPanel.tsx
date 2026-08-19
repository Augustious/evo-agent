import { useCallback, useEffect, useState } from "react";

import {
  EvolutionCertifyError,
  certifyEvolution,
  fetchEvolution,
  type EvolutionCertificate,
  type EvolutionEligibility
} from "./api";
import {
  fetchGrowthProof,
  runGrowthProof,
  type EvalQuestion,
  type GrowthProofState
} from "./workspaceApi";
import { useAsync } from "./useAsync";

export function GrowthProofPanel({
  agentId,
  onProofChange,
  onCertified
}: {
  agentId: string;
  onProofChange?: (proof: GrowthProofState | null) => void;
  /** 认证成功后通知父级刷新详情（徽章来源于 Agent summary）。 */
  onCertified?: () => void;
}) {
  const loader = useCallback(() => fetchGrowthProof(agentId), [agentId]);
  const { data, error, loading, reload } = useAsync(loader);
  const evolutionLoader = useCallback(() => fetchEvolution(agentId), [agentId]);
  const { data: evolutionData, reload: reloadEvolution } = useAsync(evolutionLoader);
  const [busy, setBusy] = useState(false);
  const [certifyBusy, setCertifyBusy] = useState(false);
  const [certifyMessage, setCertifyMessage] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [proof, setProof] = useState<GrowthProofState | null>(null);
  const [evalSuite, setEvalSuite] = useState<EvalQuestion[]>([]);
  const [evolution, setEvolution] = useState<EvolutionCertificate | null>(null);
  const [eligibility, setEligibility] = useState<EvolutionEligibility | null>(null);

  useEffect(() => {
    if (evolutionData) {
      setEvolution(evolutionData.evolution);
      setEligibility(evolutionData.eligibility);
    }
  }, [evolutionData]);

  async function onCertify() {
    setCertifyBusy(true);
    setCertifyMessage("核验真实训练证据中…");
    try {
      const result = await certifyEvolution(agentId);
      setEvolution(result.evolution);
      setEligibility(result.eligibility);
      setCertifyMessage(
        result.evolution
          ? `已颁发 ${result.evolution.stage.toUpperCase()} 阶段证书`
          : "认证完成"
      );
      reloadEvolution();
      onCertified?.();
    } catch (err) {
      if (err instanceof EvolutionCertifyError) {
        setEligibility(err.eligibility);
        setCertifyMessage(err.reasons || err.message);
      } else {
        setCertifyMessage(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setCertifyBusy(false);
    }
  }

  const view = proof ?? data?.proof ?? null;

  useEffect(() => {
    if (data?.proof) onProofChange?.(data.proof);
    if (data?.evalSuite) setEvalSuite(data.evalSuite);
  }, [data, onProofChange]);

  async function onAction(action: "baseline" | "compare") {
    setBusy(true);
    setMessage(action === "baseline" ? "记录基线中…" : "跑成长对比中…");
    try {
      const next = await runGrowthProof(agentId, action);
      setProof(next.proof);
      setEvalSuite(next.evalSuite);
      onProofChange?.(next.proof);
      setMessage(action === "baseline" ? "基线已记录" : "对比完成");
      reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const suiteCount = evalSuite.length || view?.comparison?.length || 0;

  return (
    <section className="panel section">
      <div className="output-head">
        <h3 style={{ margin: 0 }}>任务证明</h3>
        <div className="phase4-actions">
          <button className="refresh-btn" type="button" disabled={busy} onClick={() => onAction("baseline")}>
            记录基线
          </button>
          <button className="primary-btn" type="button" disabled={busy} onClick={() => onAction("compare")}>
            跑成长对比
          </button>
        </div>
      </div>
      <p className="muted">
        本 Agent 专属验收题（{suiteCount || "—"} 道）：对比学习前后的知识状态与引用密度。主证明是任务变强，不是内部计数。
      </p>
      {evalSuite.length > 0 ? (
        <p className="muted" style={{ marginTop: 4 }}>
          题集：{evalSuite.map((item) => item.tag).filter(Boolean).slice(0, 4).join(" · ")}
        </p>
      ) : null}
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
          {view.comparison.map((item) => {
            const citationsDelta = (item.after?.citationCount ?? 0) - (item.before?.citationCount ?? 0);
            const improved = item.statusImproved || citationsDelta > 0;
            return (
              <li key={item.questionId} data-delta={improved ? "up" : citationsDelta < 0 ? "down" : undefined}>
                <div className="output-head">
                  <strong>{item.question}</strong>
                  <span className="muted">{item.note}</span>
                </div>
                <p className="muted proof-delta-row">
                  {item.before?.knowledgeStatus ?? "—"} → {item.after?.knowledgeStatus ?? "—"} · 引用{" "}
                  {item.before?.citationCount ?? 0}→{item.after?.citationCount ?? 0}
                  <span className="delta-chip" data-dir={citationsDelta > 0 ? "up" : citationsDelta < 0 ? "down" : "flat"}>
                    {citationsDelta > 0 ? `+${citationsDelta}` : citationsDelta}
                  </span>
                  {item.statusImproved ? (
                    <span className="delta-chip" data-dir="up">
                      状态提升
                    </span>
                  ) : null}
                </p>
                {item.after?.answerPreview ? <pre className="phase4-pre">{item.after.answerPreview}</pre> : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="evolution-section" aria-label="进化认证">
        <div className="output-head">
          <h4 className="evolution-title">阶段证书</h4>
          {evolution ? (
            <span className="evo-badge evo-badge-lg">{evolution.stage.toUpperCase()}</span>
          ) : null}
        </div>

        {evolution ? (
          <div className="evolution-cert">
            <p>
              已认证 {evolution.stage.toUpperCase()} ·{" "}
              {new Date(evolution.certifiedAt).toLocaleString("zh-CN")}
            </p>
            <p className="muted">
              认证证据：训练 {evolution.evidence.growthRunsCompleted} 轮 · 入库事实{" "}
              {evolution.evidence.factsIngested} · 验收改善 {evolution.evidence.taskDeltaImproved} 题
              · 引用增量 {evolution.evidence.citationsDelta >= 0 ? "+" : ""}
              {evolution.evidence.citationsDelta} · 课程 {evolution.evidence.curriculumDone}/
              {evolution.evidence.curriculumTotal}
            </p>
          </div>
        ) : (
          <p className="muted">尚无阶段证书。满足以下条件后可申请认证，证书随 Bundle 导出。</p>
        )}

        {eligibility ? (
          <div className="evolution-eligibility">
            <p className="muted">
              {evolution
                ? `下一阶段 ${eligibility.nextStage.toUpperCase()} 需自上次认证后产生新证据：`
                : `认证 ${eligibility.nextStage.toUpperCase()} 需同时满足：`}
            </p>
            <ul className="evolution-checklist">
              <li data-met={eligibility.evidence.growthRunsCompleted > 0 || undefined}>
                真实训练：有效成长循环 {eligibility.evidence.growthRunsCompleted} 轮（入库事实{" "}
                {eligibility.evidence.factsIngested}）
              </li>
              <li data-met={eligibility.evidence.taskDeltaImproved > 0 || undefined}>
                任务证明：验收改善 {eligibility.evidence.taskDeltaImproved} 题 · 引用增量{" "}
                {eligibility.evidence.citationsDelta >= 0 ? "+" : ""}
                {eligibility.evidence.citationsDelta}
              </li>
              <li
                data-met={
                  eligibility.evidence.curriculumTotal === 0 ||
                  eligibility.evidence.curriculumDone >=
                    Math.max(1, Math.ceil(eligibility.evidence.curriculumTotal / 3)) ||
                  undefined
                }
              >
                课程进度：{eligibility.evidence.curriculumDone}/{eligibility.evidence.curriculumTotal}
              </li>
            </ul>
            {eligibility.reasons.length > 0 ? (
              <ul className="evolution-reasons">
                {eligibility.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <div className="phase4-actions">
          <button
            className="primary-btn"
            type="button"
            disabled={certifyBusy || (eligibility ? !eligibility.eligible : false)}
            title={eligibility && !eligibility.eligible ? "条件未满足，见上方清单" : undefined}
            onClick={onCertify}
          >
            {certifyBusy ? "核验中…" : evolution ? "申请下一阶段认证" : "申请进化认证"}
          </button>
        </div>
        {certifyMessage ? <p className="muted">{certifyMessage}</p> : null}
      </div>
    </section>
  );
}
