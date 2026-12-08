import "server-only";
import { EventEmitter } from "node:events";
import postgres from "postgres";
import { LIVE_CHANNEL, type LiveMessage } from "@/domain/live";

/*
 * Um único LISTEN por processo do Node (docs/adr/020). Cada aba aberta assina este emissor
 * pela rota /api/ao-vivo, então 30 abas continuam usando uma conexão só com o banco.
 * O postgres.js refaz o LISTEN sozinho se a conexão cair.
 */
type Bus = { emitter: EventEmitter; ready: Promise<void> };
const globalForBus = globalThis as unknown as { liveBus?: Bus };

function start(): Bus {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0); // uma assinatura por aba aberta
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const ready = client
    .listen(LIVE_CHANNEL, (payload) => {
      try {
        emitter.emit("message", JSON.parse(payload) as LiveMessage);
      } catch {
        // payload inválido: ignora
      }
    })
    .then(() => undefined);
  return { emitter, ready };
}

export function subscribe(listener: (message: LiveMessage) => void): () => void {
  globalForBus.liveBus ??= start();
  const { emitter } = globalForBus.liveBus;
  emitter.on("message", listener);
  return () => emitter.off("message", listener);
}
