import { NavLink } from "react-router-dom";

export function AppNav({ mode }: { mode: "workspace" | "lab" }) {
  return (
    <header className={`topbar surface-${mode}`}>
      <div className="brand">
        <p className="brand-kicker">Evo-Agent</p>
        <h1>{mode === "workspace" ? "使用台" : "成长台"}</h1>
        <p>
          {mode === "workspace"
            ? "用 Agent 已沉淀的认知资产提问；模型只是可替换算力。"
            : "培养与证明 Agent 认知资产。"}
        </p>
      </div>
      <nav className="surface-nav" aria-label="主表面切换">
        <NavLink to="/workspace" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
          使用
        </NavLink>
        <NavLink to="/lab" className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
          成长
        </NavLink>
      </nav>
    </header>
  );
}
