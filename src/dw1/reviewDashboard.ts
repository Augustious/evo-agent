import type { ControlledResearchAnswer } from "./memoryResearch.js";
import { assessSourcesQuality, type PageQualityAssessment } from "./pageQuality.js";
import type { SmokeRunRecord } from "./smokeHistory.js";
import type {
  Confidence,
  ExtractedFact,
  FactExtractionMethod,
  GraphEntity,
  GraphRelation,
  KnowledgeStatus,
  MemoryAnswer,
  MemoryAnswerCitation,
  NewsReport,
  NewsTask,
  NewsTaskStatus,
  RetrievedGraphEvidence,
  RetrievedMemory,
  SourceDocument,
  SourceTier,
  VerificationResult
} from "./types.js";

export interface ReviewMemoryQaCitationView {
  chunkId: string;
  text: string;
  score: number;
  kind: MemoryAnswerCitation["kind"];
  title?: string;
  url?: string;
  sourceName?: string;
}

export interface ReviewMemoryQaResearchView {
  performed: boolean;
  rounds: number;
  initialKnowledgeStatus: KnowledgeStatus;
  queriesUsed: string[];
  newSourceCount: number;
  newFactCount: number;
  supplementedFromSearch: string[];
  notes: string[];
}

export interface ReviewMemoryQaGraphHitView {
  entityName: string;
  entityType: string;
  score: number;
  description?: string;
  relationSummary: string;
  conflictEvidence?: string;
}

export interface ReviewMemoryQaSnapshot {
  question: string;
  knowledgeStatus: KnowledgeStatus;
  confidence: Confidence;
  answer: string;
  knownFromMemory: string[];
  knowledgeGaps: string[];
  citations: ReviewMemoryQaCitationView[];
  suggestedLearningQueries: string[];
  graphEvidence: ReviewMemoryQaGraphHitView[];
  research?: ReviewMemoryQaResearchView;
}

export interface ReviewGraphSnapshot {
  entityCount: number;
  relationCount: number;
  conflictRelationCount: number;
  topEntities: GraphEntity[];
  topRelations: GraphRelation[];
}

export interface ReviewDashboardInput {
  tasks: NewsTask[];
  sources: SourceDocument[];
  facts: ExtractedFact[];
  verificationResults: VerificationResult[];
  memoryHits?: RetrievedMemory[];
  reports?: NewsReport[];
  smokeHistory?: SmokeRunRecord[];
  memoryQa?: ReviewMemoryQaSnapshot;
  graph?: ReviewGraphSnapshot;
}

export interface ReviewDashboardModel {
  generatedAt: string;
  taskStatusCounts: Record<NewsTaskStatus, number>;
  sourceTierCounts: Partial<Record<SourceTier, number>>;
  factMethodCounts: Record<FactExtractionMethod, number>;
  conflictCount: number;
  singleSourceCount: number;
  lowConfidenceCount: number;
  topSources: SourceDocument[];
  pageQuality: PageQualityAssessment[];
  flaggedFacts: ExtractedFact[];
  memoryHits: RetrievedMemory[];
  reports: NewsReport[];
  smokeHistory: SmokeRunRecord[];
  memoryQa?: ReviewMemoryQaSnapshot;
  graph?: ReviewGraphSnapshot;
}

export function toReviewMemoryQaSnapshot(
  answer: MemoryAnswer | ControlledResearchAnswer
): ReviewMemoryQaSnapshot {
  const research = isControlledResearchAnswer(answer)
    ? {
        performed: answer.researchPerformed,
        rounds: answer.researchRounds,
        initialKnowledgeStatus: answer.initialKnowledgeStatus,
        queriesUsed: answer.queriesUsed,
        newSourceCount: answer.newSourceIds.length,
        newFactCount: answer.newFactIds.length,
        supplementedFromSearch: answer.supplementedFromSearch,
        notes: answer.researchNotes
      }
    : undefined;

  return {
    question: answer.question,
    knowledgeStatus: answer.knowledgeStatus,
    confidence: answer.confidence,
    answer: answer.answer,
    knownFromMemory: answer.knownFromMemory,
    knowledgeGaps: answer.knowledgeGaps,
    citations: answer.citations.map((citation) => ({
      chunkId: citation.chunkId,
      text: citation.text,
      score: citation.score,
      kind: citation.kind,
      title: citation.title,
      url: citation.url,
      sourceName: citation.sourceName
    })),
    suggestedLearningQueries: answer.suggestedLearningQueries,
    graphEvidence: (answer.graphEvidence ?? []).map((hit) => toGraphHitView(hit)),
    research
  };
}

