import { connection } from "next/server";

import { resolveQuery } from "@/lib/resolve";

export async function POST(request: Request) {
  await connection();
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ kind: "error", message: "Send JSON with a query." }, { status: 400 });
  }
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const query = typeof body.query === "string" ? body.query : "";
  const result = await resolveQuery(query);
  return Response.json(result, {
    status: result.kind === "error" ? 422 : 200,
    headers: { "cache-control": "no-store" },
  });
}
