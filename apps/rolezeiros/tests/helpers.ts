import { sql } from "drizzle-orm";
import { createDb } from "@/db";
import { users } from "@/db/schema";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://rolezeiros:rolezeiros@localhost:5432/rolezeiros_test";

export const db = createDb(TEST_DATABASE_URL);

export async function resetDb() {
  await db.execute(
    sql`truncate table notifications, comments, proposal_votes, proposals, attendances, events, availabilities, sessions, users restart identity cascade`,
  );
}

let counter = 0;

/** Cria um membro aprovado direto no banco (sem hash caro: os testes de domínio não fazem login). */
export async function makeUser(name?: string, status: "approved" | "pending" = "approved") {
  counter += 1;
  const displayName = name ?? `Pessoa ${counter}`;
  const [user] = await db
    .insert(users)
    .values({
      username: `user${counter}_${Math.random().toString(36).slice(2, 6)}`,
      displayName,
      passwordHash: "x",
      avatarColor: "#1d4ed8",
      status,
    })
    .returning();
  return user;
}

/** Instante fixo em São Paulo: at("2026-12-10", "18:00") */
export function at(date: string, time: string) {
  return new Date(`${date}T${time}:00-03:00`);
}
