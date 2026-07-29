import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import {
  FileGraphStore,
  FileRagStore,
  PageParsingSearchAdapter,
  answerFromMemory,
  answerWithControlledResearch,
  buildReviewDashboard,
  createLlmClientFromEnv,
  createSearchAdapterFromEnv,
  ingestFactsIntoGraph,
  ingestFactsIntoGraphWithLlm,
  renderReviewDashboardHtml,
  toReviewMemoryQaSnapshot,
  verifyFacts
} from "../dist/src/dw1/index.js";

loadLocalEnv();

const host = process.env.DW1_QA_HOST || "127.0.0.1";
const port = Number.parseInt(process.env.DW1_QA_PORT || "8787", 10);
const memoryFile = process.env.DW1_QA_MEMORY_FILE || "data/dw1-qa-server-memory.json";
const graphFile = process.env.DW1_QA_GRAPH_FILE || "data/dw1-qa-server-graph.json";
const reviewFile = process.env.DW1_QA_REVIEW_FILE || "data/dw1-qa-review.html";
const allowResearch = process.env.DW1_QA_ALLOW_RESEARCH !== "false";

if (host !== "127.0.0.1" && host !== "localhost") {
  console.error("Refusing to bind non-local host. Set DW1_QA_HOST=127.0.0.1");
  process.exit(1);
}

const memory = await FileRagStore.open(memoryFile);
const graph = await FileGraphStore.open(graphFile);
const parsePages = process.env.DW1_QA_PARSE_PAGES === "true";
const searchAdapter = allowResearch && (process.env.TAVILY_API_KEY || process.env.SERPER_API_KEY)
  ? parsePages
    ? new PageParsingSearchAdapter(createSearchAdapterFromEnv(process.env, { maxResults: 2 }), {
        maxCharacters: 2_500
      })
    : createSearchAdapterFromEnv(process.env, { maxResults: 2 })
  : undefined;

