import { and, asc, eq, gte, isNull, ne, notInArray } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { attendances, availabilities, events, groupMembers, groups, notifications, sessions, users } from "@/db/schema";
import { randomAvatarColor, isAvatarColor } from "@/lib/avatar";
import type { GoogleIdentity } from "@/lib/auth/google";
import { generateTemporaryPassword, hashPassword, verifyPassword } from "@/lib/auth/password";
import { invalidateUserSessions } from "@/lib/auth/session";
import { hasStarted, localNow } from "@/lib/time";
import { leaveEvent } from "./events";
import { handOverOwnedGroups } from "./memberships";
import { fail } from "./errors";
import { isUuid } from "./shared";
import { displayNameSchema, parseOrFail, passwordSchema, usernameSchema } from "./validation";

export const ADMIN_USERNAME = "admin";

/** Cadastro com usuário e senha. A conta já nasce ativa, sem aprovação (docs/adr/024). */
export async function signUp(db: DbOrTx, input: { username: string; displayName: string; password: string }) {
  const username = parseOrFail(usernameSchema, input.username);
  const displayName = parseOrFail(displayNameSchema, input.displayName);
  const password = parseOrFail(passwordSchema, input.password);
  if (username === ADMIN_USERNAME) fail("username_taken", "Esse usuário já existe.");

  const passwordHash = await hashPassword(password);
  const [user] = await db
    .insert(users)
    .values({ username, displayName, passwordHash, avatarColor: randomAvatarColor(), status: "approved" })
    .onConflictDoNothing({ target: users.username })
    .returning({ id: users.id });
  if (!user) fail("username_taken", "Esse usuário já existe.");
  return user;
}

function assertCanLogIn(user: { status: string }) {
  if (user.status === "deleted") fail("invalid_credentials", "Usuário ou senha incorretos.");
  if (user.status === "disabled") fail("account_disabled", "Sua conta está desativada. Fale com o admin.");
}

/** Confere usuário e senha. Contas desativadas não entram; conta só com Google também não. */
export async function authenticate(db: DbOrTx, usernameInput: string, password: string) {
  const username = usernameInput.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  // Mesmo sem usuário (ou sem senha), gasta o tempo de um hash para não revelar quem existe.
  const ok = user?.passwordHash ? await verifyPassword(user.passwordHash, password) : await hashPassword(password).then(() => false);
  if (!user || !ok) fail("invalid_credentials", "Usuário ou senha incorretos.");
  assertCanLogIn(user);
  return user;
}

export type GoogleLoginResult =
  | { status: "logged_in"; user: typeof users.$inferSelect }
  | { status: "first_access"; suggestion: { username: string; displayName: string } };

/**
 * Login com Google (identidade já verificada em lib/auth/google). Se a conta Google já está
 * ligada a alguém, é login. Se não, é o primeiro acesso: a pessoa ainda escolhe o nome de usuário.
 */
export async function googleLogin(db: DbOrTx, identity: GoogleIdentity): Promise<GoogleLoginResult> {
  const [user] = await db.select().from(users).where(eq(users.googleSub, identity.sub)).limit(1);
  if (user) {
    assertCanLogIn(user);
    return { status: "logged_in", user };
  }
  return {
    status: "first_access",
    suggestion: { username: await suggestUsername(db, identity.email), displayName: identity.name.trim().slice(0, 40) },
  };
}

