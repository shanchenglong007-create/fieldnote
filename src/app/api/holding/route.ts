import { connection } from "next/server";

import { isSolanaAddress, readHolding } from "@/lib/solana";

export async function POST(request: Request) {
  await connection();
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ message: "Send JSON with an owner and a mint." }, { status: 400 });
  }
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const owner = typeof body.owner === "string" ? body.owner : "";
  const mint = typeof body.mint === "string" ? body.mint : "";
  if (!isSolanaAddress(owner) || !isSolanaAddress(mint)) {
    return Response.json({ message: "Owner and mint must be Solana addresses." }, { status: 400 });
  }
  const holding = await readHolding(owner, mint);
  return Response.json(
    {
      accounts: holding.accounts,
      source: {
        provider: holding.source.provider,
        method: holding.source.method,
        path: holding.source.path,
        status: holding.source.status,
        fetchedAt: holding.source.fetchedAt,
        ok: holding.source.ok,
        error: holding.source.error ?? null,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
