import { useCallback, useMemo, useState } from "react";
import type { FormEvent } from "react";

import {
  downloadMarketBundle,
  fetchApiTokens,
  fetchApiUsage,
  fetchMarketListings,
  issueApiToken,
  publishAgentToMarket,
  revokeApiToken,
  unpublishMarketListing,
  type AgentDetail,
  type ApiTokenRecord,
  type ApiUsageSummary,
  type BundleMarketListing,
  type IssuedApiToken
} from "./api";
import { useAsync } from "./useAsync";

export function CommercialPanel({ agent }: { agent: AgentDetail }) {
  const agentId = agent.summary.id;
  const loader = useCallback(async () => {
    const [tokens, usage, listings] = await Promise.all([
      fetchApiTokens(agentId),
      fetchApiUsage(agentId),
      fetchMarketListings(true)
    ]);
    return {
      tokens,
      usage,
      listings: listings.filter((listing) => listing.agentId === agentId || listing.sourceAgentId === agentId)
    };
  }, [agentId]);
  const { data, error, loading, reload } = useAsync(loader);
  const [tokenLabel, setTokenLabel] = useState("partner-app");
  const [issuedToken, setIssuedToken] = useState<IssuedApiToken | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenMessage, setTokenMessage] = useState<string | null>(null);
  const [marketBusy, setMarketBusy] = useState(false);
  const [marketMessage, setMarketMessage] = useState<string | null>(null);
  const [marketTitle, setMarketTitle] = useState(`${agent.summary.shortName} Certified Asset`);
  const [marketPrice, setMarketPrice] = useState("9900");

  const activeListings = useMemo(
    () => (data?.listings ?? []).filter((listing) => !listing.unpublishedAt),
    [data?.listings]
  );

  async function onIssueToken(event: FormEvent) {
    event.preventDefault();
    setTokenBusy(true);
    setTokenMessage("签发中…");
    setIssuedToken(null);
    try {
      const issued = await issueApiToken(agentId, tokenLabel);
      setIssuedToken(issued);
      setTokenMessage("Token 已签发。明文只显示一次，请立即交给调用方保存。");
      reload();
    } catch (err) {
      setTokenMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setTokenBusy(false);
    }
  }

  async function onRevoke(token: ApiTokenRecord) {
    setTokenBusy(true);
    setTokenMessage(`吊销 ${token.label}…`);
    try {
      await revokeApiToken(agentId, token.id);
      setTokenMessage("Token 已吊销，后续 /v1 调用会返回 403。");
      reload();
    } catch (err) {
      setTokenMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setTokenBusy(false);
    }
  }

  async function onPublish(event: FormEvent) {
    event.preventDefault();
    setMarketBusy(true);
    setMarketMessage("上架中…");
    try {
      const priceCents = Number.parseInt(marketPrice, 10);
      const listing = await publishAgentToMarket(agentId, {
        title: marketTitle,
        priceCents: Number.isFinite(priceCents) ? priceCents : undefined,
        currency: "USD",
        license: "commercial-evaluation"
      });
      setMarketMessage(`已上架：${listing.title}`);
      reload();
    } catch (err) {
      setMarketMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setMarketBusy(false);
    }
  }

  async function onDownload(listing: BundleMarketListing) {
    setMarketBusy(true);
    setMarketMessage("准备下载 Bundle…");
    try {
      const bundle = await downloadMarketBundle(listing.id);
      downloadJson(`${listing.shortName.toLowerCase()}-${listing.id}-bundle.json`, bundle);
      setMarketMessage("Bundle 已下载，证书随 manifest 保留。");
    } catch (err) {
      setMarketMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setMarketBusy(false);
    }
  }

  async function onUnpublish(listing: BundleMarketListing) {
    setMarketBusy(true);
    setMarketMessage(`撤架 ${listing.title}…`);
    try {
      await unpublishMarketListing(listing.id);
      setMarketMessage("Listing 已撤架，provenance 保留但不再可下载。");
      reload();
    } catch (err) {
      setMarketMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setMarketBusy(false);
    }
  }

  return (
    <section className="panel section commercial-panel" aria-label="商业化调用与分发">
      <div className="commercial-head">
        <div>
          <p className="lab-kicker">Commercial Surface</p>
          <h3>调用权与资产分发</h3>
          <p className="muted">
            Token 用于外部应用调用 `/v1`；Market 只上架带 EVO 证书的 Bundle，证明训练成果可交易。
          </p>
        </div>
        <span className="status-pill" data-status={agent.summary.evolution ? "idle" : "blocked"}>
          {agent.summary.evolution ? "可上架" : "需先认证"}
        </span>
      </div>

      {loading && !data ? <p className="muted">加载商业化状态…</p> : null}
      {error ? <p className="form-error">{error}</p> : null}

      <div className="commercial-grid">
        <div className="commercial-card">
          <div className="output-head">
            <strong>API Token</strong>
            <span className="muted">{data?.tokens.length ?? 0} 个</span>
          </div>
          <form className="commercial-form" onSubmit={onIssueToken}>
            <label>
              <span>调用方标签</span>
              <input value={tokenLabel} onChange={(event) => setTokenLabel(event.target.value)} />
            </label>
            <button className="primary-btn" type="submit" disabled={tokenBusy}>
              生成调用 Token
            </button>
          </form>

          {issuedToken ? (
            <div className="token-secret" role="status">
              <span>只显示一次</span>
              <code>{issuedToken.token}</code>
            </div>
          ) : null}
          {tokenMessage ? <p className="muted">{tokenMessage}</p> : null}

          <TokenList tokens={data?.tokens ?? []} busy={tokenBusy} onRevoke={onRevoke} />
        </div>

        <div className="commercial-card">
          <div className="output-head">
            <strong>Usage</strong>
            <span className="muted">计量</span>
          </div>
          <UsageBlock usage={data?.usage ?? null} tokens={data?.tokens ?? []} />
        </div>

        <div className="commercial-card commercial-card-wide">
          <div className="output-head">
            <strong>Bundle Market</strong>
            <span className="muted">{activeListings.length} 个上架中</span>
          </div>
          <form className="commercial-form commercial-market-form" onSubmit={onPublish}>
            <label>
              <span>Listing 标题</span>
              <input value={marketTitle} onChange={(event) => setMarketTitle(event.target.value)} />
            </label>
            <label>
              <span>价格（美分）</span>
              <input
                inputMode="numeric"
                value={marketPrice}
                onChange={(event) => setMarketPrice(event.target.value)}
              />
            </label>
            <button className="primary-btn" type="submit" disabled={marketBusy || !agent.summary.evolution}>
              上架到市场
            </button>
          </form>
          {!agent.summary.evolution ? (
            <p className="muted">未获得 EVO 证书，不能进入市场。先到「证明」Tab 完成进化认证。</p>
          ) : null}
          {marketMessage ? <p className="muted">{marketMessage}</p> : null}
          <MarketList
            listings={data?.listings ?? []}
            busy={marketBusy}
            onDownload={onDownload}
            onUnpublish={onUnpublish}
          />
        </div>
      </div>
    </section>
  );
}

