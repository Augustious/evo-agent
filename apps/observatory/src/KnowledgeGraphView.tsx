import { useCallback, useMemo } from "react";

import { fetchAgentGraph, type GraphEntityView, type GraphRelationView } from "./graphApi";
import { useAsync } from "./useAsync";

const WIDTH = 640;
const HEIGHT = 420;

export function KnowledgeGraphView({ agentId }: { agentId: string }) {
  const loader = useCallback(() => fetchAgentGraph(agentId), [agentId]);
  const { data, error, loading, reload } = useAsync(loader);

  const layout = useMemo(() => {
    if (!data || data.entities.length === 0) {
      return {
        nodes: [] as Array<GraphEntityView & { x: number; y: number }>,
        edges: [] as Array<{
          relation: GraphRelationView;
          x1: number;
          y1: number;
          x2: number;
          y2: number;
        }>
      };
    }
    const cx = WIDTH / 2;
    const cy = HEIGHT / 2;
    const radius = Math.min(WIDTH, HEIGHT) * 0.34;
    const nodes = data.entities.map((entity, index) => {
      const angle = (index / Math.max(data.entities.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const ring = entity.type === "organization" || entity.type === "institution" ? 1 : 0.82;
      return {
        ...entity,
        x: cx + Math.cos(angle) * radius * ring,
        y: cy + Math.sin(angle) * radius * ring
      };
    });
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const edges = data.relations
      .map((relation) => {
        const from = byId.get(relation.fromEntityId);
        const to = byId.get(relation.toEntityId);
        if (!from || !to) return null;
        return { relation, x1: from.x, y1: from.y, x2: to.x, y2: to.y };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    return { nodes, edges };
  }, [data]);

  return (
    <section className="panel section graph-panel">
      <div className="output-head">
        <div>
          <h3 style={{ margin: 0 }}>知识图谱</h3>
          <p className="muted" style={{ margin: "6px 0 0" }}>
            实体与关系的空间视图；冲突边以玫红标出。最多展示 40 实体 / 80 关系。
          </p>
        </div>
        <button className="refresh-btn" type="button" onClick={reload} disabled={loading}>
          {loading ? "刷新中…" : "刷新图谱"}
        </button>
      </div>

      {error ? <p className="muted">{error}</p> : null}
      {loading && !data ? <div className="graph-empty">加载知识图谱…</div> : null}
      {data && data.entities.length === 0 ? (
        <div className="graph-empty">尚无图谱节点。启动一轮学习后，实体会在此展开。</div>
      ) : null}

      {data && data.entities.length > 0 ? (
        <>
          <div className="graph-legend" aria-label="图例">
            <span>
              <i className="dot entity" />实体 {data.totals.entities}
            </span>
            <span>
              <i className="dot relation" />关系 {data.totals.relations}
            </span>
            <span>
              <i className="dot conflict" />冲突 {data.totals.conflicts}
            </span>
          </div>
          <div className="graph-stage">
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="知识图谱可视化">
              <defs>
                <radialGradient id="graphGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(15,107,92,0.16)" />
                  <stop offset="100%" stopColor="rgba(15,107,92,0)" />
                </radialGradient>
              </defs>
              <circle cx={WIDTH / 2} cy={HEIGHT / 2} r={168} fill="url(#graphGlow)" />
              {layout.edges.map((edge) => (
                <g key={edge.relation.id}>
                  <line
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    className={edge.relation.status === "conflict" ? "edge conflict" : "edge"}
                  />
                  <text
                    x={(edge.x1 + edge.x2) / 2}
                    y={(edge.y1 + edge.y2) / 2 - 4}
                    className="edge-label"
                  >
                    {edge.relation.type}
                  </text>
                </g>
              ))}
              {layout.nodes.map((node) => (
                <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                  <circle r={18} className={`node-core type-${sanitize(node.type)}`} />
                  <text y={4} textAnchor="middle" className="node-label">
                    {truncate(node.name, 10)}
                  </text>
                  <title>
                    {node.name} · {node.type}
                  </title>
                </g>
              ))}
            </svg>
          </div>
          <ul className="graph-entity-rail">
            {data.entities.slice(0, 12).map((entity) => (
              <li key={entity.id}>
                <strong>{entity.name}</strong>
                <span className="muted">{entity.type}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function sanitize(type: string): string {
  return type.replace(/[^a-z0-9_-]/gi, "") || "other";
}
