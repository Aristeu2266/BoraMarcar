import { and, asc, eq, gte, isNull, ne } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { attendances, availabilities, events, notifications, sessions, users } from "@/db/schema";
import { randomAvatarColor, isAvatarColor } from "@/lib/avatar";
import { generateTemporaryPassword, hashPassword, verifyPassword } from "@/lib/auth/password";
import { invalidateUserSessions } from "@/lib/auth/session";
import { hasStarted, localNow } from "@/lib/time";
import { leaveEvent } from "./events";
import { fail } from "./errors";
import { isUuid } from "./shared";
import { displayNameSchema, parseOrFail, passwordSchema, usernameSchema } from "./validation";

export const ADMIN_USERNAME = "admin";

export async function signUp(db: DbOrTx, input: { username: string; displayName: string; password: string }) {
  const username = parseOrFail(usernameSchema, input.username);
  const displayName = parseOrFail(displayNameSchema, input.displayName);
  const password = parseOrFail(passwordSchema, input.password);
  if (username === ADMIN_USERNAME) fail("username_taken", "Esse usuário já existe.");

  const passwordHash = await hashPassword(password);
  const [user] = await db
    .insert(users)
    .values({ username, displayName, passwordHash, avatarColor: randomAvatarColor() })
    .onConflictDoNothing({ target: users.username })
    .returning({ id: users.id });
  if (!user) fail("username_taken", "Esse usuário já existe.");
  return user;
}

/** Confere usuário e senha. Contas rejeitadas ou desativadas não entram. */
export async function authenticate(db: DbOrTx, usernameInput: string, password: string) {
  const username = usernameInput.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  // Mesmo sem usuário, gasta o tempo de um hash para não revelar quem existe.
  const ok = user ? await verifyPassword(user.passwordHash, password) : await hashPassword(password).then(() => false);
  if (!user || !ok || user.status === "deleted") fail("invalid_credentials", "Usuário ou senha incorretos.");
  if (user.status === "rejected") fail("account_rejected", "Seu cadastro não foi aprovado.");
  if (user.status === "disabled") fail("account_disabled", "Sua conta está desativada. Fale com o admin.");
  return user;
}

export async function ensureAdmin(db: DbOrTx, password: string) {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  if (existing) return { created: false };
  await db.insert(users).values({
    username: ADMIN_USERNAME,
    displayName: "Admin",
    passwordHash: await hashPassword(parseOrFail(passwordSchema, password)),
    avatarColor: "#475569",
    status: "approved",
    role: "admin",
  });
  return { created: true };
}

export async function listMembers(db: DbOrTx) {
  return db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      status: users.status,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(eq(users.role, "member"), ne(users.status, "deleted")))
    .orderBy(asc(users.createdAt));
}

type AdminAction = "approve" | "reject" | "disable" | "enable";
const NEXT_STATUS = { approve: "approved", reject: "rejected", disable: "disabled", enable: "approved" } as const;
const ALLOWED_FROM: Record<AdminAction, string[]> = {
  approve: ["pending", "rejected"],
  reject: ["pending"],
  disable: ["approved"],
  enable: ["disabled"],
};

export type { AdminAction };

export async function changeMemberStatus(db: Db, userId: string, action: AdminAction, now = new Date()) {
  if (!isUuid(userId)) fail("not_found", "Conta não encontrada.");
  const [user] = await db
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.role, "member")))
    .limit(1);
  if (!user) fail("not_found", "Conta não encontrada.");
  if (!ALLOWED_FROM[action].includes(user.status)) fail("invalid_transition", "Essa ação não vale para o status atual da conta.");
  await db.update(users).set({ status: NEXT_STATUS[action] }).where(eq(users.id, userId));
  if (action === "reject" || action === "disable") await invalidateUserSessions(db, userId);
  if (action === "disable") await leaveFutureEvents(db, userId, now);
}

