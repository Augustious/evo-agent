import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HttpFetch, HttpResponse } from "../src/dw1/index.js";
import {
  classifySource,
  collectSources,
  PageParsingSearchAdapter,
  parseWebPage,
  SerperSearchAdapter,
  StaticSearchAdapter,
  summarizeText,
  TavilySearchAdapter
} from "../src/dw1/index.js";

describe("DW-1 real data adapters", () => {
  it("maps Tavily search responses into SearchResult", async () => {
    const fetcher = jsonFetch({
      results: [
        {
          title: "Fed holds rates",
          url: "https://www.federalreserve.gov/example",
          content: "The Federal Reserve held rates.",
          raw_content: "The Federal Reserve held rates at 5.25%.",
          published_date: "2026-07-28",
          source: "Federal Reserve"
        }
      ]
    });
    const adapter = new TavilySearchAdapter("test-key", { fetcher });
    const results = await adapter.search("fed rates");

    assert.equal(results.length, 1);
    assert.equal(results[0]?.sourceName, "Federal Reserve");
    assert.match(results[0]?.rawText ?? "", /5\.25/);
  });

  it("maps Serper search responses into SearchResult", async () => {
    const fetcher = jsonFetch({
      organic: [
        {
          title: "Reuters: Asian shares rise",
          link: "https://www.reuters.com/example",
          snippet: "Asian shares rose after the Fed decision.",
          date: "2026-07-28",
          source: "Reuters"
        }
      ]
    });
    const adapter = new SerperSearchAdapter("test-key", { fetcher });
    const results = await adapter.search("asian shares fed");

    assert.equal(results.length, 1);
    assert.equal(results[0]?.url, "https://www.reuters.com/example");
    assert.equal(results[0]?.sourceName, "Reuters");
  });

  it("parses readable text and metadata from HTML pages", async () => {
    const fetcher = textFetch(`<!doctype html>
      <html>
        <head>
          <title>Market reaction &amp; central banks</title>
          <meta property="article:published_time" content="2026-07-28T09:00:00Z">
          <style>.hidden { display: none; }</style>
        </head>
        <body>
          <script>window.noise = true;</script>
          <article>
            <p>Asian equities advanced after the Federal Reserve decision.</p>
            <p>Investors remained cautious about inflation data.</p>
          </article>
        </body>
      </html>`);

    const page = await parseWebPage("https://example.com/news", { fetcher });

    assert.equal(page.title, "Market reaction & central banks");
    assert.equal(page.publishedAt, "2026-07-28T09:00:00Z");
    assert.match(page.text, /Asian equities advanced/);
    assert.doesNotMatch(page.text, /window\.noise/);
  });

  it("prefers official site main content over navigation and government banners", async () => {
    const fetcher = textFetch(`<!doctype html>
      <html>
        <head><title>Federal Reserve issues FOMC statement</title></head>
        <body>
          <header>An official website of the United States Government</header>
          <nav>About the Fed Monetary Policy Supervision Regulation Payments</nav>
          <div class="usa-banner">Official websites use .gov A .gov website belongs to an official government organization in the United States. Secure .gov websites use HTTPS A lock ( ) or https:// means you&#x27;ve safely connected to the .gov website. Share sensitive information only on official, secure websites.</div>
          <main id="content">
            <h1>Federal Reserve issues FOMC statement</h1>
            <p>The Committee decided to maintain the target range for the federal funds rate.</p>
            <p>Recent indicators suggest that economic activity has continued to expand at a solid pace.</p>
          </main>
          <div class="footer-social-connect">Back to Home Board of Governors of the Federal Reserve System Stay Connected Federal Reserve Facebook Page</div>
          <div class="social-links">Federal Reserve Facebook Page Federal Reserve YouTube Page</div>
          <footer>Contact FOIA No Fear Act</footer>
        </body>
      </html>`);

    const page = await parseWebPage("https://www.federalreserve.gov/example", { fetcher });

    assert.match(page.text, /Federal Reserve issues FOMC statement/);
    assert.match(page.text, /maintain the target range/);
    assert.doesNotMatch(page.text, /About the Fed Monetary Policy Supervision/);
    assert.doesNotMatch(page.text, /Official websites use \.gov/);
    assert.doesNotMatch(page.text, /you& x27;ve/);
    assert.doesNotMatch(page.text, /Share sensitive information/);
    assert.doesNotMatch(page.text, /Stay Connected Federal Reserve Facebook Page/);
    assert.doesNotMatch(page.text, /Federal Reserve YouTube Page/);
    assert.doesNotMatch(page.text, /Contact FOIA/);
  });

  it("enriches search results with parsed page text", async () => {
    const base = new StaticSearchAdapter({
      "fed asia": [
        {
          title: "Fed decision moves Asia",
          url: "https://example.com/fed-asia",
          snippet: "Short snippet"
        }
      ]
    });
    const fetcher = textFetch("<html><body><p>The Federal Reserve decision lifted Asian equities.</p></body></html>");
    const adapter = new PageParsingSearchAdapter(base, { fetcher });
    const results = await adapter.search("fed asia");

    assert.equal(results.length, 1);
    assert.match(results[0]?.rawText ?? "", /lifted Asian equities/);
  });

  it("replaces noisy provider raw text with parsed page body", async () => {
    const base = new StaticSearchAdapter({
      "fed noisy": [
        {
          title: "Federal Reserve statement",
          url: "https://example.com/fed-noisy",
          snippet: "Statement",
          rawText: "![US Flag](/flag.svg) Skip to main content Official websites use .gov Expand sub-menu"
        }
      ]
    });
    const fetcher = textFetch(`
      <html>
        <body>
          <nav>About the Fed Supervision Regulation</nav>
          <main id="content">
            <p>The Committee decided to maintain the target range for the federal funds rate.</p>
            <p>Economic activity continued to expand at a solid pace.</p>
          </main>
        </body>
      </html>`);
    const adapter = new PageParsingSearchAdapter(base, { fetcher });
    const results = await adapter.search("fed noisy");

    assert.match(results[0]?.rawText ?? "", /maintain the target range/);
    assert.doesNotMatch(results[0]?.rawText ?? "", /Skip to main content/);
  });

  it("keeps social repost URLs out of official source tier", () => {
    const tier = classifySource({
      title: "Reuters repost of a central bank decision",
      url: "https://www.facebook.com/Reuters/posts/example",
      sourceName: "Reuters",
      snippet: "The Federal Reserve and government officials commented on rates."
    });

    assert.equal(tier, "social");
  });

  it("keeps video platforms out of regulator source tier", () => {
    const tier = classifySource({
      title: "Analyst on Asian market reactions following Fed rate cut",
      url: "https://www.youtube.com/watch?v=example",
      sourceName: "YouTube",
      snippet: "The US Federal Reserve on Wednesday commented on rates."
    });

    assert.equal(tier, "social");
  });

  it("does not promote research pages to regulator tier just because titles mention the Fed", () => {
    const tier = classifySource({
      title: "What is the impact of the Fed interest rate cut?",
      url: "https://sites.lsa.umich.edu/mje/2025/01/08/fed-interest-rate-cut",
      sourceName: "Michigan Journal of Economics",
      snippet: "The Federal Reserve decision affected investment markets."
    });

    assert.equal(tier, "research");
  });

  it("cleans markdown media noise before summaries", () => {
    const summary = summarizeText(
      "![US Flag](/images/icon-us-flag.svg) [Skip to main content](https://example.com) **Official** statement"
    );

    assert.equal(summary, "Skip to main content Official statement");
  });

  it("ranks recent event coverage above historical background for latest tasks", async () => {
    const task = {
      id: "latest-fed-task",
      title: "Federal Reserve rate decision impact on Asian equities",
      objective: "Find latest event coverage for the Federal Reserve rate decision impact on Asian equities.",
      queries: ["latest Federal Reserve rate decision Asian equities"],
      expectedOutput: "Recent event sources",
      completionCriteria: ["Recent source is preferred"],
      status: "pending" as const
    };
    const adapter = new StaticSearchAdapter({
      [task.queries[0] ?? ""]: [
        {
          title: "Asian Financial Crisis",
          url: "https://www.federalreservehistory.org/essays/asian-financial-crisis",
          sourceName: "Federal Reserve History",
          snippet: "A historical essay about the Asian Financial Crisis in 1997.",
          rawText: "A financial crisis started in Thailand in July 1997 and spread across East Asia."
        },
        {
          title: "Reuters: Asian shares rise after Federal Reserve rate decision",
          url: "https://www.reuters.com/markets/asia/fed-rate-decision-asian-shares-rise-2026-07-28/",
          sourceName: "Reuters",
          snippet: "Asian shares rose after the latest Federal Reserve rate decision.",
          publishedAt: new Date().toISOString(),
          rawText: "Asian shares rose after the latest Federal Reserve rate decision as investors assessed the policy path."
        }
      ]
    });

    const sources = await collectSources(task, adapter);
    assert.equal(sources[0]?.sourceName, "Reuters");
  });

  it("ranks specific latest event pages above generic official home pages", async () => {
    const task = {
      id: "latest-fed-official-task",
      title: "Federal Reserve rate decision impact on Asian equities",
      objective: "Find latest event coverage for the Federal Reserve rate decision impact on Asian equities.",
      queries: ["latest Federal Reserve rate decision Asian equities"],
      expectedOutput: "Recent event sources",
      completionCriteria: ["Specific event source is preferred"],
      status: "pending" as const
    };
    const adapter = new StaticSearchAdapter({
      [task.queries[0] ?? ""]: [
        {
          title: "Federal Reserve Board - Home",
          url: "https://www.federalreserve.gov/",
          sourceName: "Federal Reserve",
          snippet: "Home page for the Federal Reserve Board.",
          rawText: "Federal Reserve Board home page overview and navigation."
        },
        {
          title: "Federal Reserve issues FOMC statement",
          url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20260728a.htm",
          sourceName: "Federal Reserve",
          snippet: "The Federal Reserve issued the latest FOMC statement.",
          publishedAt: new Date().toISOString(),
          rawText: "The Federal Open Market Committee issued a statement after its latest rate decision."
        }
      ]
    });

    const sources = await collectSources(task, adapter);
    assert.equal(sources[0]?.title, "Federal Reserve issues FOMC statement");
  });

  it("ranks market reaction pages above definition-style currency explainers", async () => {
    const task = {
      id: "latest-definition-task",
      title: "US dollar moves impact on emerging market currencies",
      objective: "Find latest market coverage for US dollar moves impact on emerging market currencies.",
      queries: ["US dollar strength impact emerging market currencies latest"],
      expectedOutput: "Recent market sources",
      completionCriteria: ["Market page preferred over definition page"],
      status: "pending" as const
    };
    const adapter = new StaticSearchAdapter({
      [task.queries[0] ?? ""]: [
        {
          title: "emerging market currencies, what is emerging market currencies? What does it mean? Definition",
          url: "https://example.com/definition/emerging-market-currencies",
          sourceName: "Glossary Hub",
          snippet: "Definition and explanation of emerging market currencies.",
          publishedAt: new Date().toISOString(),
          rawText: "What is emerging market currencies? Definition and meaning of emerging market currencies for beginners."
        },
        {
          title: "Dollar strength weighs on emerging market currencies",
          url: "https://www.reuters.com/markets/currencies/dollar-strength-em-fx-2026-07-28/",
          sourceName: "Reuters",
          snippet: "Emerging market currencies slipped as the US dollar strengthened.",
          publishedAt: new Date().toISOString(),
          rawText:
            "Emerging market currencies slipped as the US dollar strengthened and investors reassessed global risk appetite. Traders said FX flows remained sensitive to Federal Reserve policy expectations."
        }
      ]
    });

    const sources = await collectSources(task, adapter);
    assert.equal(sources[0]?.sourceName, "Reuters");
  });

  it("ranks higher page-quality articles above thin low-quality pages with similar keywords", async () => {
    const task = {
      id: "latest-quality-task",
      title: "Federal Reserve rate decision impact on Asian equities",
      objective: "Find latest event coverage for the Federal Reserve rate decision impact on Asian equities.",
      queries: ["latest Federal Reserve rate decision Asian equities"],
      expectedOutput: "Recent event sources",
      completionCriteria: ["High quality article is preferred"],
      status: "pending" as const
    };
    const adapter = new StaticSearchAdapter({
      [task.queries[0] ?? ""]: [
        {
          title: "Federal Reserve rate decision Asian equities",
          url: "https://example.com/thin-fed-asia",
          sourceName: "Example Wire",
          snippet: "Federal Reserve rate decision Asian equities.",
          publishedAt: new Date().toISOString(),
          rawText: "Short. Skip to main content. Subscribe now. Cookie privacy policy."
        },
        {
          title: "Asian shares fall after Federal Reserve holds rates",
          url: "https://www.reuters.com/markets/asia/fed-rate-decision-quality-2026-07-28/",
          sourceName: "Reuters",
          snippet: "Asian shares fall after the Federal Reserve held rates steady.",
          publishedAt: new Date().toISOString(),
          rawText:
            "Asian shares fall after the Federal Reserve held rates steady as investors assessed the policy path. Market participants said equity flows across Asia remained sensitive to U.S. rate expectations and incoming inflation data over the coming weeks."
        }
      ]
    });

    const sources = await collectSources(task, adapter);
    assert.equal(sources[0]?.sourceName, "Reuters");
  });

  it("ranks article coverage above podcast aggregator pages for latest tasks", async () => {
    const task = {
      id: "latest-podcast-task",
      title: "Federal Reserve rate decision impact on Asian equities",
      objective: "Find latest event coverage for the Federal Reserve rate decision impact on Asian equities.",
      queries: ["latest Federal Reserve rate decision Asian equities"],
      expectedOutput: "Recent event sources",
      completionCriteria: ["Article source is preferred over podcast"],
      status: "pending" as const
    };
    const adapter = new StaticSearchAdapter({
      [task.queries[0] ?? ""]: [
        {
          title: "Investors Look Ahead to Fed Decision, Japan Data Impact on BOJ – Bloomberg Daybreak: Asia Edition – Podcast – Podtail",
          url: "https://podtail.com/podcast/bloomberg-daybreak-asia/investors-look-ahead-to-fed-decision/",
          sourceName: "Bloomberg",
          snippet: "Podcast episode about the Federal Reserve rate decision and Asian markets.",
          publishedAt: new Date().toISOString(),
          rawText: "Podcast episode show notes about the Federal Reserve rate decision and Asian equities."
        },
        {
          title: "Asian shares fall after Federal Reserve holds rates",
          url: "https://www.reuters.com/markets/asia/fed-rate-decision-asian-shares-2026-07-28/",
          sourceName: "Reuters",
          snippet: "Asian shares fall after the Federal Reserve held rates steady.",
          publishedAt: new Date().toISOString(),
          rawText: "Asian shares fall after the Federal Reserve held rates steady as investors assessed the policy path."
        }
      ]
    });

    const sources = await collectSources(task, adapter);
    assert.equal(sources[0]?.sourceName, "Reuters");
  });

  it("does not rank social posts above non-social event coverage", async () => {
    const task = {
      id: "latest-social-task",
      title: "Federal Reserve rate decision impact on Asian equities",
      objective: "Find latest event coverage for the Federal Reserve rate decision impact on Asian equities.",
      queries: ["latest Federal Reserve rate decision Asian equities"],
      expectedOutput: "Recent event sources",
      completionCriteria: ["Non-social source is preferred"],
      status: "pending" as const
    };
    const adapter = new StaticSearchAdapter({
      [task.queries[0] ?? ""]: [
        {
          title: "Asian Stocks Fall as US Central Bank Holds Key Interest Rate Steady",
          url: "https://www.facebook.com/example/posts/fed-rate-decision",
          sourceName: "Facebook",
          snippet: "Asian stocks fall after the Federal Reserve rate decision.",
          publishedAt: new Date().toISOString(),
          rawText: "Asian stocks fall after the Federal Reserve rate decision."
        },
        {
          title: "Asian shares fall after Federal Reserve holds rates",
          url: "https://www.reuters.com/markets/asia/fed-rate-decision-asian-shares-2026-07-28/",
          sourceName: "Reuters",
          snippet: "Asian shares fall after the Federal Reserve held rates steady.",
          publishedAt: new Date().toISOString(),
          rawText: "Asian shares fall after the Federal Reserve held rates steady."
        }
      ]
    });

    const sources = await collectSources(task, adapter);
    assert.equal(sources[0]?.sourceName, "Reuters");
  });
});

function jsonFetch(payload: unknown): HttpFetch {
  return async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    async json(): Promise<unknown> {
      return payload;
    },
    async text(): Promise<string> {
      return JSON.stringify(payload);
    }
  });
}

function textFetch(payload: string): HttpFetch {
  return async (): Promise<HttpResponse> => ({
    ok: true,
    status: 200,
    statusText: "OK",
    async json(): Promise<unknown> {
      return {};
    },
    async text(): Promise<string> {
      return payload;
    }
  });
}
