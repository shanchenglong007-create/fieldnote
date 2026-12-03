import { connection } from "next/server";

import { runDiligence } from "@/lib/agent";
import type { AgentEvent } from "@/lib/types";

export async function POST(request: Request) {
  await connection();
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ message: "Send JSON with a mint address." }, { status: 400 });
  }
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const mint = typeof body.mint === "string" ? body.mint : "";
  const query = typeof body.query === "string" ? body.query : mint;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: AgentEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await runDiligence({ query, mint }, send);
      } catch (error) {
        console.info(
          `[fieldnote] diligence stopped ${error instanceof Error ? error.name : "error"}`,
        );
        send({
          type: "error",
          message: "The run stopped before the memo was written.",
        });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
