import { NavLink } from "react-router-dom";

export function AppNav({ mode }: { mode: "workspace" | "lab" }) {
  return (
    <header className={`topbar surface-${mode}`}>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          EA
        </span>
        <div className="brand-text">
          <span className="brand-name">Evo-Agent</span>
          <span className="brand-surface">
            {mode === "workspace" ? "使用台 · 调用认知资产" : "成长台 · 培养与证明"}
          </span>
        </div>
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
