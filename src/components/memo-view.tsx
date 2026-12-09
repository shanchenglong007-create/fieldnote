"use client";

import type { ReactNode } from "react";

import { Attribution } from "@/components/attribution";
import { HolderChart, PriceChart } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HoldingPanel, type ConnectedWallet } from "@/components/wallet";
import type { Delta } from "@/lib/delta";
import { formatCount, formatPct, formatUsd, shortAddress } from "@/lib/format";
import { memoToMarkdown } from "@/lib/markdown";
import type { Cited, Memo, Source } from "@/lib/types";

export function MemoView({
  memo,
  note,
  wallet,
  deltas,
  previousAt,
}: {
  memo: Memo;
  note: string | null;
  wallet: ConnectedWallet | null;
  deltas: Delta[];
  previousAt: string | null;
}) {

  const title = memo.symbol ?? memo.name ?? shortAddress(memo.mint);
  const flagged = memo.flags.filter((flag) => flag.level === "flag");

  return (
    <article className="bg-card px-5 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase">
            Field note
          </p>
          <h2 className="mt-2 font-heading text-4xl tracking-tight sm:text-5xl">{title}</h2>
          {memo.name && memo.symbol ? (
            <p className="mt-1 text-muted-foreground">{memo.name}</p>
          ) : null}
        </div>
        {memo.imageUrl ? (
          // CoinGecko hosts the token image. Next's optimizer is not required for a remote logo.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={memo.imageUrl}
            alt=""
            className="size-14 rounded-full border border-border object-cover"
          />
        ) : null}
      </div>
      <p className="mt-4 max-w-3xl text-sm leading-6">{memo.summary}</p>
      {note ? <p className="mt-3 text-sm text-muted-foreground">{note}</p> : null}
      <p className="mt-3 break-all font-mono text-xs text-muted-foreground">{memo.mint}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant={flagged.length ? "destructive" : "secondary"}>
          {flagged.length} flag{flagged.length === 1 ? "" : "s"}
        </Badge>
        <Badge variant="outline">{memo.sources.length} sources</Badge>
        <Attribution className="self-center text-xs text-muted-foreground" />
      </div>

      {deltas.length > 0 && previousAt ? (
        <section className="mt-6 border border-border px-4 py-3">
          <h3 className="text-sm font-medium">Since the note saved in this browser</h3>
          <p className="mt-1 text-xs text-muted-foreground">{previousAt}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {deltas.map((delta) => (
              <li key={delta.label}>
                {delta.label}: {formatSnapshot(delta.label, delta.previous)} to{" "}
                {formatSnapshot(delta.label, delta.next)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Flags</h3>
        <ul className="mt-3 divide-y divide-border border-y border-border">
          {memo.flags.map((flag) => (
            <li key={`${flag.level}-${flag.title}`} className="grid gap-1 py-3 sm:grid-cols-[110px_1fr]">
              <span className="font-mono text-[11px] tracking-wide uppercase">{flag.level}</span>
              <p className="text-sm leading-6">
                <span className="font-medium">{flag.title}. </span>
                {flag.detail}
                {flag.sourceIds.map((id) => (
                  <Footnote key={id} id={id} sources={memo.sources} />
                ))}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Trend score</h3>
        {memo.trend ? (
          <>
            <p className="mt-3 text-sm leading-6">
              <span className="font-mono text-lg">
                {memo.trend.score}/100
              </span>{" "}
              — {memo.trend.verdict}
              {memo.trendSourceId ? (
                <Footnote id={memo.trendSourceId} sources={memo.sources} />
              ) : null}
            </p>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              Trend: {memo.trend.trend}
              {memo.trend.ema20 != null && memo.trend.ema60 != null
                ? ` (EMA20 ${memo.trend.ema20.toLocaleString("en-US", { maximumFractionDigits: 6 })} vs EMA60 ${memo.trend.ema60.toLocaleString("en-US", { maximumFractionDigits: 6 })}, ${memo.trend.closesUsed} hourly closes)`
                : ` (${memo.trend.closesUsed} hourly closes)`}
              . Volume vs 20h average:{" "}
              {memo.trend.volumeRatio == null
                ? "not returned"
                : `${memo.trend.volumeRatio.toFixed(2)}x, ${memo.trend.volumeConfirmed ? "confirmed (≥ 1.2x)" : "not confirmed (< 1.2x)"}`}
              . The trend is the top pool&apos;s price series, not necessarily the
              token&apos;s own USD price.
            </p>
            <ul className="mt-3 space-y-2 text-sm leading-6">
              {memo.trend.reasons.map((reason) => (
                <li key={`${reason.label}-${reason.delta}`}>
                  <span className="font-medium">{reason.label}</span>{" "}
                  <span className="font-mono text-xs">
                    ({reason.delta >= 0 ? `+${reason.delta}` : reason.delta})
                  </span>
                  : {reason.detail}
                </li>
              ))}
            </ul>
            {memo.trend.unknown.length > 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Unknown (capped the score at 79): {memo.trend.unknown.join(", ")}. Unknown
                means the check could not run — it does not mean safe.
              </p>
            ) : null}
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Trend was not scored — the top pool returned no hourly OHLCV.
          </p>
        )}
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Price and liquidity</h3>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <Fact label="Price" cited={memo.price} sources={memo.sources} />
          <Fact label="24h change, top pool" cited={memo.change24h} sources={memo.sources} />
          <Fact label="Market cap" cited={memo.marketCap} sources={memo.sources} />
          <Fact label="Fully diluted value" cited={memo.fdv} sources={memo.sources} />
          <Fact label="24h volume" cited={memo.volume24h} sources={memo.sources} />
          <Fact label="Token reserve" cited={memo.tokenReserve} sources={memo.sources} />
          <Fact
            label={memo.topPoolName ? `Top pool reserve, ${memo.topPoolName}` : "Top pool reserve"}
            cited={memo.topPoolReserve}
            sources={memo.sources}
          />
          <Fact label="GT score" cited={memo.gtScore} sources={memo.sources} />
        </dl>
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Price history</h3>
        <p className="mt-3 max-w-3xl text-sm leading-6">
          {memo.historyProse}
          {memo.historySourceId ? <Footnote id={memo.historySourceId} sources={memo.sources} /> : null}
        </p>
        <PriceChart candles={memo.candles} />
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Pools</h3>
        <p className="mt-3 max-w-3xl text-sm leading-6">{memo.poolsProse}</p>
        <DataTable
          columns={["Pool", "DEX", "Reserve", "24h volume", "24h change"]}
          rows={memo.pools.map((pool) => [
            pool.name,
            pool.dex,
            <CitedText key="r" cited={pool.reserve} sources={memo.sources} />,
            <CitedText key="v" cited={pool.volume} sources={memo.sources} />,
            <CitedText key="c" cited={pool.change} sources={memo.sources} />,
          ])}
        />
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Holders</h3>
        <p className="mt-3 max-w-3xl text-sm leading-6">{memo.holdersProse}</p>
        {memo.distribution.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {memo.distribution.map((item) => (
              <li key={item.label} className="border border-border px-2 py-1 text-xs">
                {item.label} <CitedText cited={item.cited} sources={memo.sources} />
              </li>
            ))}
          </ul>
        ) : null}
        <HolderChart points={memo.holderChart} />
        <DataTable
          columns={["Rank", "Address", "Label", "Amount", "Share", "Value"]}
          rows={memo.holders.map((holder) => [
            holder.rank,
            <a
              key={holder.address}
              className="font-mono underline-offset-2 hover:underline"
              href={`https://explorer.solana.com/address/${holder.address}`}
            >
              {shortAddress(holder.address)}
            </a>,
            holder.label,
            holder.amount,
            <CitedText key="p" cited={holder.percentage} sources={memo.sources} />,
            <CitedText key="v" cited={holder.value} sources={memo.sources} />,
          ])}
        />
        <h4 className="mt-6 text-sm font-medium">Largest token accounts on Solana</h4>
        <p className="mt-2 max-w-3xl text-sm leading-6">{memo.largestProse}</p>
        <DataTable
          columns={["Token account", "Owner", "Amount", "Share of supply"]}
          rows={memo.largest.map((row) => [
            shortAddress(row.tokenAccount),
            row.owner === "not returned" ? row.owner : shortAddress(row.owner),
            row.amount,
            <CitedText key="s" cited={row.share} sources={memo.sources} />,
          ])}
        />
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Security</h3>
        <p className="mt-3 max-w-3xl text-sm leading-6">{memo.securityProse}</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="border-b border-border text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="py-2 pr-3 font-medium">Check</th>
                <th className="py-2 pr-3 font-medium">CoinGecko</th>
                <th className="py-2 font-medium">Solana mint account</th>
              </tr>
            </thead>
            <tbody>
              {memo.security.map((row) => (
                <tr key={row.check} className="border-b border-border align-top">
                  <td className="py-2 pr-3">{row.check}</td>
                  <td className="py-2 pr-3 break-all">{row.coingecko}</td>
                  <td className="py-2 break-all">{row.solana}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {memo.extensions.length > 0 ? (
          <ul className="mt-4 space-y-2 text-sm">
            {memo.extensions.map((extension) => (
              <li key={`${extension.name}-${extension.detail}`}>
                <span className="font-medium">{extension.name}. </span>
                {extension.detail}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">Same-category pools</h3>
        <p className="mt-3 max-w-3xl text-sm leading-6">{memo.comparablesProse}</p>
        <DataTable
          columns={["Pool", "Mint", "Price", "FDV", "Reserve", "24h volume"]}
          rows={memo.comparables.map((row) => [
            row.name,
            row.mint === "not returned" ? row.mint : shortAddress(row.mint),
            <CitedText key="p" cited={row.price} sources={memo.sources} />,
            <CitedText key="f" cited={row.fdv} sources={memo.sources} />,
            <CitedText key="r" cited={row.reserve} sources={memo.sources} />,
            <CitedText key="v" cited={row.volume} sources={memo.sources} />,
          ])}
        />
      </section>

      <section className="mt-8">
        <h3 className="font-heading text-2xl">CoinGecko category peers</h3>
        <p className="mt-3 max-w-3xl text-sm leading-6">{memo.peersProse}</p>
        <DataTable
          columns={["Token", "Price", "Market cap", "24h volume", "24h change"]}
          rows={memo.peers.map((peer) => [
            `${peer.name} (${peer.symbol})`,
            <CitedText key="p" cited={peer.price} sources={memo.sources} />,
            <CitedText key="m" cited={peer.marketCap} sources={memo.sources} />,
            <CitedText key="v" cited={peer.volume} sources={memo.sources} />,
            <CitedText key="c" cited={peer.change} sources={memo.sources} />,
          ])}
        />
      </section>

      {memo.description ? (
        <section className="mt-8">
          <h3 className="font-heading text-2xl">Description</h3>
          <p className="mt-3 max-w-3xl text-sm leading-6 whitespace-pre-wrap">{memo.description}</p>
          {memo.descriptionCaveat ? (
            <p className="mt-2 text-xs text-muted-foreground">{memo.descriptionCaveat}</p>
          ) : null}
        </section>
      ) : null}

      <HoldingPanel
        key={`${wallet?.address ?? "disconnected"}:${memo.mint}`}
        memo={memo}
        wallet={wallet}
      />

      <section className="mt-10">
        <h3 className="font-heading text-2xl">Rules</h3>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">
          {memo.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-heading text-2xl">Sources</h3>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const markdown = memoToMarkdown(memo);
              const blob = new Blob([markdown], { type: "text/markdown" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `fieldnote-${memo.symbol ?? memo.mint}.md`;
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download markdown
          </Button>
        </div>
        <ol className="mt-4 space-y-3">
          {memo.sources.map((source, index) => (
            <li
              key={source.id}
              id={`source-${source.id}`}
              className="source-row scroll-mt-24 border border-border px-3 py-2 text-sm target:bg-secondary"
            >
              <span className="font-mono text-xs">{index + 1}.</span> {source.provider}{" "}
              {source.method}{" "}
              <span className="break-all font-mono text-xs">{source.path}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                HTTP {source.status ?? "—"} · {source.fetchedAt}
                {source.ok ? "" : ` · ${source.error ?? "failed"}`}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-muted-foreground">
          Mint on{" "}
          <a
            className="underline underline-offset-2"
            href={`https://explorer.solana.com/address/${memo.mint}`}
          >
            Solana Explorer
          </a>
          {memo.coinId ? (
            <>
              {" "}
              · Listing on{" "}
              <a
                className="underline underline-offset-2"
                href={`https://www.coingecko.com/en/coins/${memo.coinId}`}
              >
                CoinGecko
              </a>
            </>
          ) : null}
          {" "}
          · Pool page on{" "}
          <a
            className="underline underline-offset-2"
            href={`https://www.geckoterminal.com/solana/tokens/${memo.mint}`}
          >
            GeckoTerminal
          </a>
          .
        </p>
        <Attribution className="mt-3 text-xs text-muted-foreground" />
      </section>
    </article>
  );
}

function Fact({ label, cited, sources }: { label: string; cited: Cited; sources: Source[] }) {
  return (
    <div>
      <dt className="text-xs tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-1 font-mono text-sm">
        <CitedText cited={cited} sources={sources} />
      </dd>
    </div>
  );
}

function CitedText({ cited, sources }: { cited: Cited; sources: Source[] }) {
  return (
    <span className="tabular-nums">
      {cited.text}
      <Footnote id={cited.sourceId} sources={sources} />
    </span>
  );
}

function Footnote({ id, sources }: { id: string; sources: Source[] }) {
  const index = sources.findIndex((source) => source.id === id);
  if (index < 0) return null;
  return (
    <a
      href={`#source-${id}`}
      className="ml-0.5 align-super font-mono text-[10px] text-muted-foreground no-underline hover:underline"
    >
      {index + 1}
    </a>
  );
}

function DataTable({
  columns,
  rows,
}: {
  columns: string[];
  rows: (string | number | ReactNode)[][];
}) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="border-b border-border text-xs tracking-wide text-muted-foreground uppercase">
          <tr>
            {columns.map((column) => (
              <th key={column} className="py-2 pr-3 font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-border align-top">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="py-2 pr-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatSnapshot(label: string, value: number): string {
  if (label === "Price" || label === "Token reserve") return formatUsd(value);
  if (label === "Holders") return formatCount(value);
  return formatPct(value);
}