/**
 * Conta desativada sai dos rolês que ainda não começaram, como se tivesse desmarcado presença:
 * a coroa passa adiante, os votos somem e a maioria é recontada. Rolê em que ela estava sozinha é apagado.
 */
async function leaveFutureEvents(db: Db, userId: string, now: Date) {
  const rows = await db
    .select({ id: events.id, date: events.date, arrivalTime: events.arrivalTime })
    .from(attendances)
    .innerJoin(events, eq(events.id, attendances.eventId))
    .where(and(eq(attendances.userId, userId), isNull(events.deletedAt), gte(events.date, localNow(now).date)));
  for (const e of rows) {
    if (hasStarted(e.date, e.arrivalTime, now)) continue;
    await leaveEvent(db, userId, e.id, { confirmDelete: true }, now);
  }
}

export const EX_MEMBER_NAME = "Ex-membro";
const EX_MEMBER_COLOR = "#475569";

/**
 * Apaga a conta de um membro desativado ou rejeitado (docs/adr/023). A linha em `users` fica, anônima,
 * para mensagens, votos, propostas e rolês antigos continuarem de pé, aparecendo como "Ex-membro".
 * Sai tudo que identifica ou serve só à pessoa: nome, usuário (fica livre para outro cadastro),
 * senha, sessões, disponibilidades e avisos. Não tem volta.
 */
export async function deleteMember(db: Db, userId: string) {
  if (!isUuid(userId)) fail("not_found", "Conta não encontrada.");
  // Senha aleatória descartada: ninguém sabe, então ninguém entra (e o status já barra).
  const passwordHash = await hashPassword(generateTemporaryPassword() + generateTemporaryPassword());
  await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ status: users.status })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.role, "member")))
      .for("update")
      .limit(1);
    if (!user) fail("not_found", "Conta não encontrada.");
    if (user.status !== "disabled" && user.status !== "rejected") {
      fail("invalid_transition", "Só dá para apagar contas desativadas ou rejeitadas.");
    }
    await tx
      .update(users)
      .set({
        status: "deleted",
        // O id é único e não passa na validação de cadastro (tem hífen e é longo), então não colide.
        username: `ex-membro-${userId}`,
        displayName: EX_MEMBER_NAME,
        avatarColor: EX_MEMBER_COLOR,
        passwordHash,
      })
      .where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(availabilities).where(eq(availabilities.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
  });
}

/** Gera senha temporária, derruba as sessões da pessoa e devolve a senha para o admin repassar. */
export async function resetMemberPassword(db: DbOrTx, userId: string) {
  if (!isUuid(userId)) fail("not_found", "Conta não encontrada.");
  const temporary = generateTemporaryPassword();
  const updated = await db
    .update(users)
    .set({ passwordHash: await hashPassword(temporary) })
    .where(and(eq(users.id, userId), eq(users.role, "member")))
    .returning({ id: users.id });
  if (updated.length === 0) fail("not_found", "Conta não encontrada.");
  await invalidateUserSessions(db, userId);
  return temporary;
}

export async function changePassword(
  db: DbOrTx,
  userId: string,
  input: { current: string; next: string },
  keepSessionId?: string,
) {
  const [user] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user || !(await verifyPassword(user.passwordHash, input.current))) fail("invalid_credentials", "Senha atual incorreta.");
  const next = parseOrFail(passwordSchema, input.next);
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, userId));
  // Encerra as outras sessões (ex.: a senha do admin vazou para quem não devia).
  if (keepSessionId) {
    await db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId)));
  } else {
    await invalidateUserSessions(db, userId);
  }
}

export async function updateProfile(db: DbOrTx, userId: string, input: { displayName: string; avatarColor: string }) {
  const displayName = parseOrFail(displayNameSchema, input.displayName);
  if (!isAvatarColor(input.avatarColor)) fail("invalid_color", "Escolha uma das cores da lista.");
  await db.update(users).set({ displayName, avatarColor: input.avatarColor }).where(eq(users.id, userId));
}
