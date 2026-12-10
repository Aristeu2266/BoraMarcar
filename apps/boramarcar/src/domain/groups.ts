import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { groupMembers, groups, users, type Group } from "@/db/schema";
import { fail } from "./errors";
import { isUuid } from "./shared";
import { groupDescriptionSchema, groupNameSchema, parseOrFail } from "./validation";

/*
 * Grupos (docs/adr/026). Um grupo tem um dono (quem criou), membros e rolês, e só os membros
 * veem o que acontece nele. Só contas com Google são donas, até MAX_OWNED_GROUPS grupos.
 */

/** Quantos grupos ativos uma pessoa pode ter como dona. */
export const MAX_OWNED_GROUPS = 3;

export type GroupPolicy = Group["createEventPolicy"];

/** Trava a conta do dono: dois "Criar grupo" ao mesmo tempo não furam o limite. */
async function lockUser(tx: DbOrTx, userId: string) {
  const [user] = await tx
    .select({ id: users.id, googleSub: users.googleSub, role: users.role, status: users.status })
    .from(users)
    .where(eq(users.id, userId))
    .for("update")
    .limit(1);
  if (!user || user.role !== "member" || user.status !== "approved") fail("not_found", "Conta não encontrada.");
  return user;
}

async function countOwned(tx: DbOrTx, userId: string) {
  const [row] = await tx
    .select({ n: count() })
    .from(groups)
    .where(and(eq(groups.ownerId, userId), isNull(groups.deletedAt)));
  return row?.n ?? 0;
}

function isUniqueViolation(error: unknown) {
  const cause = (error as { cause?: { code?: string } })?.cause ?? error;
  return (cause as { code?: string })?.code === "23505";
}

const NAME_TAKEN = "Você já tem um grupo com esse nome.";

export async function createGroup(db: Db, userId: string, input: { name: string; description?: string }, now = new Date()) {
  const name = parseOrFail(groupNameSchema, input.name);
  const description = parseOrFail(groupDescriptionSchema, input.description ?? "");
  try {
    return await db.transaction(async (tx) => {
      const user = await lockUser(tx, userId);
      if (!user.googleSub) fail("google_required", "Para criar grupos, ligue sua conta Google no perfil.");
      if ((await countOwned(tx, userId)) >= MAX_OWNED_GROUPS) {
        fail("group_limit", `Você já é dono de ${MAX_OWNED_GROUPS} grupos, o máximo por enquanto.`);
      }
      const [group] = await tx.insert(groups).values({ name, description, ownerId: userId, createdAt: now }).returning();
      await tx.insert(groupMembers).values({ groupId: group.id, userId, joinedAt: now });
      return group;
    });
  } catch (error) {
    if (isUniqueViolation(error)) fail("group_name_taken", NAME_TAKEN);
    throw error;
  }
}

/** Grupo ativo, travado para escrita. */
async function lockGroup(tx: DbOrTx, groupId: string) {
  if (!isUuid(groupId)) fail("group_not_found", "Grupo não encontrado.");
  const [group] = await tx
    .select()
    .from(groups)
    .where(and(eq(groups.id, groupId), isNull(groups.deletedAt)))
    .for("update")
    .limit(1);
  if (!group) fail("group_not_found", "Grupo não encontrado.");
  return group;
}

/** Nome e descrição: só o dono. */
export async function updateGroup(db: Db, userId: string, groupId: string, input: { name?: string; description?: string }) {
  try {
    await db.transaction(async (tx) => {
      const group = await lockGroup(tx, groupId);
      await assertMember(tx, groupId, userId);
      if (group.ownerId !== userId) fail("not_owner", "Só o dono do grupo muda o nome e a descrição.");
      await tx
        .update(groups)
        .set({
          name: input.name === undefined ? group.name : parseOrFail(groupNameSchema, input.name),
          description: input.description === undefined ? group.description : parseOrFail(groupDescriptionSchema, input.description),
        })
        .where(eq(groups.id, groupId));
    });
  } catch (error) {
    if (isUniqueViolation(error)) fail("group_name_taken", NAME_TAKEN);
    throw error;
  }
}

export async function isMember(db: DbOrTx, groupId: string, userId: string) {
  if (!isUuid(groupId)) return false;
  const [row] = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId), isNull(groups.deletedAt)))
    .limit(1);
  return !!row;
}

/** Quem não é membro não fica sabendo nem que o grupo existe: "não encontrado". */
export async function assertMember(db: DbOrTx, groupId: string, userId: string) {
  if (!(await isMember(db, groupId, userId))) fail("group_not_found", "Grupo não encontrado.");
}

