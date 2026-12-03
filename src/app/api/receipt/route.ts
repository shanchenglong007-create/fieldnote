import { connection } from "next/server";

import { isSolanaAddress, verifyReadReceipt } from "@/lib/solana";

export async function POST(request: Request) {
  await connection();
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ valid: false, message: "Send a signed message." }, { status: 400 });
  }
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const owner = typeof body.owner === "string" ? body.owner : "";
  const message = typeof body.message === "string" ? body.message : "";
  const signatureBase64 = typeof body.signature === "string" ? body.signature : "";
  if (!isSolanaAddress(owner) || !message.startsWith("Fieldnote read receipt\n")) {
    return Response.json({ valid: false, message: "The receipt message was not recognized." }, { status: 400 });
  }
  if (!message.includes("This signature does not move tokens.")) {
    return Response.json({ valid: false, message: "The receipt message was not recognized." }, { status: 400 });
  }
  let signature: Uint8Array;
  try {
    signature = new Uint8Array(Buffer.from(signatureBase64, "base64"));
  } catch {
    return Response.json({ valid: false, message: "The signature could not be read." }, { status: 400 });
  }
  const valid = verifyReadReceipt(owner, message, signature);
  return Response.json(
    { valid, owner: valid ? owner : null },
    { headers: { "cache-control": "no-store" } },
  );
}
