import { connection } from "next/server";

import { solanaRpcUrl } from "@/lib/solana";

export async function GET() {
  await connection();
  let rpcHost = "solana-rpc";
  try {
    rpcHost = new URL(solanaRpcUrl()).host;
  } catch {
    rpcHost = "invalid-rpc-url";
  }
  return Response.json(
    {
      coingeckoKey: Boolean(process.env.COINGECKO_API_KEY),
      coingeckoMode: process.env.COINGECKO_API_KEY ? "pro" : "geckoterminal",
      trendScoring: true,
      solanaRpcHost: rpcHost,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
