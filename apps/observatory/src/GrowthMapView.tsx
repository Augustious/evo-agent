import type { GrowthMetrics } from "./api";
import type { GrowthProofState } from "./workspaceApi";

export function GrowthMapView({
  metrics,
  proof
}: {
  metrics: GrowthMetrics;
  proof?: GrowthProofState | null;
}) {
  const rings = [
    { key: "memory", label: "记忆", value: metrics.memoryChunks, max: Math.max(metrics.memoryChunks, 20) },
    { key: "facts", label: "事实", value: metrics.factChunks, max: Math.max(metrics.factChunks, 20) },
    { key: "entities", label: "实体", value: metrics.graphEntities, max: Math.max(metrics.graphEntities, 20) },
    { key: "relations", label: "关系", value: metrics.graphRelations, max: Math.max(metrics.graphRelations, 20) },
    {
      key: "conflicts",
      label: "冲突",
      value: metrics.conflictRelations,
      max: Math.max(metrics.conflictRelations, 5)
    }
  ];

  const cx = 160;
  const cy = 160;
  const maxR = 120;

  return (
    <section className="panel section growth-map-panel">
      <h3>成长图谱</h3>
      <p className="muted">知识体量的径向画像；外环越满表示沉淀越多。右侧为验收题状态迁移。</p>
      <div className="growth-map-grid">
        <div className="growth-radar">
          <svg viewBox="0 0 320 320" role="img" aria-label="成长雷达">
            {[0.25, 0.5, 0.75, 1].map((step) => (
              <circle
                key={step}
                cx={cx}
                cy={cy}
                r={maxR * step}
                className="radar-ring"
              />
            ))}
            {rings.map((ring, index) => {
              const angle = (index / rings.length) * Math.PI * 2 - Math.PI / 2;
              const ratio = Math.min(1, ring.value / ring.max);
              const r = 28 + ratio * (maxR - 28);
              const x = cx + Math.cos(angle) * r;
              const y = cy + Math.sin(angle) * r;
              const lx = cx + Math.cos(angle) * (maxR + 18);
              const ly = cy + Math.sin(angle) * (maxR + 18);
              return (
                <g key={ring.key}>
                  <line x1={cx} y1={cy} x2={lx} y2={ly} className="radar-axis" />
                  <circle cx={x} cy={y} r={10 + ratio * 8} className={`radar-node ${ring.key}`} />
                  <text x={lx} y={ly} className="radar-label" textAnchor="middle" dominantBaseline="middle">
                    {ring.label} {ring.value}
                  </text>
                </g>
              );
            })}
            <circle cx={cx} cy={cy} r={10} className="radar-core" />
          </svg>
        </div>

        <div className="growth-bars">
          {proof?.comparison && proof.comparison.length > 0 ? (
            proof.comparison.map((item) => {
              const before = rank(item.before?.knowledgeStatus);
              const after = rank(item.after?.knowledgeStatus);
              return (
                <div key={item.questionId} className="growth-bar-row">
                  <div className="growth-bar-label">{shortQuestion(item.question)}</div>
                  <div className="growth-bar-track" aria-hidden="true">
                    <span className="bar before" style={{ width: `${(before / 2) * 100}%` }} />
                    <span className="bar after" style={{ width: `${(after / 2) * 100}%` }} />
                  </div>
                  <div className="muted">
                    {item.before?.knowledgeStatus ?? "—"} → {item.after?.knowledgeStatus ?? "—"}
                    {item.citationsDelta !== 0 ? ` · 引用 ${item.citationsDelta > 0 ? "+" : ""}${item.citationsDelta}` : ""}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="graph-empty compact">完成「记录基线 / 跑成长对比」后，这里会显示题级成长迁移。</div>
          )}
        </div>
      </div>
    </section>
  );
}

function rank(status?: string): number {
  if (status === "sufficient") return 2;
  if (status === "partial") return 1;
  return 0;
}

function shortQuestion(question: string): string {
  return question.length > 42 ? `${question.slice(0, 41)}…` : question;
}