/** Cria a conta no primeiro acesso com Google, sem senha. Se a conta já existir (corrida), só entra. */
export async function signUpWithGoogle(
  db: DbOrTx,
  identity: GoogleIdentity,
  input: { username: string; displayName: string },
) {
  const username = parseOrFail(usernameSchema, input.username);
  const displayName = parseOrFail(displayNameSchema, input.displayName);
  if (username === ADMIN_USERNAME) fail("username_taken", "Esse usuário já existe.");

  const [created] = await db
    .insert(users)
    .values({
      username,
      displayName,
      googleSub: identity.sub,
      googleEmail: identity.email,
      avatarColor: randomAvatarColor(),
      status: "approved",
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const existing = await googleLogin(db, identity);
  if (existing.status === "logged_in") return existing.user;
  fail("username_taken", "Esse usuário já existe.");
}

/** Liga uma conta Google a uma conta que entra com senha. Depois disso ela entra pelos dois caminhos. */
export async function linkGoogle(db: DbOrTx, userId: string, identity: GoogleIdentity) {
  const [user] = await db
    .select({ googleSub: users.googleSub, role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user || user.role !== "member") fail("not_found", "Conta não encontrada.");
  if (user.googleSub === identity.sub) return;
  if (user.googleSub) fail("google_already_linked", "Sua conta já está ligada a outra conta Google.");

  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.googleSub, identity.sub)).limit(1);
  if (owner) fail("google_in_use", "Essa conta Google já está ligada a outra conta do BoraMarcar.");
  try {
    await db.update(users).set({ googleSub: identity.sub, googleEmail: identity.email }).where(eq(users.id, userId));
  } catch (error) {
    // Outra conta ligou o mesmo Google entre a consulta e a gravação: o índice único barra.
    if (isUniqueViolation(error)) fail("google_in_use", "Essa conta Google já está ligada a outra conta do BoraMarcar.");
    throw error;
  }
}

function isUniqueViolation(error: unknown) {
  const cause = (error as { cause?: { code?: string } })?.cause ?? error;
  return (cause as { code?: string })?.code === "23505";
}

/** Sugere um nome de usuário livre a partir do email ("ana.souza@gmail.com" → "ana.souza"). */
export async function suggestUsername(db: DbOrTx, email: string) {
  let base = email.split("@")[0].toLowerCase().normalize("NFD").replace(/[^a-z0-9_.]/g, "").slice(0, 20);
  if (base.length < 3) base = (base + "user").slice(0, 20);
  if (base === ADMIN_USERNAME) base = "admin_";
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}${i + 1}`;
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.username, candidate)).limit(1);
    if (!taken) return candidate;
  }
  return "";
}

/** Dados da própria conta (tela de perfil e GET /api/v1/eu). */
export async function getAccount(db: DbOrTx, userId: string) {
  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      googleEmail: users.googleEmail,
      googleSub: users.googleSub,
      passwordHash: users.passwordHash,
      allowNonFriendInvites: users.allowNonFriendInvites,
      allowGroupTransfers: users.allowGroupTransfers,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) fail("not_found", "Conta não encontrada.");
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    hasGoogle: user.googleSub !== null,
    googleEmail: user.googleEmail,
    hasPassword: user.passwordHash !== null,
    allowNonFriendInvites: user.allowNonFriendInvites,
    allowGroupTransfers: user.allowGroupTransfers,
  };
}

/** Opções de privacidade do perfil (docs/adr/030 e 031). Campos ausentes ficam como estão. */
export async function updatePrivacy(db: DbOrTx, userId: string, input: { allowNonFriendInvites?: boolean; allowGroupTransfers?: boolean }) {
  const set: { allowNonFriendInvites?: boolean; allowGroupTransfers?: boolean } = {};
  if (input.allowNonFriendInvites !== undefined) set.allowNonFriendInvites = input.allowNonFriendInvites;
  if (input.allowGroupTransfers !== undefined) set.allowGroupTransfers = input.allowGroupTransfers;
  if (Object.keys(set).length === 0) return;
  await db.update(users).set(set).where(eq(users.id, userId));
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

// Aprovar e rejeitar saíram com o cadastro livre (docs/adr/024): o admin só desativa e reativa.
type AdminAction = "disable" | "enable";
const NEXT_STATUS = { disable: "disabled", enable: "approved" } as const;
const ALLOWED_FROM: Record<AdminAction, string[]> = {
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
  if (action === "disable") {
    await invalidateUserSessions(db, userId);
    await leaveFutureEvents(db, userId, now);
  }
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
 * Apaga a conta de um membro desativado (docs/adr/023). A linha em `users` fica, anônima,
 * para mensagens, votos, propostas e rolês antigos continuarem de pé, aparecendo como "Ex-membro".
 * Sai tudo que identifica ou serve só à pessoa: nome, usuário (fica livre para outro cadastro), Google,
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
    if (user.status !== "disabled") {
      fail("invalid_transition", "Só dá para apagar contas desativadas.");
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
        googleSub: null,
        googleEmail: null,
      })
      .where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(availabilities).where(eq(availabilities.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    // Sai dos grupos em que não é dono. Os grupos de que é dono passam adiante logo abaixo (docs/adr/031).
    await tx
      .delete(groupMembers)
      .where(
        and(
          eq(groupMembers.userId, userId),
          notInArray(groupMembers.groupId, tx.select({ id: groups.id }).from(groups).where(eq(groups.ownerId, userId))),
        ),
      );
  });
  await handOverOwnedGroups(db, userId);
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
  if (user && !user.passwordHash) fail("no_password", "Sua conta entra pelo Google e não tem senha.");
  if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, input.current))) {
    fail("invalid_credentials", "Senha atual incorreta.");
  }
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
