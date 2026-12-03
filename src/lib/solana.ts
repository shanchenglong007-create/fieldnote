import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";

import { DEFAULT_SOLANA_RPC } from "./constants";
import { asRecord, asString } from "./format";
import { parseLargestAccounts, parseMintAccount, parseOwnerMap } from "./parse";
import type { LargestAccount, MintAccount, Source } from "./types";

/**
 * Reads Solana accounts and verifies an ed25519 signature.
 * This module does not build, sign, or send transactions.
 */

type RpcOutcome = { body: unknown; source: Source };

function rpcHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "solana-rpc";
  }
}

export function solanaRpcUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || DEFAULT_SOLANA_RPC;
}

function explainRpcError(method: string, message: string): string {
  if (
    method === "getTokenLargestAccounts" &&
    /429|too many|blocked|-32602|method not|forbidden/i.test(message)
  ) {
    return "This RPC rejected getTokenLargestAccounts. Holder concentration then rests on CoinGecko top holders. Set SOLANA_RPC_URL to an endpoint that allows the method for the onchain cross-check.";
  }
  return message;
}

async function rpcCall(id: string, method: string, params: unknown[]): Promise<RpcOutcome> {
  const url = solanaRpcUrl();
  const path = `${rpcHost(url)} · ${method}`;
  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    console.info(`[fieldnote] solana ${method} failed ${Date.now() - started}ms`);
    return {
      body: null,
      source: {
        id,
        provider: "Solana RPC",
        method,
        path,
        status: null,
        fetchedAt: new Date().toISOString(),
        ok: false,
        error: timedOut ? "Timed out." : "Request failed.",
      },
    };
  }

  console.info(`[fieldnote] solana ${method} ${response.status} ${Date.now() - started}ms`);
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const errorMessage = asString(asRecord(asRecord(body)?.error)?.message);
  if (!response.ok || errorMessage) {
    return {
      body,
      source: {
        id,
        provider: "Solana RPC",
        method,
        path,
        status: response.status,
        fetchedAt: new Date().toISOString(),
        ok: false,
        error: explainRpcError(method, errorMessage ?? `HTTP ${response.status}.`),
      },
    };
  }
  return {
    body,
    source: {
      id,
      provider: "Solana RPC",
      method,
      path,
      status: response.status,
      fetchedAt: new Date().toISOString(),
      ok: true,
    },
  };
}

export function isSolanaAddress(value: string): boolean {
  try {
    const key = new PublicKey(value);
    return Boolean(key);
  } catch {
    return false;
  }
}

export async function readMintAccount(
  id: string,
  mint: string,
): Promise<{ account: MintAccount | null; source: Source }> {
  const outcome = await rpcCall(id, "getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  if (!outcome.source.ok) return { account: null, source: outcome.source };
  const value = asRecord(asRecord(outcome.body)?.result)?.value;
  if (!value) {
    return {
      account: null,
      source: {
        ...outcome.source,
        ok: false,
        error: "No account at this address on Solana mainnet.",
      },
    };
  }
  const account = parseMintAccount(value);
  if (!account) {
    const owner = asString(asRecord(value)?.owner);
    return {
      account: null,
      source: {
        ...outcome.source,
        ok: false,
        error: `The account exists but is not an SPL mint${owner ? ` (owner ${owner})` : ""}.`,
      },
    };
  }
  return { account, source: outcome.source };
}

export async function readLargestAccounts(
  id: string,
  ownersId: string,
  mint: string,
  supplyRaw: string | null,
): Promise<{ rows: LargestAccount[]; source: Source; ownersSource: Source | null }> {
  let outcome = await rpcCall(id, "getTokenLargestAccounts", [mint]);
  if (!outcome.source.ok && outcome.source.error?.includes("429")) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    outcome = await rpcCall(id, "getTokenLargestAccounts", [mint]);
  }
  if (!outcome.source.ok) return { rows: [], source: outcome.source, ownersSource: null };

  const preliminary = parseLargestAccounts(outcome.body, supplyRaw, {});
  const addresses = preliminary.map((row) => row.tokenAccount);
  if (addresses.length === 0) {
    return { rows: [], source: outcome.source, ownersSource: null };
  }
  const ownersCall = await rpcCall(ownersId, "getMultipleAccounts", [
    addresses,
    { encoding: "jsonParsed" },
  ]);
  const owners = ownersCall.source.ok ? parseOwnerMap(ownersCall.body, addresses) : {};
  return {
    rows: parseLargestAccounts(outcome.body, supplyRaw, owners),
    source: outcome.source,
    ownersSource: ownersCall.source,
  };
}

export type HoldingAccount = {
  address: string;
  program: "spl-token" | "token-2022";
  exists: boolean;
  amountRaw: string | null;
  decimals: number | null;
  uiAmount: string | null;
};

export async function readHolding(
  owner: string,
  mint: string,
): Promise<{ accounts: HoldingAccount[]; source: Source }> {
  const ownerKey = new PublicKey(owner);
  const mintKey = new PublicKey(mint);
  const derived = [
    {
      program: "spl-token" as const,
      address: getAssociatedTokenAddressSync(mintKey, ownerKey, false, TOKEN_PROGRAM_ID).toBase58(),
    },
    {
      program: "token-2022" as const,
      address: getAssociatedTokenAddressSync(
        mintKey,
        ownerKey,
        false,
        TOKEN_2022_PROGRAM_ID,
      ).toBase58(),
    },
  ];
  const outcome = await rpcCall("holding", "getMultipleAccounts", [
    derived.map((item) => item.address),
    { encoding: "jsonParsed" },
  ]);
  if (!outcome.source.ok) return { accounts: [], source: outcome.source };
  const value = asRecord(asRecord(outcome.body)?.result)?.value;
  const accounts: HoldingAccount[] = derived.map((item, index) => {
    const account = Array.isArray(value) ? asRecord(value[index]) : null;
    const info = asRecord(asRecord(asRecord(account?.data)?.parsed)?.info);
    const amount = asRecord(info?.tokenAmount);
    return {
      address: item.address,
      program: item.program,
      exists: account != null,
      amountRaw: asString(amount?.amount),
      decimals: typeof amount?.decimals === "number" ? amount.decimals : null,
      uiAmount: asString(amount?.uiAmountString),
    };
  });
  return { accounts, source: outcome.source };
}

export function verifyReadReceipt(owner: string, message: string, signature: Uint8Array): boolean {
  if (signature.length !== 64) return false;
  const key = new PublicKey(owner).toBytes();
  return nacl.sign.detached.verify(new TextEncoder().encode(message), signature, key);
}
