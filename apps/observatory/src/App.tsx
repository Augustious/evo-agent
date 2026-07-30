import { useCallback, useMemo, useState } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";

import { AgentCard } from "./AgentCard";
import { AgentDetailView } from "./AgentDetailView";
import { AgentList } from "./AgentList";
import { AppNav } from "./AppNav";
import { AskPanel } from "./AskPanel";
import { GrowthMapView } from "./GrowthMapView";
import { GrowthProofPanel } from "./GrowthProofPanel";
import { KnowledgeGraphView } from "./KnowledgeGraphView";
import { Phase4Panel } from "./Phase4Panel";
import { fetchAgentDetail, fetchAgents } from "./api";
import { fetchCatalog, type GrowthProofState } from "./workspaceApi";
import { useAsync } from "./useAsync";

export function App() {
  return (
    <div className="app-shell">
      <Routes>
        <Route path="/" element={<Navigate to="/workspace" replace />} />
        <Route path="/workspace" element={<WorkspacePage />} />
        <Route path="/workspace/:agentId" element={<WorkspacePage />} />
        <Route path="/lab" element={<LabHomePage />} />
        <Route path="/lab/agents/:agentId" element={<LabDetailPage />} />
        <Route path="/agents/:agentId" element={<LegacyAgentRedirect />} />
      </Routes>
    </div>
  );
}

function LegacyAgentRedirect() {
  const { agentId = "" } = useParams();
  return <Navigate to={`/lab/agents/${encodeURIComponent(agentId)}`} replace />;
}

function WorkspacePage() {
  const { agentId } = useParams();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(fetchCatalog);
  const selectedId = agentId || data?.[0]?.id || "";
  const selected = useMemo(
    () => data?.find((card) => card.id === selectedId) ?? data?.[0] ?? null,
    [data, selectedId]
  );

  return (
    <>
      <AppNav mode="workspace" />
      <section className="workspace-page">
        <div className="workspace-toolbar">
          <p className="workspace-guide">
            <span>DW-1</span> 事件证据链 · <span>MACRO-1</span> 宏观语境 · 协作去「成长」页
          </p>
          <button className="refresh-btn" type="button" onClick={reload} disabled={loading}>
            {loading ? "刷新中…" : "刷新"}
          </button>
        </div>

        {loading && !data ? <div className="panel state-block">加载 Agent…</div> : null}
        {error ? (
          <div className="panel state-block" data-tone="error">
            无法连接 API：{error}
            <div style={{ marginTop: 8 }}>请先运行 `npm run qa:server`</div>
          </div>
        ) : null}

        {!loading && !error && data ? (
          <div className="workspace-layout">
            <div className="agent-pick-rail" role="listbox" aria-label="选择 Agent">
              {data.map((card) => (
                <AgentCard
                  key={card.id}
                  card={card}
                  selected={card.id === selected?.id}
                  onAsk={(id) => navigate(`/workspace/${encodeURIComponent(id)}`)}
                />
              ))}
            </div>
            {selected ? (
              <AskPanel
                agentId={selected.id}
                agentLabel={selected.shortName}
                learning={selected.status === "learning"}
                scenario={selected.scenarios[0]}
              />
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}

function LabHomePage() {
  const { data, error, loading, reload } = useAsync(fetchAgents);

  return (
    <>
      <AppNav mode="lab" />
      <section className="lab-page">
        <div className="lab-toolbar">
          <p className="lab-toolbar-copy">先看 Agent，再协作 / 自治 / 审核。点 Agent 进入成长证明与图谱。</p>
          <button className="refresh-btn" type="button" onClick={reload} disabled={loading}>
            {loading ? "刷新中…" : "刷新"}
          </button>
        </div>
        {loading && !data ? <div className="panel state-block">加载 Agent 列表…</div> : null}
        {error ? (
          <div className="panel state-block" data-tone="error">
            无法连接观察 API：{error}
          </div>
        ) : null}
        {!loading && !error ? (
          <div className="lab-stack">
            <AgentList agents={data ?? []} onCreated={reload} />
            <Phase4Panel agents={data ?? []} />
          </div>
        ) : null}
      </section>
    </>
  );
}

function LabDetailPage() {
  const { agentId = "" } = useParams();
  const loader = useCallback(() => fetchAgentDetail(agentId), [agentId]);
  const { data, error, loading, reload } = useAsync(loader);
  const [proof, setProof] = useState<GrowthProofState | null>(null);
  const onProofChange = useCallback((next: GrowthProofState | null) => setProof(next), []);

  return (
    <>
      <AppNav mode="lab" />
      <section>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <button className="refresh-btn" type="button" onClick={reload} disabled={loading}>
            {loading ? "刷新中…" : "刷新"}
          </button>
        </div>
        {loading && !data ? <div className="panel state-block">加载 Agent 详情…</div> : null}
        {error ? (
          <div className="panel state-block" data-tone="error">
            {error}
          </div>
        ) : null}
        {data ? (
          <div className="lab-page lab-detail-stack">
            <GrowthMapView metrics={data.summary.metrics} proof={proof} />
            <KnowledgeGraphView agentId={agentId} />
            <GrowthProofPanel agentId={agentId} onProofChange={onProofChange} />
            <AgentDetailView agent={data} onGrew={reload} />
          </div>
        ) : null}
      </section>
    </>
  );
}
