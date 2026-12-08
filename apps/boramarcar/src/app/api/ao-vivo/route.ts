import type { LiveMessage } from "@/domain/live";
import { getCurrentSession } from "@/lib/auth/current";
import { subscribe } from "@/lib/live/bus";

export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 25_000;

/**
 * Server-Sent Events (docs/adr/020): avisa a aba quando algo que ela mostra mudou.
 * Só manda o tipo e o id; a aba busca os dados de novo pelos caminhos de sempre.
 * Avisos pessoais (pop-up) só chegam para quem é o destinatário.
 */
export async function GET(request: Request) {
  const current = await getCurrentSession();
  if (!current || current.user.role !== "member" || current.user.status !== "approved") {
    return new Response("unauthorized", { status: 401 });
  }
  const viewerId = current.user.id;
  const encoder = new TextEncoder();

  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup(); // a aba já fechou
        }
      };
      const forward = (message: LiveMessage) => {
        if (message.t === "notice") {
          if (message.users.includes(viewerId)) send(`data: ${JSON.stringify({ t: "notice" })}\n\n`);
          return;
        }
        send(`data: ${JSON.stringify(message)}\n\n`);
      };
      const unsubscribe = subscribe(forward);
      // Comentário a cada 25 s: mantém a conexão viva em proxies que fecham conexões paradas.
      const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      // Se a conexão cair, o navegador reconecta sozinho depois de 3 s.
      send("retry: 3000\n\n");
      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // já fechado
        }
      };
      request.signal.addEventListener("abort", () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      // no-transform: impede compressão (que segura os bytes num buffer) no Next e em proxies.
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
