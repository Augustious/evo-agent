import { Link } from "react-router-dom";

import type { AgentCatalogCard } from "./workspaceApi";

const STATUS_LABEL = {
  idle: "空闲",
  learning: "学习中",
  blocked: "阻塞",
  failed: "失败"
} as const;

export function AgentCard({
  card,
  selected,
  onAsk
}: {
  card: AgentCatalogCard;
  selected?: boolean;
  onAsk: (agentId: string) => void;
}) {
  return (
    <button
      type="button"
      className={`agent-pick ${selected ? "selected" : ""}`}
      data-status={card.status}
      onClick={() => onAsk(card.id)}
      aria-pressed={selected}
    >
      <div className="agent-pick-top">
        <span className="agent-pick-code">{card.shortName}</span>
        {card.evolution ? (
          <span
            className="evo-badge"
            title={`进化认证 ${card.evolution.stage.toUpperCase()} · 真实训练已核验`}
          >
            {card.evolution.stage.toUpperCase()}
          </span>
        ) : null}
        <span className="status-pill" data-status={card.status}>
          {STATUS_LABEL[card.status]}
        </span>
      </div>
      <strong className="agent-pick-name">{card.name}</strong>
      <p className="agent-pick-scene">{card.scenarios[0] || card.domain}</p>
      <div className="agent-pick-metrics">
        <span>{card.metrics.memoryChunks} 记忆</span>
        <span>{card.metrics.graphEntities} 实体</span>
      </div>
      {selected ? (
        <Link
          className="agent-pick-lab"
          to={`/lab/agents/${encodeURIComponent(card.id)}`}
          onClick={(event) => event.stopPropagation()}
        >
          任务证明 →
        </Link>
      ) : null}
    </button>
  );
}
