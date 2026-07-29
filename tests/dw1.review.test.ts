import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assessPageQuality, buildReviewDashboard, renderReviewDashboardHtml } from "../src/dw1/index.js";

describe("DW-1 review dashboard", () => {
  it("builds review metrics from tasks, sources, facts, and verification results", () => {
    const model = buildReviewDashboard({
      tasks: [
        {
          id: "task-1",
          title: "Review Fed decision",
          objective: "Review",
          queries: ["fed"],
          expectedOutput: "report",
          completionCriteria: ["done"],
          status: "completed"
        }
      ],
      sources: [
        {
          id: "source-1",
          title: "Fed statement",
          url: "https://example.gov/fed",
          sourceName: "Example Gov",
          tier: "official",
          fetchedAt: "2026-07-28T00:00:00.000Z",
          summary: "Fed held rates.",
          text: "Fed held rates.",
          regionTags: ["US"]
        }
      ],
      facts: [
        {
          id: "fact-1",
          key: "policy:fed",
          statement: "Fed held rates.",
          type: "policy",
          entities: ["Fed"],
          regionTags: ["US"],
          numericValues: [],
          sourceDocumentId: "source-1",
          evidence: "Fed held rates.",
          confidence: "low",
          extractionMethod: "llm_fallback"
        }
      ],
      verificationResults: [
        {
          factKey: "policy:fed",
          status: "single_source",
          confidence: "low",
          supportingFactIds: ["fact-1"],
          conflictingFactIds: [],
          rationale: "single"
        }
      ],
      smokeHistory: [
        {
          id: "run-1",
          generatedAt: "2026-07-28T00:00:00.000Z",
          summaries: [
            {
              topic: "Geopolitical tensions impact on gold",
              sourceCount: 4,
              factCount: 24,
              verificationCount: 24,
              confidence: "medium",
              conflictCount: 0,
              memoryHits: 5,
              averagePageQuality: "72.5",
              lowQualitySources: 1,
              topSourceTier: "financial_media",
              topSourceTitle: "Gold safe haven report"
            }
          ]
        }
      ]
    });

    assert.equal(model.taskStatusCounts.completed, 1);
    assert.equal(model.sourceTierCounts.official, 1);
    assert.equal(model.factMethodCounts.llm_fallback, 1);
    assert.equal(model.pageQuality.length, 1);
    assert.equal(model.flaggedFacts.length, 1);
    assert.equal(model.smokeHistory.length, 1);
  });

  it("flags low-quality parsed pages before they reach review", () => {
    const quality = assessPageQuality({
      id: "source-noisy",
      title: "Navigation heavy page",
      url: "https://example.com/noisy",
      sourceName: "Example",
      tier: "secondary",
      fetchedAt: "2026-07-28T00:00:00.000Z",
      summary: "Short.",
      text: "Skip to main content. Menu footer cookie privacy policy.",
      regionTags: []
    });

    assert.ok(quality.score < 60);
    assert.ok(quality.flags.includes("short_text"));
    assert.ok(quality.flags.includes("navigation_noise"));
  });

  it("flags definition-style explainers as weak pages for ranking and LLM gating", () => {
    const quality = assessPageQuality({
      id: "source-definition",
      title: "What is emerging market currencies? Definition and meaning",
      url: "https://example.com/glossary/emerging-market-currencies",
      sourceName: "Glossary Hub",
      tier: "unknown",
      fetchedAt: "2026-07-28T00:00:00.000Z",
      summary: "Definition and explanation of emerging market currencies.",
      text: "What is emerging market currencies? This glossary page explains the definition and meaning.",
      regionTags: []
    });

    assert.ok(quality.flags.includes("definition_page"));
    assert.ok(quality.score < 70);
  });

  it("flags podcast aggregator pages as weak media for review and LLM gating", () => {
    const quality = assessPageQuality({
      id: "source-podcast",
      title: "Investors Look Ahead to Fed Decision – Podcast – Podtail",
      url: "https://podtail.com/podcast/bloomberg-daybreak-asia/fed-decision/",
      sourceName: "Bloomberg",
      tier: "wire",
      fetchedAt: "2026-07-28T00:00:00.000Z",
      summary: "Podcast episode about the Federal Reserve rate decision and Asian markets.",
      text: "Podcast episode show notes about the Federal Reserve rate decision and Asian equities.",
      regionTags: ["US", "Asia"]
    });

    assert.ok(quality.flags.includes("podcast_or_audio"));
    assert.ok(quality.flags.includes("aggregator_page"));
    assert.ok(quality.score < 55);
  });

  it("renders an accessible static HTML dashboard", () => {
    const html = renderReviewDashboardHtml({
      generatedAt: "2026-07-28T00:00:00.000Z",
      taskStatusCounts: {
        pending: 0,
        in_progress: 0,
        blocked: 0,
        completed: 1,
        failed: 0
      },
      sourceTierCounts: { official: 1 },
      factMethodCounts: { heuristic: 1, llm: 1, llm_fallback: 0 },
      conflictCount: 0,
      singleSourceCount: 1,
      lowConfidenceCount: 1,
      topSources: [
        {
          id: "source-1",
          title: "Fed statement",
          url: "https://example.gov/fed",
          sourceName: "Example Gov",
          tier: "official",
          fetchedAt: "2026-07-28T00:00:00.000Z",
          summary: "Fed held rates.",
          text: "Fed held rates.",
          regionTags: ["US"]
        }
      ],
      pageQuality: [
        {
          sourceDocumentId: "source-1",
          score: 90,
          flags: [],
          rationale: "Readable source text with no major parser quality flags."
        }
      ],
      flaggedFacts: [],
      memoryHits: [],
      reports: [],
      memoryQa: {
        question: "Federal Reserve Asian equities",
        knowledgeStatus: "partial",
        confidence: "low",
        answer: "【已知知识库结论】\n1. Fed held rates.",
        knownFromMemory: ["Fed held rates."],
        knowledgeGaps: ["需要更多独立来源"],
        citations: [
          {
            chunkId: "memory-fact-1",
            text: "Fed held rates.",
            score: 0.8,
            kind: "fact",
            title: "Fed statement",
            url: "https://example.gov/fed",
            sourceName: "Example Gov"
          }
        ],
        suggestedLearningQueries: ["Federal Reserve Asian equities official regulator exchange"],
        graphEvidence: [
          {
            entityName: "Federal Reserve",
            entityType: "org",
            score: 0.8,
            description: "Fed held rates.",
            relationSummary: "impacts",
            conflictEvidence: undefined
          }
        ],
        research: {
          performed: true,
          rounds: 1,
          initialKnowledgeStatus: "gap",
          queriesUsed: ["Federal Reserve Asian equities"],
          newSourceCount: 1,
          newFactCount: 2,
          supplementedFromSearch: ["Fed held rates."],
          notes: ["第 1 轮补搜：queries=1, sources=1, facts=2。"]
        }
      },
      smokeHistory: [
        {
          id: "run-1",
          generatedAt: "2026-07-28T00:00:00.000Z",
          filter: "geopolitical",
          summaries: [
            {
              topic: "Geopolitical tensions impact on gold",
              sourceCount: 4,
              factCount: 24,
              verificationCount: 24,
              confidence: "medium",
              conflictCount: 0,
              memoryHits: 5,
              averagePageQuality: "72.5",
              lowQualitySources: 1,
              topSourceTier: "financial_media",
              topSourceTitle: "Gold safe haven report"
            }
          ]
        },
        {
          id: "run-2",
          generatedAt: "2026-07-28T01:00:00.000Z",
          filter: "all",
          summaries: [
            {
              topic: "US dollar emerging markets",
              sourceCount: 4,
              factCount: 20,
              verificationCount: 20,
              confidence: "medium",
              conflictCount: 0,
              memoryHits: 4,
              averagePageQuality: "90.0",
              lowQualitySources: 0,
              topSourceTier: "wire",
              topSourceTitle: "Dollar softens"
            }
          ]
        }
      ]
    });

    assert.match(html, /<html lang="zh-CN">/);
    assert.match(html, /DW-1 审阅面板/);
    assert.match(html, /事实抽取通道/);
    assert.match(html, /Smoke Trends/);
    assert.match(html, /geopolitical/);
    assert.match(html, /data-review-filter="query"/);
    assert.match(html, /data-review-row/);
    assert.match(html, /<details>/);
    assert.match(html, /function applyFilters/);
    assert.match(html, /data-smoke-filter="filter"/);
    assert.match(html, /data-smoke-compare/);
    assert.match(html, /data-smoke-compare-panel/);
    assert.match(html, /function updateSmokeCompare/);
    assert.match(html, /Gold safe haven report|Geopolitical tensions impact on gold/);
    assert.match(html, /记忆问答 \/ 受控补搜/);
    assert.match(html, /data-qa-filter="citation"/);
    assert.match(html, /data-qa-filter="graph"/);
    assert.match(html, /data-qa-toggle="research"/);
    assert.match(html, /Federal Reserve Asian equities/);
    assert.match(html, /显示补搜元数据/);
    assert.match(html, /轻量 GraphRAG/);
    assert.match(html, /图谱命中/);
    assert.match(html, /data-qa-graph/);
    assert.match(html, /function applyQaGraphFilter/);
  });
});