/** @type {import("../dist/src/dw1/index.js").MemoryAnswer | import("../dist/src/dw1/index.js").ControlledResearchAnswer | null} */
let lastAnswer = null;
/** @type {import("../dist/src/dw1/index.js").SourceDocument[]} */
let accumulatedSources = [];
/** @type {import("../dist/src/dw1/index.js").ExtractedFact[]} */
let accumulatedFacts = [];

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${host}:${port}`);

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, {
        ok: true,
        host,
        memoryFile,
        graphFile,
        reviewFile,
        memoryChunks: memory.list().length,
        graphEntities: graph.listEntities().length,
        graphRelations: graph.listRelations().length,
        researchEnabled: Boolean(searchAdapter),
        hasLastAnswer: Boolean(lastAnswer)
      });
    }

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        renderHomePage({
          researchEnabled: Boolean(searchAdapter),
          memoryChunks: memory.list().length,
          graphEntities: graph.listEntities().length
        })
      );
      return;
    }

    if (req.method === "GET" && url.pathname === "/review.html") {
      const html = await buildAndPersistReview();
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (req.method === "POST" && url.pathname === "/export-review") {
      const html = await buildAndPersistReview();
      return sendJson(res, 200, {
        ok: true,
        reviewFile,
        bytes: Buffer.byteLength(html, "utf8"),
        hasMemoryQa: Boolean(lastAnswer),
        graphEntities: graph.listEntities().length,
        graphRelations: graph.listRelations().length
      });
    }

    if (req.method === "POST" && url.pathname === "/qa") {
      const body = await readJsonBody(req);
      const question = typeof body.question === "string" ? body.question.trim() : "";
      const research = body.research === true;
      const exportReview = body.exportReview === true;
      if (!question) {
        return sendJson(res, 400, { error: "question is required" });
      }

      let answer;
      if (research) {
        if (!searchAdapter) {
          return sendJson(res, 503, {
            error: "Controlled research is unavailable. Configure TAVILY_API_KEY or SERPER_API_KEY, or set research=false."
          });
        }
        answer = await answerWithControlledResearch({
          question,
          memory,
          searchAdapter,
          sources: accumulatedSources,
          graph,
          options: {
            useSemanticMemory: false,
            maxRounds: 1,
            maxQueries: 2,
            maxResultsPerQuery: 2,
            maxSources: 4,
            timeoutMs: Number.parseInt(process.env.DW1_QA_RESEARCH_TIMEOUT_MS || "60000", 10)
          }
        });
        if (answer.newSources?.length) {
          accumulatedSources.push(...answer.newSources);
        }
        if (answer.newFacts?.length) {
          accumulatedFacts.push(...answer.newFacts);
          const verificationResults = verifyFacts(answer.newFacts);
          if (process.env.DW1_GRAPH_LLM === "true") {
            try {
              await ingestFactsIntoGraphWithLlm(graph, answer.newFacts, createLlmClientFromEnv(), {
                sources: answer.newSources,
                verificationResults
              });
            } catch {
              ingestFactsIntoGraph(graph, answer.newFacts, {
                sources: answer.newSources,
                verificationResults
              });
            }
          } else {
            ingestFactsIntoGraph(graph, answer.newFacts, {
              sources: answer.newSources,
              verificationResults
            });
          }
          await graph.persist();
        }
        await memory.persist();
      } else {
        answer = answerFromMemory({
          question,
          memory,
          sources: accumulatedSources,
          graph
        });
      }

      lastAnswer = answer;
      let exportInfo = null;
      if (exportReview) {
        const html = await buildAndPersistReview();
        exportInfo = { reviewFile, bytes: Buffer.byteLength(html, "utf8") };
      }

      return sendJson(res, 200, {
        question: answer.question,
        knowledgeStatus: answer.knowledgeStatus,
        confidence: answer.confidence,
        answer: answer.answer,
        knownFromMemory: answer.knownFromMemory,
        knowledgeGaps: answer.knowledgeGaps,
        citations: answer.citations,
        suggestedLearningQueries: answer.suggestedLearningQueries,
        researchPerformed: "researchPerformed" in answer ? answer.researchPerformed : false,
        researchRounds: "researchRounds" in answer ? answer.researchRounds : 0,
        queriesUsed: "queriesUsed" in answer ? answer.queriesUsed : [],
        newSourceIds: "newSourceIds" in answer ? answer.newSourceIds : [],
        newFactIds: "newFactIds" in answer ? answer.newFactIds : [],
        memoryChunks: memory.list().length,
        graphEntities: graph.listEntities().length,
        graphRelations: graph.listRelations().length,
        graphEvidenceCount: answer.graphEvidence?.length ?? 0,
        export: exportInfo
      });
    }

    sendJson(res, 404, { error: "not found" });
  } catch (error) {
    sendJson(res, 500, {
      error: error instanceof Error ? error.message : String(error)
    });
  }
});

server.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    console.error(`Port ${host}:${port} is already in use.`);
    console.error(`Free it (macOS/Linux): lsof -ti tcp:${port} | xargs kill`);
    console.error(`Or start on another port: DW1_QA_PORT=8788 npm run qa:server`);
    process.exit(1);
  }
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

server.listen(port, host, () => {
  console.log("DW-1 local Q&A server");
  console.log("=====================");
  console.log(`Listening: http://${host}:${port}`);
  console.log(`Memory: ${memoryFile}`);
  console.log(`Graph: ${graphFile}`);
  console.log(`Review: ${reviewFile}`);
  console.log(`Chunks: ${memory.list().length}`);
  console.log(`Graph entities: ${graph.listEntities().length}`);
  console.log(`Research: ${searchAdapter ? "enabled" : "disabled"}`);
  console.log("Endpoints: GET /health  GET /  GET /review.html  POST /qa  POST /export-review");
});

async function buildAndPersistReview() {
  const verificationResults = accumulatedFacts.length > 0 ? verifyFacts(accumulatedFacts) : [];
  const memoryQa = lastAnswer ? toReviewMemoryQaSnapshot(lastAnswer) : undefined;
  const conflictRelationCount = graph.listRelations().filter((relation) => relation.status === "conflict").length;
  const model = buildReviewDashboard({
    tasks: [
      {
        id: "qa-server-task",
        title: lastAnswer?.question || "Local Q&A session",
        objective: "Review memory Q&A / controlled research / graph evidence",
        queries: lastAnswer?.suggestedLearningQueries?.slice(0, 3) || [],
        expectedOutput: "review dashboard export",
        completionCriteria: ["answer reviewed"],
        status: "completed"
      }
    ],
    sources: accumulatedSources,
    facts: accumulatedFacts,
    verificationResults,
    memoryHits: lastAnswer ? memory.retrieve(lastAnswer.question, 5) : [],
    memoryQa,
    graph: {
      entityCount: graph.listEntities().length,
      relationCount: graph.listRelations().length,
      conflictRelationCount,
      topEntities: graph.listEntities().slice(0, 8),
      topRelations: graph.listRelations().slice(0, 8)
    }
  });
  const html = renderReviewDashboardHtml(model);
  const outputPath = resolve(reviewFile);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, html, "utf8");
  return html;
}