function toGraphHitView(hit: RetrievedGraphEvidence): ReviewMemoryQaGraphHitView {
  const relationSummary =
    hit.relations.length === 0
      ? "无直接关系边"
      : hit.relations
          .slice(0, 3)
          .map((relation) => `${relation.type}${relation.status === "conflict" ? "(conflict)" : ""}`)
          .join(", ");
  const conflict = hit.relations.find((relation) => relation.status === "conflict");
  return {
    entityName: hit.entity.name,
    entityType: hit.entity.type,
    score: hit.score,
    description: hit.entity.description,
    relationSummary,
    conflictEvidence: conflict?.evidence
  };
}

export function buildReviewDashboard(input: ReviewDashboardInput): ReviewDashboardModel {
  const conflictFactIds = new Set(input.verificationResults.flatMap((result) => result.conflictingFactIds));
  const singleSourceFactIds = new Set(
    input.verificationResults
      .filter((result) => result.status === "single_source")
      .flatMap((result) => result.supportingFactIds)
  );

  return {
    generatedAt: new Date().toISOString(),
    taskStatusCounts: countBy(input.tasks, (task) => task.status, NEWS_TASK_STATUSES),
    sourceTierCounts: countBy(input.sources, (source) => source.tier),
    factMethodCounts: countBy(input.facts, (fact) => fact.extractionMethod ?? "heuristic", FACT_METHODS),
    conflictCount: input.verificationResults.filter((result) => result.status === "conflicting").length,
    singleSourceCount: input.verificationResults.filter((result) => result.status === "single_source").length,
    lowConfidenceCount: input.facts.filter((fact) => fact.confidence === "low").length,
    topSources: input.sources.slice(0, 8),
    pageQuality: assessSourcesQuality(input.sources),
    flaggedFacts: input.facts.filter(
      (fact) => conflictFactIds.has(fact.id) || singleSourceFactIds.has(fact.id) || fact.extractionMethod === "llm_fallback"
    ),
    memoryHits: input.memoryHits ?? [],
    reports: input.reports ?? [],
    smokeHistory: input.smokeHistory ?? [],
    memoryQa: input.memoryQa,
    graph: input.graph
  };
}

function isControlledResearchAnswer(
  answer: MemoryAnswer | ControlledResearchAnswer
): answer is ControlledResearchAnswer {
  return "researchPerformed" in answer;
}

