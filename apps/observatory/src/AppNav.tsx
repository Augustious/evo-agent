import { NavLink } from "react-router-dom";

export function AppNav({ mode }: { mode: "workspace" | "lab" }) {
  return (
    <header className={`topbar surface-${mode}`}>
      <div className="brand">
        <p className="brand-kicker">Evo-Agent</p>
        <h1>{mode === "workspace" ? "使用台" : "成长台"}</h1>
        <p>
          {mode === "workspace"
            ? "先选 Agent，再提问。答案带来源与图谱证据。"
            : "验证成长、协作编排、自治与审核。运维只在这里。"}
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