function renderHomePage(state) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>DW-1 Local Q&A</title>
  <style>
    :root { color-scheme: light; --bg:#f8fafc; --card:#fff; --text:#0f172a; --muted:#475569; --line:#e2e8f0; --accent:#1d4ed8; }
    body { margin:0; background:var(--bg); color:var(--text); font-family: ui-sans-serif, system-ui, sans-serif; }
    main { max-width: 820px; margin: 0 auto; padding: 28px 16px; }
    h1 { margin: 0 0 8px; font-size: 28px; letter-spacing: -0.03em; }
    p { color: var(--muted); }
    .card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 18px; }
    label { display:block; margin-bottom: 12px; }
    textarea, input[type="checkbox"] { font: inherit; }
    textarea { width: 100%; min-height: 110px; border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
    button { border: 0; border-radius: 10px; background: var(--accent); color: #fff; padding: 10px 14px; font: inherit; cursor: pointer; margin-right: 8px; margin-top: 8px; }
    button.secondary { background: #334155; }
    button:disabled { opacity: 0.6; cursor: wait; }
    pre { white-space: pre-wrap; background: #f1f5f9; border-radius: 12px; padding: 12px; }
    .tag { display:inline-block; border:1px solid var(--line); border-radius:999px; padding:2px 8px; font-size:12px; color:var(--muted); margin-right:6px; }
  </style>
</head>
<body>
  <main>
    <h1>DW-1 本地问答</h1>
    <p>仅监听本机。可导出最近一次问答到审阅面板，并同步轻量 GraphRAG 实体关系。</p>
    <section class="card">
      <p>
        <span class="tag">memoryChunks=${state.memoryChunks}</span>
        <span class="tag">graphEntities=${state.graphEntities}</span>
        <span class="tag">research=${state.researchEnabled ? "enabled" : "disabled"}</span>
      </p>
      <label>
        问题
        <textarea id="question" placeholder="例如：Federal Reserve rate decision impact on Asian equities"></textarea>
      </label>
      <label>
        <input id="research" type="checkbox" ${state.researchEnabled ? "" : "disabled"}>
        启用受控补搜（gap/partial 时才外呼，有硬限制）
      </label>
      <label>
        <input id="exportReview" type="checkbox">
        提问后导出审阅面板
      </label>
      <button id="ask" type="button">提问</button>
      <button id="export" class="secondary" type="button">导出审阅面板</button>
      <a href="/review.html" target="_blank" rel="noreferrer">打开审阅面板</a>
      <div id="meta" style="margin-top:14px"></div>
      <pre id="out">等待提问…</pre>
    </section>
  </main>
  <script>
    const ask = document.getElementById('ask');
    const exportBtn = document.getElementById('export');
    const out = document.getElementById('out');
    const meta = document.getElementById('meta');
    ask.addEventListener('click', async () => {
      const question = document.getElementById('question').value.trim();
      const research = document.getElementById('research').checked;
      const exportReview = document.getElementById('exportReview').checked;
      if (!question) { out.textContent = '请输入问题'; return; }
      ask.disabled = true;
      out.textContent = '处理中…';
      meta.innerHTML = '';
      try {
        const response = await fetch('/qa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question, research, exportReview })
        });
        const data = await response.json();
        if (!response.ok) {
          out.textContent = data.error || ('HTTP ' + response.status);
          return;
        }
        meta.innerHTML =
          '<span class="tag">status=' + data.knowledgeStatus + '</span>' +
          '<span class="tag">confidence=' + data.confidence + '</span>' +
          '<span class="tag">research=' + data.researchPerformed + '</span>' +
          '<span class="tag">chunks=' + data.memoryChunks + '</span>' +
          '<span class="tag">entities=' + data.graphEntities + '</span>';
        out.textContent = data.answer + (data.export ? ('\\n\\n已导出审阅面板: ' + data.export.reviewFile) : '');
      } catch (error) {
        out.textContent = String(error);
      } finally {
        ask.disabled = false;
      }
    });
    exportBtn.addEventListener('click', async () => {
      exportBtn.disabled = true;
      try {
        const response = await fetch('/export-review', { method: 'POST' });
        const data = await response.json();
        out.textContent = response.ok
          ? ('已导出 ' + data.reviewFile + ' (' + data.bytes + ' bytes)')
          : (data.error || 'export failed');
      } catch (error) {
        out.textContent = String(error);
      } finally {
        exportBtn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw);
}

function sendJson(res, status, payload) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function loadLocalEnv() {
  for (const fileName of [".env", ".env.local"]) {
    const filePath = resolve(process.cwd(), fileName);
    if (!existsSync(filePath)) {
      continue;
    }
    const text = readFileSync(filePath, "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }
      const index = trimmed.indexOf("=");
      const key = trimmed.slice(0, index).trim();
      let value = trimmed.slice(index + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}
