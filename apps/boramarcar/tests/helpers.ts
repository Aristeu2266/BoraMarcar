import { sql } from "drizzle-orm";
import { createDb } from "@/db";
import { groupMembers, groups, users } from "@/db/schema";
import { createEvent as domainCreateEvent, type NewEventInput } from "@/domain/events";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://rolezeiros:rolezeiros@localhost:5432/rolezeiros_test";

export const db = createDb(TEST_DATABASE_URL);

/*
 * Grupo padrão de cada teste: todo usuário de makeUser entra nele, para os testes que não são
 * sobre grupos continuarem simples. Testes de grupo criam os seus com makeGroup.
 */
let defaultGroupId: string | null = null;

export async function resetDb() {
  defaultGroupId = null;
  await db.execute(
    sql`truncate table notifications, comments, proposal_votes, proposals, attendances, events, availabilities, group_members, groups, sessions, users restart identity cascade`,
  );
}

let counter = 0;

/** Cria um membro direto no banco (sem hash caro: os testes de domínio não fazem login) e põe no grupo padrão. */
export async function makeUser(name?: string, status: "approved" | "disabled" = "approved", options: { inDefaultGroup?: boolean } = {}) {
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
  if (options.inDefaultGroup ?? true) await joinDefaultGroup(user.id);
  return user;
}

/** Põe a pessoa no grupo padrão do teste (criado na primeira vez, com ela como dona). */
export async function joinDefaultGroup(userId: string) {
  if (!defaultGroupId) {
    const [group] = await db.insert(groups).values({ name: "Teste", ownerId: userId }).returning();
    defaultGroupId = group.id;
  }
  await db.insert(groupMembers).values({ groupId: defaultGroupId, userId }).onConflictDoNothing();
  return defaultGroupId;
}

export function defaultGroup() {
  if (!defaultGroupId) throw new Error("Crie um usuário antes (makeUser) para existir o grupo padrão.");
  return defaultGroupId;
}

/** Grupo direto no banco, com o dono e os membros (sem passar pelas regras de criação). */
export async function makeGroup(ownerId: string, memberIds: string[] = [], name = `Grupo ${++counter}`) {
  const [group] = await db.insert(groups).values({ name, ownerId }).returning();
  await db.insert(groupMembers).values([ownerId, ...memberIds].map((userId) => ({ groupId: group.id, userId })));
  return group;
}

/** createEvent do domínio, no grupo padrão quando o teste não diz o grupo. */
export function createEvent(
  database: Parameters<typeof domainCreateEvent>[0],
  userId: string,
  input: Omit<NewEventInput, "groupId"> & { groupId?: string },
  now?: Date,
) {
  return domainCreateEvent(database, userId, { ...input, groupId: input.groupId ?? defaultGroup() }, now);
}

/** Instante fixo em São Paulo: at("2026-12-10", "18:00") */
export function at(date: string, time: string) {
  return new Date(`${date}T${time}:00-03:00`);
}
