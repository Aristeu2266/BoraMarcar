import { eq } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { sessions, users, type User } from "@/db/schema";

/*
 * Sessões no banco, no estilo do guia do Lucia (docs/adr/003):
 * o cookie leva um token aleatório; o banco guarda só o SHA-256 dele.
 * Sessão dura 30 dias e é renovada quando passa da metade.
 */

export const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Buffer.from(bytes).toString("base64url");
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Buffer.from(digest).toString("hex");
}

export async function createSession(db: DbOrTx, token: string, userId: string, now = new Date()) {
  const session = {
    id: await hashToken(token),
    userId,
    expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY_MS),
  };
  await db.insert(sessions).values(session);
  return session;
}

export type SessionUser = Pick<User, "id" | "username" | "displayName" | "avatarColor" | "status" | "role">;

export interface ValidatedSession {
  session: { id: string; expiresAt: Date; renewed: boolean };
  user: SessionUser;
}

export async function validateSessionToken(db: DbOrTx, token: string, now = new Date()): Promise<ValidatedSession | null> {
  const id = await hashToken(token);
  const [row] = await db
    .select({
      expiresAt: sessions.expiresAt,
      user: {
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        status: users.status,
        role: users.role,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, id))
    .limit(1);

  if (!row) return null;
  if (now.getTime() >= row.expiresAt.getTime()) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  // Conta rejeitada, desativada ou apagada perde a sessão na hora.
  if (row.user.status === "rejected" || row.user.status === "disabled" || row.user.status === "deleted") {
    await db.delete(sessions).where(eq(sessions.userId, row.user.id));
    return null;
  }

  let expiresAt = row.expiresAt;
  let renewed = false;
  if (expiresAt.getTime() - now.getTime() < (SESSION_DAYS / 2) * DAY_MS) {
    expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS);
    renewed = true;
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id));
  }
  return { session: { id, expiresAt, renewed }, user: row.user };
}

export async function invalidateSession(db: DbOrTx, sessionId: string) {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}

export async function invalidateUserSessions(db: DbOrTx, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
