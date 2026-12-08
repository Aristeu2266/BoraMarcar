import { sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";

/*
 * Avisos de "algo mudou" para as telas abertas (docs/adr/020). As escritas chamam `publish`
 * dentro da própria transação: o Postgres só entrega o NOTIFY no commit, então uma regra que
 * falha (e faz rollback) nunca avisa ninguém. A mensagem não leva dados, só o que mudou;
 * cada tela busca o estado novo pelo caminho normal, com as mesmas checagens de sempre.
 */
export const LIVE_CHANNEL = "boramarcar";

export type LiveMessage =
  | { t: "event"; id: string } // rolê criado, alterado, presença, votos, propostas
  | { t: "chat"; id: string } // mensagem nova no chat do rolê
  | { t: "calendar" } // disponibilidade marcada ou desmarcada
  | { t: "notice"; users: string[] }; // avisos novos para essas pessoas

export async function publish(db: DbOrTx, message: LiveMessage) {
  await db.execute(sql`select pg_notify(${LIVE_CHANNEL}, ${JSON.stringify(message)})`);
}
