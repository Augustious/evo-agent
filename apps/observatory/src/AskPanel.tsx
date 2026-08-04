import { useState } from "react";
import type { FormEvent } from "react";

import { askAgent, type AskResult } from "./workspaceApi";

export function AskPanel({
  agentId,
  agentLabel,
  learning,
  scenario
}: {
  agentId: string;
  agentLabel: string;
  learning?: boolean;
  scenario?: string;
}) {
  const [question, setQuestion] = useState("Federal Reserve rate decision impact on Asian equities");
  const [research, setResearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResult | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const answer = await askAgent(agentId, {
        question: question.trim(),
        research
      });
      setResult(answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ask-shell panel">
      <div className="ask-shell-head">
        <div>
          <p className="ask-kicker">向 {agentLabel} 提问</p>
          <h2>{scenario || "记忆优先问答"}</h2>
        </div>
        {learning ? <span className="status-pill" data-status="learning">学习中</span> : null}
      </div>

      <form className="ask-composer" onSubmit={onSubmit}>
        <textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          rows={4}
          required
          disabled={busy}
          placeholder="输入你要核验的事件或问题…"
          aria-label="问题"
        />
        <div className="ask-toolbar">
          <label className="switch-row">
            <input
              type="checkbox"
              checked={research}
              onChange={(event) => setResearch(event.target.checked)}
              disabled={busy}
            />
            <span>记忆不足时受控补搜</span>
          </label>
          <button className="primary-btn ask-submit" type="submit" disabled={busy || !question.trim()}>
            {busy ? "检索中…" : "提问"}
          </button>
        </div>
      </form>

      {error ? <p className="form-error">{error}</p> : null}
      {result ? <AskResultView result={result} /> : (
        <p className="ask-placeholder">答案会显示结论、置信度、引用与图谱证据。</p>
      )}
    </section>
  );
}

function AskResultView({ result }: { result: AskResult }) {
  return (
    <div className="ask-result">
      <div className="ask-meta-row">
        <span className={`knowledge-chip status-${result.knowledgeStatus}`}>{result.knowledgeStatus}</span>
        <span className="knowledge-chip">置信度 {result.confidence}</span>
        <span className="knowledge-chip">{result.citations.length} 引用</span>
        <span className="knowledge-chip">{result.graphEvidence.length} 图谱</span>
        {result.llm ? (
          <span className="knowledge-chip">
            算力 {result.llm.provider}/{result.llm.model}
          </span>
        ) : null}
      </div>

      <article className="ask-answer-block">
        <h3>结论</h3>
        <p>{result.answer}</p>
      </article>

      <div className="ask-evidence-grid">
        <section>
          <h3>引用</h3>
          {result.citations.length === 0 ? <p className="muted">暂无记忆引用。</p> : null}
          <ul className="evidence-list">
            {result.citations.slice(0, 6).map((citation) => (
              <li key={citation.chunkId}>
                <strong>{citation.sourceName || citation.title || citation.kind}</strong>
                <p>{citation.text}</p>
                {citation.url ? (
                  <a href={citation.url} target="_blank" rel="noreferrer">
                    来源链接
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>图谱证据</h3>
          {result.graphEvidence.length === 0 ? <p className="muted">本题未命中图谱关系。</p> : null}
          <ul className="evidence-list">
            {result.graphEvidence.slice(0, 6).map((item, index) => (
              <li key={`${item.type || "g"}-${index}`}>
                <strong>{item.type || "graph"}</strong>
                <p>{item.summary || item.text || "图谱命中"}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