/** Regra de "Quem pode criar um rolê" (os membros escolhidos chegam com as configurações do grupo). */
export function canCreateEvent(group: Pick<Group, "ownerId" | "createEventPolicy">, userId: string) {
  if (group.ownerId === userId) return true;
  return group.createEventPolicy === "anyone";
}

/** Confere se a pessoa pode criar rolê no grupo; devolve o grupo. */
export async function assertCanCreateEvent(tx: DbOrTx, groupId: string, userId: string) {
  if (!groupId) fail("group_required", "Escolha o grupo do rolê.");
  await assertMember(tx, groupId, userId);
  const [group] = await tx.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!canCreateEvent(group, userId)) fail("cannot_create_event", "Nesse grupo, só algumas pessoas criam rolês.");
  return group;
}

export interface GroupSummary {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  memberCount: number;
  viewerIsOwner: boolean;
  viewerCanCreateEvent: boolean;
  /** Ligado no meu calendário (docs/adr/028). */
  visibleInCalendar: boolean;
}

/** Meus grupos, na ordem em que entrei. */
export async function myGroups(db: DbOrTx, userId: string): Promise<GroupSummary[]> {
  const memberCount = sql<number>`(select count(*)::int from ${groupMembers} gm where gm.group_id = ${groups.id})`;
  const rows = await db
    .select({
      id: groups.id,
      name: groups.name,
      description: groups.description,
      ownerId: groups.ownerId,
      createEventPolicy: groups.createEventPolicy,
      visibleInCalendar: groupMembers.visibleInCalendar,
      memberCount,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, userId), isNull(groups.deletedAt)))
    .orderBy(asc(groupMembers.joinedAt), asc(groups.name));
  return rows.map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    ownerId: g.ownerId,
    memberCount: g.memberCount,
    viewerIsOwner: g.ownerId === userId,
    viewerCanCreateEvent: canCreateEvent(g, userId),
    visibleInCalendar: g.visibleInCalendar,
  }));
}

/** Ids dos meus grupos ativos (filtro de rolês e do calendário). */
export function myGroupIds(db: DbOrTx, userId: string) {
  return db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, userId), isNull(groups.deletedAt)));
}

export interface GroupMember {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  joinedAt: Date;
  isOwner: boolean;
}

export interface GroupDetail extends GroupSummary {
  createEventPolicy: GroupPolicy;
  createInvitePolicy: GroupPolicy;
  members: GroupMember[];
}

/** Tela do grupo. Null se o grupo não existe ou a pessoa não é membro. */
/** Liga ou desliga um dos meus grupos no calendário. A escolha fica no banco e vale em qualquer aparelho. */
export async function setCalendarVisibility(db: DbOrTx, userId: string, groupId: string, visible: boolean) {
  await assertMember(db, groupId, userId);
  await db
    .update(groupMembers)
    .set({ visibleInCalendar: visible })
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
}

export async function groupDetail(db: DbOrTx, groupId: string, viewerId: string): Promise<GroupDetail | null> {
  if (!(await isMember(db, groupId, viewerId))) return null;
  const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  const [me] = await db
    .select({ visibleInCalendar: groupMembers.visibleInCalendar })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, viewerId)))
    .limit(1);
  const memberRows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      joinedAt: groupMembers.joinedAt,
    })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, groupId))
    .orderBy(asc(groupMembers.joinedAt), asc(users.displayName));
  // Dono primeiro, depois por ordem de entrada.
  const members = memberRows
    .map((m) => ({ ...m, isOwner: m.id === group.ownerId }))
    .sort((a, b) => Number(b.isOwner) - Number(a.isOwner));
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    ownerId: group.ownerId,
    memberCount: members.length,
    viewerIsOwner: group.ownerId === viewerId,
    viewerCanCreateEvent: canCreateEvent(group, viewerId),
    visibleInCalendar: me?.visibleInCalendar ?? true,
    createEventPolicy: group.createEventPolicy,
    createInvitePolicy: group.createInvitePolicy,
    members,
  };
}

/** Pode criar grupo agora? Para a interface explicar antes de a pessoa tentar. */
export async function groupCreationStatus(db: DbOrTx, userId: string) {
  const [user] = await db.select({ googleSub: users.googleSub }).from(users).where(eq(users.id, userId)).limit(1);
  const owned = await countOwned(db, userId);
  return { hasGoogle: !!user?.googleSub, owned, max: MAX_OWNED_GROUPS, canCreate: !!user?.googleSub && owned < MAX_OWNED_GROUPS };
}