export function renderReviewDashboardHtml(model: ReviewDashboardModel): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>DW-1 Review Dashboard</title>
  <style>
    :root { color-scheme: light; --bg: #f8fafc; --card: #ffffff; --text: #0f172a; --muted: #475569; --line: #e2e8f0; --accent: #1d4ed8; --risk: #b91c1c; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    main { max-width: 1180px; margin: 0 auto; padding: 32px 20px; }
    header { margin-bottom: 24px; }
    h1 { margin: 0 0 8px; font-size: 28px; letter-spacing: -0.03em; }
    h2 { margin: 0 0 14px; font-size: 18px; }
    p { color: var(--muted); }
    .grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
    .card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 18px; box-shadow: 0 1px 2px rgb(15 23 42 / 0.04); }
    .metric { font-size: 30px; font-weight: 700; color: var(--accent); }
    .label { color: var(--muted); font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; border-bottom: 1px solid var(--line); padding: 10px 8px; vertical-align: top; }
    th { color: var(--muted); font-weight: 600; }
    .tag { display: inline-block; border: 1px solid var(--line); border-radius: 999px; padding: 2px 8px; font-size: 12px; color: var(--muted); }
    .risk { color: var(--risk); font-weight: 600; }
    .stack { display: grid; gap: 16px; margin-top: 16px; }
    .toolbar { display: grid; gap: 12px; grid-template-columns: minmax(180px, 1fr) repeat(2, minmax(160px, 220px)); margin: 16px 0; }
    input, select { width: 100%; border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; font: inherit; background: #fff; color: var(--text); }
    details summary { cursor: pointer; font-weight: 600; }
    details p { margin: 8px 0 4px; }
    a { color: var(--accent); }
    [hidden] { display: none !important; }
    .trend-toolbar { display: grid; gap: 12px; grid-template-columns: minmax(160px, 220px) 1fr; margin-bottom: 12px; align-items: end; }
    .compare-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); margin-top: 12px; }
    .compare-card { border: 1px solid var(--line); border-radius: 12px; padding: 12px; background: #f8fafc; }
    .compare-card h3 { margin: 0 0 8px; font-size: 15px; }
    .compare-metric { font-size: 22px; font-weight: 700; color: var(--accent); }
    .delta-up { color: #047857; }
    .delta-down { color: var(--risk); }
    .check { width: auto; margin-right: 6px; }
    .qa-meta { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 12px; }
    .qa-answer { white-space: pre-wrap; line-height: 1.5; font-size: 14px; color: var(--text); background: #f8fafc; border: 1px solid var(--line); border-radius: 12px; padding: 12px; }
    .qa-list { margin: 0; padding-left: 18px; color: var(--text); }
    .qa-list li { margin: 4px 0; }
    .qa-toolbar { display: grid; gap: 12px; grid-template-columns: minmax(160px, 1fr) minmax(160px, 1fr) auto; margin: 12px 0; align-items: end; }
    @media (max-width: 640px) { main { padding: 20px 12px; } table { font-size: 12px; } }
    @media (max-width: 780px) { .toolbar, .trend-toolbar, .qa-toolbar { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>DW-1 审阅面板</h1>
      <p>生成时间：${escapeHtml(model.generatedAt)}。用于审阅来源质量、事实通道、冲突风险、记忆问答/补搜、记忆命中和报道版本。</p>
    </header>
    <section class="grid" aria-label="核心指标">
      ${metricCard("冲突事实组", model.conflictCount.toString())}
      ${metricCard("单源事实组", model.singleSourceCount.toString())}
      ${metricCard("低置信事实", model.lowConfidenceCount.toString())}
      ${metricCard("记忆命中", model.memoryHits.length.toString())}
      ${metricCard("图谱实体", (model.graph?.entityCount ?? 0).toString())}
    </section>
    ${memoryQaSection(model.memoryQa)}
    ${graphSection(model.graph)}
    <section class="toolbar card" aria-label="审阅筛选">
      <label>
        <span class="label">关键词</span>
        <input data-review-filter="query" type="search" placeholder="搜索来源、事实、报告..." aria-label="搜索审阅内容">
      </label>
      <label>
        <span class="label">事实通道</span>
        <select data-review-filter="method" aria-label="按事实通道筛选">
          <option value="">全部通道</option>
          <option value="heuristic">heuristic</option>
          <option value="llm">llm</option>
          <option value="llm_fallback">llm_fallback</option>
        </select>
      </label>
      <label>
        <span class="label">质量标记</span>
        <select data-review-filter="quality" aria-label="按页面质量标记筛选">
          <option value="">全部质量</option>
          <option value="clean">clean</option>
          <option value="short_text">short_text</option>
          <option value="navigation_noise">navigation_noise</option>
          <option value="boilerplate_heavy">boilerplate_heavy</option>
          <option value="weak_summary">weak_summary</option>
          <option value="podcast_or_audio">podcast_or_audio</option>
          <option value="aggregator_page">aggregator_page</option>
          <option value="definition_page">definition_page</option>
        </select>
      </label>
    </section>
    <section class="stack">
      ${countsCard("任务状态", model.taskStatusCounts)}
      ${countsCard("来源等级", model.sourceTierCounts)}
      ${countsCard("事实抽取通道", model.factMethodCounts)}
      ${sourcesTable(model.topSources, model.pageQuality)}
      ${factsTable(model.flaggedFacts)}
      ${memoryTable(model.memoryHits)}
      ${reportsTable(model.reports)}
      ${smokeTrendsTable(model.smokeHistory)}
    </section>
  </main>
  <script>
    const filters = {
      query: document.querySelector('[data-review-filter="query"]'),
      method: document.querySelector('[data-review-filter="method"]'),
      quality: document.querySelector('[data-review-filter="quality"]')
    };
    function applyFilters() {
      const query = filters.query.value.trim().toLowerCase();
      const method = filters.method.value;
      const quality = filters.quality.value;
      document.querySelectorAll('[data-review-row]').forEach((row) => {
        const textMatch = !query || row.dataset.search.includes(query);
        const methodMatch = !method || row.dataset.method === method || row.dataset.method === "";
        const qualityMatch = !quality || row.dataset.qualityFlags.split(",").includes(quality);
        row.hidden = !(textMatch && methodMatch && qualityMatch);
      });
    }
    Object.values(filters).forEach((input) => input.addEventListener("input", applyFilters));

    const smokeFilter = document.querySelector('[data-smoke-filter="filter"]');
    const compareBoxes = Array.from(document.querySelectorAll('[data-smoke-compare]'));
    const comparePanel = document.querySelector('[data-smoke-compare-panel]');
    function applySmokeFilter() {
      const filter = smokeFilter ? smokeFilter.value : "";
      document.querySelectorAll('[data-smoke-row]').forEach((row) => {
        row.hidden = !!(filter && row.dataset.smokeFilter !== filter);
      });
      updateSmokeCompare();
    }
    function selectedSmokeRows() {
      return compareBoxes
        .filter((box) => box.checked)
        .map((box) => box.closest('[data-smoke-row]'))
        .filter(Boolean)
        .filter((row) => !row.hidden);
    }
    function updateSmokeCompare() {
      if (!comparePanel) return;
      const selected = selectedSmokeRows().slice(0, 2);
      compareBoxes.forEach((box) => {
        const row = box.closest('[data-smoke-row]');
        box.disabled = selected.length >= 2 && !box.checked;
        if (row && row.hidden) {
          box.checked = false;
        }
      });
      const visibleSelected = selectedSmokeRows().slice(0, 2);
      if (visibleSelected.length === 0) {
        comparePanel.innerHTML = '<p class="label">勾选最多 2 次运行以对比成功率与平均质量。</p>';
        return;
      }
      const cards = visibleSelected.map((row) => {
        return '<article class="compare-card"><h3>' + row.dataset.smokeAt + '</h3>' +
          '<div class="label">过滤：' + row.dataset.smokeFilter + '</div>' +
          '<div class="compare-metric">' + row.dataset.smokeSuccess + '</div>' +
          '<div class="label">成功场景</div>' +
          '<div class="compare-metric" style="margin-top:8px">' + row.dataset.smokeQuality + '</div>' +
          '<div class="label">平均质量</div></article>';
      }).join('');
      let delta = '';
      if (visibleSelected.length === 2) {
        const qualityDelta = Number(visibleSelected[0].dataset.smokeQuality) - Number(visibleSelected[1].dataset.smokeQuality);
        const successDelta = Number(visibleSelected[0].dataset.smokeSuccessRate) - Number(visibleSelected[1].dataset.smokeSuccessRate);
        const qualityClass = qualityDelta >= 0 ? 'delta-up' : 'delta-down';
        const successClass = successDelta >= 0 ? 'delta-up' : 'delta-down';
        delta = '<article class="compare-card"><h3>Delta (先选 - 后选)</h3>' +
          '<div class="compare-metric ' + successClass + '">' + (successDelta >= 0 ? '+' : '') + successDelta.toFixed(0) + '%</div>' +
          '<div class="label">成功率差</div>' +
          '<div class="compare-metric ' + qualityClass + '" style="margin-top:8px">' + (qualityDelta >= 0 ? '+' : '') + qualityDelta.toFixed(1) + '</div>' +
          '<div class="label">平均质量差</div></article>';
      }
      comparePanel.innerHTML = '<div class="compare-grid">' + cards + delta + '</div>';
    }
    if (smokeFilter) smokeFilter.addEventListener('input', applySmokeFilter);
    compareBoxes.forEach((box) => box.addEventListener('change', updateSmokeCompare));
    applySmokeFilter();

    const qaCitationFilter = document.querySelector('[data-qa-filter="citation"]');
    const qaGraphFilter = document.querySelector('[data-qa-filter="graph"]');
    const qaResearchToggle = document.querySelector('[data-qa-toggle="research"]');
    const qaResearchPanel = document.querySelector('[data-qa-research]');
    function applyQaCitationFilter() {
      const query = qaCitationFilter ? qaCitationFilter.value.trim().toLowerCase() : '';
      document.querySelectorAll('[data-qa-citation]').forEach((row) => {
        row.hidden = !!(query && !(row.dataset.search || '').includes(query));
      });
    }
    function applyQaGraphFilter() {
      const query = qaGraphFilter ? qaGraphFilter.value.trim().toLowerCase() : '';
      document.querySelectorAll('[data-qa-graph]').forEach((row) => {
        row.hidden = !!(query && !(row.dataset.search || '').includes(query));
      });
    }
    if (qaCitationFilter) qaCitationFilter.addEventListener('input', applyQaCitationFilter);
    if (qaGraphFilter) qaGraphFilter.addEventListener('input', applyQaGraphFilter);
    if (qaResearchToggle && qaResearchPanel) {
      qaResearchToggle.addEventListener('change', () => {
        qaResearchPanel.hidden = !qaResearchToggle.checked;
      });
    }
  </script>
</body>
</html>`;
}

const NEWS_TASK_STATUSES: NewsTaskStatus[] = ["pending", "in_progress", "blocked", "completed", "failed"];
const FACT_METHODS: FactExtractionMethod[] = ["heuristic", "llm", "llm_fallback"];

function metricCard(label: string, value: string): string {
  return `<article class="card"><div class="metric">${escapeHtml(value)}</div><div class="label">${escapeHtml(label)}</div></article>`;
}

function memoryQaSection(memoryQa: ReviewMemoryQaSnapshot | undefined): string {
  if (!memoryQa) {
    return `<section class="card" aria-label="记忆问答">
      <h2>记忆问答 / 受控补搜</h2>
      <p class="label">尚未挂载问答快照。请通过 CLI（如 <code>smoke:dw1-review</code>）运行记忆问答或受控补搜后写入本面板。静态 HTML 不在浏览器内发起实时搜索，以避免暴露 API Key。</p>
    </section>`;
  }

  const known = listItems(memoryQa.knownFromMemory, "暂无已知记忆结论");
  const gaps = listItems(memoryQa.knowledgeGaps, "无显著缺口");
  const suggestions = listItems(memoryQa.suggestedLearningQueries, "无建议查询");
  const citations = memoryQa.citations
    .map((citation) => {
      const label = citation.title ?? citation.sourceName ?? citation.chunkId;
      const link = citation.url
        ? `<a href="${escapeHtml(citation.url)}">${escapeHtml(citation.url)}</a>`
        : "<span class=\"label\">无 URL</span>";
      const searchable = `${citation.text} ${label} ${citation.kind} ${citation.sourceName ?? ""}`.toLowerCase();
      return `<tr data-qa-citation data-search="${escapeHtml(searchable)}"><td><span class="tag">${escapeHtml(citation.kind)}</span></td><td>${citation.score.toFixed(2)}</td><td><details><summary>${escapeHtml(label)}</summary><p>${escapeHtml(citation.text)}</p>${link}</details></td></tr>`;
    })
    .join("");
  const graphHits = (memoryQa.graphEvidence ?? [])
    .map((hit) => {
      const searchable = `${hit.entityName} ${hit.entityType} ${hit.relationSummary} ${hit.description ?? ""} ${hit.conflictEvidence ?? ""}`.toLowerCase();
      const conflict = hit.conflictEvidence
        ? `<p class="risk">冲突：${escapeHtml(hit.conflictEvidence)}</p>`
        : "";
      return `<tr data-qa-graph data-search="${escapeHtml(searchable)}"><td><span class="tag">${escapeHtml(hit.entityType)}</span></td><td>${hit.score.toFixed(2)}</td><td><details><summary>${escapeHtml(hit.entityName)}</summary><p>${escapeHtml(hit.description ?? "无描述")}</p><p>关系：${escapeHtml(hit.relationSummary)}</p>${conflict}</details></td></tr>`;
    })
    .join("");

  const research = memoryQa.research;
  const researchPanel = research
    ? `<div data-qa-research hidden>
        <div class="qa-meta">
          <span class="tag">researchPerformed=${research.performed}</span>
          <span class="tag">rounds=${research.rounds}</span>
          <span class="tag">initial=${escapeHtml(research.initialKnowledgeStatus)}</span>
          <span class="tag">newSources=${research.newSourceCount}</span>
          <span class="tag">newFacts=${research.newFactCount}</span>
        </div>
        <h3>补搜查询</h3>
        ${listItems(research.queriesUsed, "本轮未使用查询")}
        <h3>补搜新增结论</h3>
        ${listItems(research.supplementedFromSearch, "无新增可陈述结论")}
        <h3>补搜备注</h3>
        ${listItems(research.notes, "无备注")}
      </div>`
    : `<p class="label">本次快照未包含受控补搜元数据（可能为纯记忆问答）。</p>`;

  return `<section class="card" aria-label="记忆问答">
    <h2>记忆问答 / 受控补搜</h2>
    <p class="label">展示最近一次 CLI 生成的问答快照；面板内可筛选引用与图谱命中，并展开补搜细节，不会在浏览器中实时调用搜索 API。</p>
    <div class="qa-meta">
      <span class="tag">status=${escapeHtml(memoryQa.knowledgeStatus)}</span>
      <span class="tag">confidence=${escapeHtml(memoryQa.confidence)}</span>
      <span class="tag">citations=${memoryQa.citations.length}</span>
      <span class="tag">graphHits=${(memoryQa.graphEvidence ?? []).length}</span>
      ${research ? `<span class="tag">research=${research.performed ? "yes" : "no"}</span>` : ""}
    </div>
    <p><strong>问题：</strong>${escapeHtml(memoryQa.question || "（空问题）")}</p>
    <div class="qa-answer">${escapeHtml(memoryQa.answer)}</div>
    <div class="qa-toolbar">
      <label>
        <span class="label">筛选引用</span>
        <input data-qa-filter="citation" type="search" placeholder="按引用文本/来源筛选..." aria-label="筛选记忆问答引用">
      </label>
      <label>
        <span class="label">筛选图谱命中</span>
        <input data-qa-filter="graph" type="search" placeholder="按实体/关系筛选..." aria-label="筛选图谱命中">
      </label>
      ${
        research
          ? `<label class="label"><input class="check" data-qa-toggle="research" type="checkbox"> 显示补搜元数据</label>`
          : `<span class="label">无补搜元数据</span>`
      }
    </div>
    <h3>已知记忆结论</h3>
    ${known}
    <h3>知识缺口</h3>
    ${gaps}
    <h3>建议学习查询</h3>
    ${suggestions}
    <h3>引用</h3>
    <table><thead><tr><th>类型</th><th>得分</th><th>内容</th></tr></thead><tbody>${citations || emptyRow(3)}</tbody></table>
    <h3>图谱命中</h3>
    <table><thead><tr><th>类型</th><th>得分</th><th>实体</th></tr></thead><tbody>${graphHits || emptyRow(3)}</tbody></table>
    ${researchPanel}
  </section>`;
}

function listItems(values: string[], emptyLabel: string): string {
  if (values.length === 0) {
    return `<p class="label">${escapeHtml(emptyLabel)}</p>`;
  }
  return `<ul class="qa-list">${values.map((value) => `<li>${escapeHtml(value)}</li>`).join("")}</ul>`;
}

function graphSection(graph: ReviewGraphSnapshot | undefined): string {
  if (!graph) {
    return `<section class="card" aria-label="知识图谱">
      <h2>轻量 GraphRAG</h2>
      <p class="label">尚未挂载图谱快照。可通过事实入库生成实体/关系后导出到本面板。</p>
    </section>`;
  }

  const entityRows = graph.topEntities
    .map(
      (entity) =>
        `<tr><td><span class="tag">${escapeHtml(entity.type)}</span></td><td>${escapeHtml(entity.name)}</td><td>${escapeHtml(entity.confidence)}</td><td>${escapeHtml((entity.description ?? "").slice(0, 120))}</td></tr>`
    )
    .join("");
  const relationRows = graph.topRelations
    .map(
      (relation) =>
        `<tr><td><span class="tag">${escapeHtml(relation.type)}</span></td><td>${escapeHtml(relation.status)}</td><td>${escapeHtml(relation.fromEntityId)}</td><td>${escapeHtml(relation.toEntityId)}</td><td>${escapeHtml(relation.evidence.slice(0, 120))}</td></tr>`
    )
    .join("");

  return `<section class="card" aria-label="知识图谱">
    <h2>轻量 GraphRAG</h2>
    <div class="qa-meta">
      <span class="tag">entities=${graph.entityCount}</span>
      <span class="tag">relations=${graph.relationCount}</span>
      <span class="tag">conflicts=${graph.conflictRelationCount}</span>
    </div>
    <h3>Top Entities</h3>
    <table><thead><tr><th>类型</th><th>名称</th><th>置信度</th><th>描述</th></tr></thead><tbody>${entityRows || emptyRow(4)}</tbody></table>
    <h3>Top Relations</h3>
    <table><thead><tr><th>关系</th><th>状态</th><th>From</th><th>To</th><th>证据</th></tr></thead><tbody>${relationRows || emptyRow(5)}</tbody></table>
  </section>`;
}

function countsCard(title: string, counts: Record<string, number> | Partial<Record<string, number>>): string {
  const rows = Object.entries(counts)
    .map(([key, value]) => `<tr><td>${escapeHtml(key)}</td><td>${value ?? 0}</td></tr>`)
    .join("");
  return `<section class="card"><h2>${escapeHtml(title)}</h2><table><tbody>${rows}</tbody></table></section>`;
}

function sourcesTable(sources: SourceDocument[], assessments: PageQualityAssessment[]): string {
  const qualityBySource = new Map(assessments.map((assessment) => [assessment.sourceDocumentId, assessment]));
  const rows = sources
    .map((source) => {
      const quality = qualityBySource.get(source.id);
      const qualityFlags = quality?.flags.length ? quality.flags.join(",") : "clean";
      const searchable = `${source.title} ${source.sourceName} ${source.summary} ${source.tier} ${qualityFlags}`.toLowerCase();
      return `<tr data-review-row data-method="" data-quality-flags="${escapeHtml(qualityFlags)}" data-search="${escapeHtml(searchable)}"><td><span class="tag">${escapeHtml(source.tier)}</span></td><td><details><summary>${escapeHtml(source.title)}</summary><p>${escapeHtml(source.summary)}</p><a href="${escapeHtml(source.url)}">${escapeHtml(source.url)}</a></details></td><td>${escapeHtml(source.sourceName)}</td><td>${quality?.score ?? "n/a"}</td><td>${escapeHtml(qualityFlags)}</td></tr>`;
    })
    .join("");
  return `<section class="card"><h2>Top Sources</h2><table><thead><tr><th>等级</th><th>标题</th><th>来源</th><th>质量分</th><th>质量标记</th></tr></thead><tbody>${rows || emptyRow(5)}</tbody></table></section>`;
}

function factsTable(facts: ExtractedFact[]): string {
  const rows = facts
    .map(
      (fact) =>
        `<tr data-review-row data-method="${escapeHtml(fact.extractionMethod ?? "heuristic")}" data-quality-flags="" data-search="${escapeHtml(`${fact.statement} ${fact.confidence} ${fact.extractionMethod ?? "heuristic"}`.toLowerCase())}"><td><span class="tag">${escapeHtml(fact.extractionMethod ?? "heuristic")}</span></td><td>${escapeHtml(fact.confidence)}</td><td>${escapeHtml(fact.statement)}</td></tr>`
    )
    .join("");
  return `<section class="card"><h2>Flagged Facts</h2><table><thead><tr><th>通道</th><th>置信度</th><th>事实</th></tr></thead><tbody>${rows || emptyRow(3)}</tbody></table></section>`;
}

function memoryTable(memoryHits: RetrievedMemory[]): string {
  const rows = memoryHits
    .map((hit) => `<tr><td>${hit.score.toFixed(2)}</td><td>${escapeHtml(hit.chunk.text.slice(0, 180))}</td></tr>`)
    .join("");
  return `<section class="card"><h2>Memory Hits</h2><table><thead><tr><th>得分</th><th>内容</th></tr></thead><tbody>${rows || emptyRow(2)}</tbody></table></section>`;
}

function reportsTable(reports: NewsReport[]): string {
  const rows = reports
    .map((report) => `<tr><td>${escapeHtml(report.confidence)}</td><td>${escapeHtml(report.title)}</td><td>${report.riskNotes.length}</td></tr>`)
    .join("");
  return `<section class="card"><h2>Report Versions</h2><table><thead><tr><th>置信度</th><th>标题</th><th>风险数</th></tr></thead><tbody>${rows || emptyRow(3)}</tbody></table></section>`;
}

function smokeTrendsTable(history: SmokeRunRecord[]): string {
  const runs = history.slice(-10).reverse();
  const filters = [...new Set(runs.map((run) => run.filter ?? "all"))].sort();
  const filterOptions = filters
    .map((filter) => `<option value="${escapeHtml(filter)}">${escapeHtml(filter)}</option>`)
    .join("");
  const rows = runs
    .map((run) => {
      const filter = run.filter ?? "all";
      const successful = run.summaries.filter((summary) => summary.sourceCount > 0).length;
      const total = run.summaries.length;
      const successRate = total === 0 ? 0 : Math.round((successful / total) * 100);
      const averageQuality = average(
        run.summaries.map((summary) => Number.parseFloat(summary.averagePageQuality)).filter(Number.isFinite)
      );
      const scenarioRows = run.summaries
        .map(
          (summary) =>
            `<tr><td>${escapeHtml(summary.topic)}</td><td>${summary.sourceCount}</td><td>${escapeHtml(summary.confidence)}</td><td>${escapeHtml(summary.averagePageQuality)}</td><td>${summary.lowQualitySources ?? 0}</td></tr>`
        )
        .join("");
      const searchable = `${run.generatedAt} ${filter} ${run.summaries.map((summary) => summary.topic).join(" ")}`.toLowerCase();
      return `<tr data-smoke-row data-smoke-filter="${escapeHtml(filter)}" data-smoke-at="${escapeHtml(run.generatedAt)}" data-smoke-success="${successful}/${total}" data-smoke-success-rate="${successRate}" data-smoke-quality="${averageQuality.toFixed(1)}" data-search="${escapeHtml(searchable)}"><td><input class="check" data-smoke-compare type="checkbox" aria-label="选择运行进行对比"></td><td><details><summary>${escapeHtml(run.generatedAt)}</summary><table><thead><tr><th>场景</th><th>来源</th><th>置信度</th><th>质量</th><th>低质</th></tr></thead><tbody>${scenarioRows || emptyRow(5)}</tbody></table></details></td><td>${escapeHtml(filter)}</td><td>${successful}/${total}</td><td>${averageQuality.toFixed(1)}</td></tr>`;
    })
    .join("");

  return `<section class="card"><h2>Smoke Trends</h2>
    <div class="trend-toolbar">
      <label>
        <span class="label">运行过滤</span>
        <select data-smoke-filter="filter" aria-label="按 smoke 过滤条件筛选">
          <option value="">全部过滤</option>
          ${filterOptions}
        </select>
      </label>
      <p class="label">勾选最多 2 次运行进行对比；展开时间可查看场景明细。</p>
    </div>
    <div data-smoke-compare-panel><p class="label">勾选最多 2 次运行以对比成功率与平均质量。</p></div>
    <table><thead><tr><th>对比</th><th>运行时间</th><th>过滤</th><th>成功场景</th><th>平均质量</th></tr></thead><tbody>${rows || emptyRow(5)}</tbody></table>
  </section>`;
}

function average(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function emptyRow(colspan: number): string {
  return `<tr><td colspan="${colspan}">暂无数据</td></tr>`;
}

function countBy<T, K extends string>(items: T[], keyFn: (item: T) => K, keys?: K[]): Record<K, number> {
  const counts = Object.fromEntries((keys ?? []).map((key) => [key, 0])) as Record<K, number>;
  for (const item of items) {
    const key = keyFn(item);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
