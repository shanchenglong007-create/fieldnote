"use client";

import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatUsd, parseNum, shortAddress } from "@/lib/format";
import { buildReceiptMessage } from "@/lib/receipt";
import type { Memo } from "@/lib/types";

type SignMessage = (message: string) => Promise<Uint8Array | null>;

export type ConnectedWallet = {
  name: string;
  address: string;
  signMessage: SignMessage;
  disconnect: () => Promise<void>;
};

type Choice = {
  key: string;
  name: string;
  icon: string | null;
  connect: () => Promise<ConnectedWallet | null>;
};

type Injected = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  disconnect?: () => Promise<void>;
  signMessage?: (
    message: Uint8Array,
    display?: "utf8",
  ) => Promise<{ signature: Uint8Array } | Uint8Array>;
};

declare global {
  interface Window {
    solana?: Injected;
    solflare?: Injected;
  }
}

export function useSolanaWallet() {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const read = () => setChoices(discover());
    read();
    const api = getWallets();
    const stopRegister = api.on("register", read);
    const stopUnregister = api.on("unregister", read);
    return () => {
      stopRegister();
      stopUnregister();
    };
  }, []);

  return { choices, wallet, open, setOpen, setWallet };
}

export function WalletButton({
  wallet,
  onOpen,
  onDisconnect,
}: {
  wallet: ConnectedWallet | null;
  onOpen: () => void;
  onDisconnect: () => void;
}) {
  if (!wallet) {
    return (
      <Button type="button" variant="outline" onClick={onOpen}>
        Connect wallet
      </Button>
    );
  }
  return (
    <Button type="button" variant="outline" onClick={onDisconnect}>
      {wallet.name} {shortAddress(wallet.address)}
    </Button>
  );
}

