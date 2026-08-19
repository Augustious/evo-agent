import { useCallback, useMemo, useState } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";

import { AgentCard } from "./AgentCard";
import { AgentDetailView } from "./AgentDetailView";
import { AgentList } from "./AgentList";
import { AppNav } from "./AppNav";
import { AskPanel } from "./AskPanel";
import { CommercialPanel } from "./CommercialPanel";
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
            使用已成长的认知资产问答 · 模型可替换 · 协作/导出去「成长」页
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
          <p className="lab-toolbar-meta muted">{data ? `${data.length} 个 Agent` : loading ? "加载中…" : ""}</p>
          <button className="refresh-btn" type="button" onClick={reload} disabled={loading} aria-label="刷新列表">
            {loading ? "刷新中…" : "刷新"}
          </button>
        </div>
        <ol className="lab-flow-hint" aria-label="新手流程">
          <li>选择或新建 Agent</li>
          <li>进入详情完成证明/EVO 认证</li>
          <li>在设置中生成 Token 或上架 Bundle</li>
        </ol>
        {loading && !data ? <div className="panel state-block">加载 Agent 列表…</div> : null}
        {error ? (
          <div className="panel state-block" data-tone="error">
            无法连接观察 API：{error}
          </div>
        ) : null}
        {!loading && !error ? (
          <AgentList
            agents={data ?? []}
            onCreated={reload}
            aside={<Phase4Panel agents={data ?? []} />}
          />
        ) : null}
      </section>
    </>
  );
}

type DetailTab = "proof" | "knowledge" | "learn" | "settings";

function LabDetailPage() {
  const { agentId = "" } = useParams();
  const loader = useCallback(() => fetchAgentDetail(agentId), [agentId]);
  const { data, error, loading, reload } = useAsync(loader);
  const [proof, setProof] = useState<GrowthProofState | null>(null);
  const [tab, setTab] = useState<DetailTab>("proof");
  const onProofChange = useCallback((next: GrowthProofState | null) => setProof(next), []);

  return (
    <>
      <AppNav mode="lab" />
      <section className="lab-page lab-detail-page">
        <div className="lab-toolbar">
          <div className="lab-toolbar-copy">
            {data ? (
              <>
                <h2 className="lab-page-title">
                  <span className="agent-code">{data.summary.shortName}</span>
                  {data.summary.name}
                </h2>
                <p>
                  {data.summary.domain}
                  {data.charter
                    ? ` · 课程 ${data.charter.curriculum.filter((item) => item.status === "done").length}/${data.charter.curriculum.length}`
                    : ""}
                  {data.llm ? ` · 算力 ${data.llm.provider}${data.llm.model ? `/${data.llm.model}` : ""}` : ""}
                </p>
              </>
            ) : (
              <h2 className="lab-page-title">Agent 详情</h2>
            )}
          </div>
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
          <div className="lab-detail-stack">
            <AgentDetailView
              agent={data}
              onGrew={reload}
              pane="overview"
              showBackLink
              compactOverview
            />
            <div className="lab-tabs lab-detail-tabs" role="tablist" aria-label="Agent 详情分区">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "proof"}
                className={tab === "proof" ? "lab-tab active" : "lab-tab"}
                onClick={() => setTab("proof")}
              >
                证明
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "knowledge"}
                className={tab === "knowledge" ? "lab-tab active" : "lab-tab"}
                onClick={() => setTab("knowledge")}
              >
                知识
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "learn"}
                className={tab === "learn" ? "lab-tab active" : "lab-tab"}
                onClick={() => setTab("learn")}
              >
                培养
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "settings"}
                className={tab === "settings" ? "lab-tab active" : "lab-tab"}
                onClick={() => setTab("settings")}
              >
                设置/商业化
              </button>
            </div>
            {tab === "proof" ? (
              <div className="lab-detail-pane" role="tabpanel">
                <GrowthProofPanel agentId={agentId} onProofChange={onProofChange} onCertified={reload} />
                <GrowthMapView metrics={data.summary.metrics} proof={proof} />
              </div>
            ) : null}
            {tab === "knowledge" ? (
              <div className="lab-detail-pane" role="tabpanel">
                <KnowledgeGraphView agentId={agentId} />
              </div>
            ) : null}
            {tab === "learn" ? (
              <div className="lab-detail-pane" role="tabpanel">
                <AgentDetailView agent={data} onGrew={reload} pane="learn" showBackLink={false} />
              </div>
            ) : null}
            {tab === "settings" ? (
              <div className="lab-detail-pane" role="tabpanel">
                <ol className="lab-flow-hint lab-flow-hint-compact" aria-label="商业化流程">
                  <li>先确认 EVO 证书</li>
                  <li>生成调用 Token</li>
                  <li>上架带证书 Bundle</li>
                </ol>
                <AgentDetailView agent={data} onGrew={reload} pane="settings" showBackLink={false} />
                <CommercialPanel agent={data} />
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}