function TokenList({
  tokens,
  busy,
  onRevoke
}: {
  tokens: ApiTokenRecord[];
  busy: boolean;
  onRevoke: (token: ApiTokenRecord) => void;
}) {
  if (tokens.length === 0) {
    return <p className="muted">暂无 token。签发后，调用方即可用 SDK 接入 `/v1`。</p>;
  }
  return (
    <ul className="commercial-list">
      {tokens.map((token) => (
        <li key={token.id}>
          <div>
            <strong>{token.label}</strong>
            <p className="muted">
              {token.id} · 调用 {token.useCount} 次
              {token.lastUsedAt ? ` · 最近 ${formatTime(token.lastUsedAt)}` : ""}
            </p>
          </div>
          {token.revokedAt ? (
            <span className="status-pill" data-status="failed">
              已吊销
            </span>
          ) : (
            <button className="refresh-btn" type="button" disabled={busy} onClick={() => onRevoke(token)}>
              吊销
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function UsageBlock({ usage, tokens }: { usage: ApiUsageSummary | null; tokens: ApiTokenRecord[] }) {
  if (!usage) {
    return <p className="muted">暂无计量数据。</p>;
  }
  const topToken = Object.entries(usage.byToken).sort((a, b) => b[1] - a[1])[0];
  const topTokenLabel = topToken
    ? tokens.find((token) => token.id === topToken[0])?.label ?? topToken[0]
    : "—";
  return (
    <div className="commercial-usage">
      <div className="metric-card">
        <span>总调用</span>
        <strong>{usage.totalCalls}</strong>
      </div>
      <div className="metric-card">
        <span>Ask</span>
        <strong>{usage.byEndpoint.ask ?? 0}</strong>
      </div>
      <div className="metric-card">
        <span>Top buyer</span>
        <strong>{topTokenLabel}</strong>
      </div>
      <p className="muted">
        最近调用：{usage.lastCalledAt ? formatTime(usage.lastCalledAt) : "暂无"}
      </p>
    </div>
  );
}

function MarketList({
  listings,
  busy,
  onDownload,
  onUnpublish
}: {
  listings: BundleMarketListing[];
  busy: boolean;
  onDownload: (listing: BundleMarketListing) => void;
  onUnpublish: (listing: BundleMarketListing) => void;
}) {
  if (listings.length === 0) {
    return <p className="muted">暂无 listing。上架后可下载带证书 Bundle 分发给客户。</p>;
  }
  return (
    <ul className="commercial-list">
      {listings.map((listing) => (
        <li key={listing.id}>
          <div>
            <strong>{listing.title}</strong>
            <p className="muted">
              {listing.certified ? listing.evolution?.stage.toUpperCase() : "UNCERTIFIED"} · 记忆{" "}
              {listing.assets.memoryChunks} · 实体 {listing.assets.graphEntities}
              {listing.priceCents !== undefined ? ` · ${formatPrice(listing.priceCents, listing.currency)}` : ""}
              {listing.unpublishedAt ? ` · 已撤架 ${formatTime(listing.unpublishedAt)}` : ""}
            </p>
          </div>
          <div className="commercial-actions">
            <button
              className="refresh-btn"
              type="button"
              disabled={busy || Boolean(listing.unpublishedAt)}
              onClick={() => onDownload(listing)}
            >
              下载 Bundle
            </button>
            {!listing.unpublishedAt ? (
              <button className="refresh-btn" type="button" disabled={busy} onClick={() => onUnpublish(listing)}>
                撤架
              </button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function downloadJson(fileName: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function formatPrice(cents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 0
  }).format(cents / 100);
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString("zh-CN");
}