export function WalletDialog({
  open,
  choices,
  onOpenChange,
  onConnected,
}: {
  open: boolean;
  choices: Choice[];
  onOpenChange: (open: boolean) => void;
  onConnected: (wallet: ConnectedWallet) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Connect a Solana wallet</DialogTitle>
          <DialogDescription>
            Fieldnote reads your associated token account. Connecting does not approve a transfer.
          </DialogDescription>
        </DialogHeader>
        {choices.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No Solana wallet was found in this browser. Install Phantom or Solflare, then refresh.
            The memo does not need a wallet.
          </p>
        ) : (
          <ul className="space-y-2">
            {choices.map((choice) => (
              <li key={choice.key}>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full justify-start"
                  onClick={async () => {
                    const connected = await choice.connect();
                    if (connected) {
                      onConnected(connected);
                      onOpenChange(false);
                    }
                  }}
                >
                  {choice.icon ? (
                    // Wallet icons are data URIs supplied by the extension.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={choice.icon} alt="" className="size-5" />
                  ) : null}
                  {choice.name}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

type HoldingAccount = {
  address: string;
  program: string;
  exists: boolean;
  uiAmount: string | null;
};

export function HoldingPanel({
  memo,
  wallet,
}: {
  memo: Memo;
  wallet: ConnectedWallet | null;
}) {
  const [accounts, setAccounts] = useState<HoldingAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourcePath, setSourcePath] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [signing, setSigning] = useState(false);

  useEffect(() => {
    if (!wallet) return;
    const owner = wallet.address;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/holding", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ owner, mint: memo.mint }),
          signal: controller.signal,
        });
        const payload = (await response.json()) as {
          accounts?: HoldingAccount[];
          source?: { path?: string; error?: string | null; ok?: boolean };
          message?: string;
        };
        if (!response.ok || !payload.source?.ok) {
          setError(payload.source?.error ?? payload.message ?? "The balance read failed.");
          setSourcePath(payload.source?.path ?? null);
          return;
        }
        setAccounts(payload.accounts ?? []);
        setSourcePath(payload.source.path ?? null);
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError("The balance read failed.");
      }
    })();
    return () => controller.abort();
  }, [wallet, memo.mint]);

  const message = buildReceiptMessage(memo);
  const existing = accounts?.filter((account) => account.exists) ?? [];

  return (
    <section className="mt-10 border-t border-border pt-6">
      <h2 className="font-heading text-2xl">Your holding</h2>
      {!wallet ? (
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          Connect a Solana wallet to read the associated token account for this mint. Fieldnote
          asks for a signature only if you sign the read receipt below. It never sends a
          transaction.
        </p>
      ) : (
        <div className="mt-3 space-y-3 text-sm leading-6">
          <p>
            {wallet.name} {shortAddress(wallet.address)}
          </p>
          {error ? <p role="alert">{error}</p> : null}
          {accounts && existing.length === 0 ? (
            <p>
              No associated token account exists for this wallet and mint on SPL Token or
              Token-2022. A missing account is not reported as a balance of zero.
            </p>
          ) : null}
          {existing.map((account) => {
            const amount = parseNum(account.uiAmount);
            const value =
              amount != null && memo.snapshot.priceUsd != null ? amount * memo.snapshot.priceUsd : null;
            return (
              <p key={account.address}>
                {account.program} account {shortAddress(account.address)} holds{" "}
                {account.uiAmount ?? "an amount the RPC did not return"}.
                {value != null ? (
                  <>
                    {" "}
                    At the memo price that is {formatUsd(value)}, computed in this browser from that
                    balance and the CoinGecko price {memo.price.text}.
                  </>
                ) : null}
              </p>
            );
          })}
          {sourcePath ? (
            <p className="font-mono text-[11px] text-muted-foreground">Solana RPC {sourcePath}</p>
          ) : null}
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="text-xs tracking-wide text-muted-foreground uppercase">Read receipt</p>
            <pre className="mt-2 whitespace-pre-wrap font-mono text-xs leading-5">{message}</pre>
            <Button
              type="button"
              className="mt-3"
              disabled={signing}
              onClick={async () => {
                setSigning(true);
                setVerified(null);
                try {
                  const signature = await wallet.signMessage(message);
                  if (!signature) {
                    setReceipt("The wallet did not return a signature.");
                    return;
                  }
                  const response = await fetch("/api/receipt", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      owner: wallet.address,
                      message,
                      signature: bytesToBase64(signature),
                    }),
                  });
                  const payload = (await response.json()) as { valid?: boolean };
                  setVerified(payload.valid === true);
                  setReceipt(
                    payload.valid
                      ? "Signature verified. No transaction was sent."
                      : "The signature did not verify for this message.",
                  );
                } catch {
                  setReceipt("The wallet closed the signature request.");
                } finally {
                  setSigning(false);
                }
              }}
            >
              {signing ? "Waiting for wallet" : "Sign read receipt"}
            </Button>
            {receipt ? (
              <p className="mt-2" role="status">
                {verified === false ? "" : ""}
                {receipt}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

function discover(): Choice[] {
  const choices: Choice[] = [];
  const seen = new Set<string>();
  try {
    for (const wallet of getWallets().get()) {
      if (!wallet.chains.some((chain) => chain.startsWith("solana:"))) continue;
      const key = `standard:${wallet.name}`;
      if (seen.has(wallet.name)) continue;
      seen.add(wallet.name);
      choices.push({
        key,
        name: wallet.name,
        icon: wallet.icon,
        connect: () => connectStandard(wallet),
      });
    }
  } catch {
    // The browser has no wallet-standard registry yet.
  }
  const injected: [string, Injected | undefined][] = [
    ["Phantom", window.solana?.isPhantom ? window.solana : undefined],
    ["Solflare", window.solflare],
  ];
  for (const [name, provider] of injected) {
    if (!provider || seen.has(name)) continue;
    seen.add(name);
    choices.push({
      key: `injected:${name}`,
      name,
      icon: null,
      connect: () => connectInjected(name, provider),
    });
  }
  return choices;
}

async function connectStandard(wallet: Wallet): Promise<ConnectedWallet | null> {
  const connect = feature<(input?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }>>(
    wallet,
    "standard:connect",
    "connect",
  );
  const sign = feature<
    (input: { account: WalletAccount; message: Uint8Array }) => Promise<
      readonly { signature: Uint8Array }[]
    >
  >(wallet, "solana:signMessage", "signMessage");
  const disconnect = feature<() => Promise<void>>(wallet, "standard:disconnect", "disconnect");
  if (!connect) return null;
  const result = await connect();
  const account = result.accounts[0];
  if (!account) return null;
  return {
    name: wallet.name,
    address: account.address,
    disconnect: async () => {
      await disconnect?.();
    },
    signMessage: async (message) => {
      if (!sign) return null;
      const signed = await sign({ account, message: new TextEncoder().encode(message) });
      const first = Array.isArray(signed) ? signed[0] : null;
      return first?.signature ?? null;
    },
  };
}

async function connectInjected(name: string, provider: Injected): Promise<ConnectedWallet | null> {
  const result = await provider.connect();
  const address = result.publicKey.toString();
  return {
    name,
    address,
    disconnect: async () => {
      await provider.disconnect?.();
    },
    signMessage: async (message) => {
      if (!provider.signMessage) return null;
      const signed = await provider.signMessage(new TextEncoder().encode(message), "utf8");
      if (signed instanceof Uint8Array) return signed;
      return signed.signature ?? null;
    },
  };
}

function feature<T>(wallet: Wallet, name: string, method: string): T | null {
  const features = wallet.features as Readonly<Record<string, unknown>>;
  const entry = features[name];
  if (!entry || typeof entry !== "object") return null;
  const fn = (entry as Record<string, unknown>)[method];
  return typeof fn === "function" ? (fn.bind(entry) as T) : null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
