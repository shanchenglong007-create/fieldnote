"use client";

import { useMemo, useState } from "react";

import { Attribution } from "@/components/attribution";
import { MemoView } from "@/components/memo-view";
import { Trace } from "@/components/trace";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  useSolanaWallet,
  WalletButton,
  WalletDialog,
  type ConnectedWallet,
} from "@/components/wallet";
import { diffSnapshots, type Snapshot } from "@/lib/delta";
import { shortAddress } from "@/lib/format";
import type { AgentEvent, AgentStep, Candidate, Memo, ResolveResult } from "@/lib/types";

const EXAMPLES = [
  { label: "BONK", query: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { label: "JUP", query: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { label: "WIF", query: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { label: "Wrapped SOL", query: "So11111111111111111111111111111111111111112" },
];

export function Desk() {
  const walletState = useSolanaWallet();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [memo, setMemo] = useState<Memo | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [deltas, setDeltas] = useState<ReturnType<typeof diffSnapshots>>([]);
  const [previousAt, setPreviousAt] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [pendingQuery, setPendingQuery] = useState("");

  const running = busy && !memo;

  async function onSubmit(value: string) {
    const trimmed = value.trim();
    if (!trimmed || busy) return;
    setQuery(trimmed);
    setError(null);
    setMemo(null);
    setSteps([]);
    setNote(null);
    setBusy(true);
    try {
      const response = await fetch("/api/resolve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });
      const result = (await response.json()) as ResolveResult;
      if (result.kind === "error") {
        setError(result.message);
        setBusy(false);
        return;
      }
      if (result.kind === "choose") {
        setPendingQuery(result.query);
        setCandidates(result.candidates);
        setBusy(false);
        return;
      }
      const resolved =
        result.note ??
        (result.name ? `Using ${result.name} (${result.symbol ?? "ticker not returned"}).` : null);
      await runMemo(result.query, result.mint, resolved);
    } catch {
      setError("The desk could not reach the server.");
      setBusy(false);
    }
  }

  async function runMemo(original: string, mint: string, resolved: string | null) {
    setBusy(true);
    setError(null);
    setMemo(null);
    setNote(resolved);
    setSteps([
      {
        id: "resolve",
        title: "Accept the mint",
        status: "done",
        detail: resolved ?? mint,
      },
    ]);
    try {
      const response = await fetch("/api/diligence", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: original, mint }),
      });
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        setError(payload?.message ?? "The run did not start.");
        setBusy(false);
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as AgentEvent;
          if (event.type === "step") {
            setSteps((current) => {
              const next = current.filter((step) => step.id !== event.step.id);
              return [...next, event.step];
            });
          } else if (event.type === "memo") {
            const compared = compareWithSaved(event.memo);
            setDeltas(compared.deltas);
            setPreviousAt(compared.previousAt);
            setMemo(event.memo);
          } else {
            setError(event.message);
          }
        }
      }
    } catch {
      setError("The run stopped while reading the response.");
    } finally {
      setBusy(false);
    }
  }

  const orderedSteps = useMemo(() => steps, [steps]);

  return (
    <div className="min-h-full bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="font-mono text-[11px] tracking-[0.22em]">FIELDNOTE</p>
            <p className="text-sm text-muted-foreground">Solana token due diligence</p>
          </div>
          <div className="flex items-center gap-4">
            <Attribution className="hidden text-xs text-muted-foreground sm:block" />
            <WalletButton
              wallet={walletState.wallet}
              onOpen={() => walletState.setOpen(true)}
              onDisconnect={() => {
                void walletState.wallet?.disconnect();
                walletState.setWallet(null);
              }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
        <section className="max-w-3xl">
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase">
            Research only · No transactions · Solana mainnet
          </p>
          <h1 className="mt-3 font-heading text-4xl leading-tight tracking-tight sm:text-6xl">
            A due-diligence memo for any Solana token.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
            Paste a mint or a ticker. Fieldnote reads CoinGecko and the Solana mint account, then
            writes a short note in which every figure is footnoted, plus a 0–100 trend score from
            hourly EMA20/EMA60 and volume. It does not trade, sign swaps, or move funds. Without
            a CoinGecko key it uses the free GeckoTerminal path; with a Pro key it uses the full
            CoinGecko API.
          </p>
        </section>

        <form
          className="mt-8 flex flex-col gap-3 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            void onSubmit(query);
          }}
        >
          <label className="sr-only" htmlFor="query">
            Mint address or ticker
          </label>
          <Input
            id="query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="BONK, or a Solana mint address"
            className="h-12! bg-card px-3 text-base"
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit" className="h-12! px-5" disabled={busy || !query.trim()}>
            {busy ? "Writing" : "Write the memo"}
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <Button
              key={example.label}
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void onSubmit(example.query)}
            >
              {example.label}
            </Button>
          ))}
        </div>

        {error ? (
          <p
            role="alert"
            className="mt-6 max-w-2xl border border-destructive/40 bg-card px-4 py-3 text-sm leading-6"
          >
            {error}
          </p>
        ) : null}

        {!memo && !busy && !error ? (
          <section className="mt-12 grid gap-6 border-t border-border pt-8 sm:grid-cols-2 lg:grid-cols-4">
            <Method
              title="Price and liquidity"
              body="Daily candles, token-only reserve, and pool reserve are kept as separate figures, each tied to the call that returned it."
            />
            <Method
              title="Holders and security"
              body="CoinGecko's holder distribution is set next to the mint account: authorities, supply, and Token-2022 extensions."
            />
            <Method
              title="Nothing filled in"
              body="If a source omits a number, the memo says “not returned”. It does not substitute zero, a guess, or a model. Sections that need a Pro key are marked, not faked, in no-key mode."
            />
            <Method
              title="Trend score"
              body="Hourly EMA20/EMA60 plus volume against its 20-hour average, scored 0–100 with every deduction explained. Unknown caps the score at 79; a confirmed honeypot caps it at 20."
            />
          </section>
        ) : null}

        {orderedSteps.length > 0 ? (
          <section className="mt-10 grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
            <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
              <h2 className="font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase">
                Agent
              </h2>
              <div className="mt-4">
                <Trace steps={orderedSteps} />
              </div>
            </aside>
            <div>
              {memo ? (
                <MemoView
                  memo={memo}
                  note={note}
                  wallet={walletState.wallet}
                  deltas={deltas}
                  previousAt={previousAt}
                />
              ) : (
                <div className="bg-card px-5 py-8 sm:px-8" aria-live="polite">
                  <p className="font-heading text-3xl">Gathering sources.</p>
                  <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                    {running
                      ? "The memo is written after the calls return. Numbers will not appear before then."
                      : "The run ended before a memo was written."}
                  </p>
                </div>
              )}
            </div>
          </section>
        ) : null}

        {memo ? null : walletState.wallet ? (
          <p className="mt-8 text-sm text-muted-foreground">
            {walletState.wallet.name} is connected. A holding is read after a memo exists.
          </p>
        ) : null}
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>Fieldnote cannot submit a transaction. A read receipt is a signature over the note, not a transfer.</p>
          <Attribution />
        </div>
      </footer>

      <WalletDialog
        open={walletState.open}
        choices={walletState.choices}
        onOpenChange={walletState.setOpen}
        onConnected={(wallet: ConnectedWallet) => walletState.setWallet(wallet)}
      />
      <Dialog open={candidates.length > 0} onOpenChange={(open) => !open && setCandidates([])}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Which token?</DialogTitle>
            <DialogDescription>
              CoinGecko search returned more than one Solana mint for “{pendingQuery}”. Pick one.
              Ranks, when shown, are the search result’s market cap rank.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-80 space-y-2 overflow-auto">
            {candidates.map((candidate) => (
              <li key={candidate.mint}>
                <button
                  type="button"
                  className="w-full border border-border px-3 py-2 text-left hover:bg-secondary"
                  onClick={() => {
                    setCandidates([]);
                    void runMemo(
                      pendingQuery,
                      candidate.mint,
                      `“${pendingQuery}” selected as ${candidate.name}.`,
                    );
                  }}
                >
                  <span className="block text-sm font-medium">
                    {candidate.name} ({candidate.symbol})
                  </span>
                  <span className="mt-1 block font-mono text-[11px] text-muted-foreground">
                    {shortAddress(candidate.mint)}
                    {candidate.marketCapRank != null
                      ? ` · market cap rank ${candidate.marketCapRank}`
                      : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function compareWithSaved(memo: Memo): {
  deltas: ReturnType<typeof diffSnapshots>;
  previousAt: string | null;
} {
  const key = `fieldnote:snapshot:${memo.mint}`;
  const next: Snapshot = { generatedAt: memo.generatedAt, ...memo.snapshot };
  try {
    const stored = localStorage.getItem(key);
    localStorage.setItem(key, JSON.stringify(next));
    if (!stored) return { deltas: [], previousAt: null };
    const previous = JSON.parse(stored) as Snapshot;
    if (previous.generatedAt === next.generatedAt) return { deltas: [], previousAt: null };
    return { deltas: diffSnapshots(previous, next), previousAt: previous.generatedAt };
  } catch {
    return { deltas: [], previousAt: null };
  }
}

function Method({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h2 className="font-heading text-2xl">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
    </div>
  );
}
