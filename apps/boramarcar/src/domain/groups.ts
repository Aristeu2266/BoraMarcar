import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { groupMembers, groupPermissionGrants, groups, users, type Group } from "@/db/schema";
import { fail } from "./errors";
import { relationsWith, type Relation } from "./friends";
import { isUuid } from "./shared";
import { groupDescriptionSchema, groupNameSchema, parseOrFail } from "./validation";

/*
 * Grupos (docs/adr/026). Um grupo tem um dono (quem criou), membros e rolês, e só os membros
 * veem o que acontece nele. Só contas com Google são donas, até MAX_OWNED_GROUPS grupos.
 */

/** Quantos grupos ativos uma pessoa pode ter como dona. */
export const MAX_OWNED_GROUPS = 3;

/** Caminho público da foto do grupo (docs/adr/032), sem o /boramarcar: o Next põe o basePath nos links. */
export const groupPhotoPath = (photoId: string | null) => (photoId ? `/arquivos/${photoId}.webp` : null);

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
export async function lockGroup(tx: DbOrTx, groupId: string) {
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

const POLICIES: GroupPolicy[] = ["anyone", "selected", "owner"];

export interface PermissionsInput {
  createEventPolicy?: string;
  createInvitePolicy?: string;
  /** Membros escolhidos para criar rolê (substitui a lista). */
  eventGrantees?: string[];
  /** Membros escolhidos para criar convite (substitui a lista). */
  inviteGrantees?: string[];
}

/**
 * Permissões do grupo (só o dono): "Quem pode criar um rolê" e "Quem pode criar um convite", cada uma
 * qualquer um, apenas selecionados ou apenas eu. As listas de escolhidos ficam guardadas mesmo fora do
 * modo "selected", para não se perderem ao trocar de modo e voltar.
 */
export async function updateGroupPermissions(db: Db, userId: string, groupId: string, input: PermissionsInput) {
  const policy = (value: string | undefined, current: GroupPolicy) => {
    if (value === undefined) return current;
    if (!POLICIES.includes(value as GroupPolicy)) fail("invalid", "Permissão inválida.");
    return value as GroupPolicy;
  };
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    await assertMember(tx, groupId, userId);
    if (group.ownerId !== userId) fail("not_owner", "Só o dono do grupo muda as permissões.");
    await tx
      .update(groups)
      .set({
        createEventPolicy: policy(input.createEventPolicy, group.createEventPolicy),
        createInvitePolicy: policy(input.createInvitePolicy, group.createInvitePolicy),
      })
      .where(eq(groups.id, groupId));

    const members = new Set(
      (await tx.select({ id: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, groupId))).map((m) => m.id),
    );
    const lists: [GroupPermission, string[] | undefined][] = [
      ["create_event", input.eventGrantees],
      ["create_invite", input.inviteGrantees],
    ];
    for (const [permission, list] of lists) {
      if (list === undefined) continue;
      // O dono já pode tudo; quem não é membro não entra na lista.
      const ids = [...new Set(list)].filter((id) => id !== group.ownerId);
      if (!ids.every((id) => members.has(id))) fail("not_member", "Só membros do grupo podem ser escolhidos.");
      await tx
        .delete(groupPermissionGrants)
        .where(and(eq(groupPermissionGrants.groupId, groupId), eq(groupPermissionGrants.permission, permission)));
      if (ids.length > 0) await tx.insert(groupPermissionGrants).values(ids.map((id) => ({ groupId, userId: id, permission })));
    }
  });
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

export type GroupPermission = "create_event" | "create_invite";

/**
 * Regra de "Quem pode criar um rolê/convite" (docs/adr/029): o dono sempre pode; "anyone" libera todos;
 * "selected" só quem o dono escolheu (granted); "owner" só o dono.
 */
export function allowedByPolicy(policy: GroupPolicy, isOwner: boolean, granted: boolean) {
  if (isOwner) return true;
  if (policy === "anyone") return true;
  return policy === "selected" && granted;
}

/** Se a pessoa foi escolhida para a permissão no grupo (só importa no modo "selected"). */
function grantedSql(permission: GroupPermission, userId: string) {
  return sql<boolean>`exists (select 1 from ${groupPermissionGrants} pg
    where pg.group_id = ${groups.id} and pg.user_id = ${userId} and pg.permission = ${permission})`;
}

async function isGranted(db: DbOrTx, groupId: string, userId: string, permission: GroupPermission) {
  const [row] = await db
    .select({ userId: groupPermissionGrants.userId })
    .from(groupPermissionGrants)
    .where(
      and(
        eq(groupPermissionGrants.groupId, groupId),
        eq(groupPermissionGrants.userId, userId),
        eq(groupPermissionGrants.permission, permission),
      ),
    )
    .limit(1);
  return !!row;
}

/** Pode criar rolê/convite nesse grupo? (Quem chama já conferiu que é membro.) */
export async function hasGroupPermission(db: DbOrTx, group: Group, userId: string, permission: GroupPermission) {
  const policy = permission === "create_event" ? group.createEventPolicy : group.createInvitePolicy;
  const isOwner = group.ownerId === userId;
  return allowedByPolicy(policy, isOwner, !isOwner && policy === "selected" && (await isGranted(db, group.id, userId, permission)));
}

/** Confere se a pessoa pode criar rolê no grupo; devolve o grupo. */
export async function assertCanCreateEvent(tx: DbOrTx, groupId: string, userId: string) {
  if (!groupId) fail("group_required", "Escolha o grupo do rolê.");
  await assertMember(tx, groupId, userId);
  const [group] = await tx.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!(await hasGroupPermission(tx, group, userId, "create_event"))) fail("cannot_create_event", "Nesse grupo, só algumas pessoas criam rolês.");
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
  viewerCanInvite: boolean;
  /** Ligado no meu calendário (docs/adr/028). */
  visibleInCalendar: boolean;
  /** Caminho da foto, ou null para as iniciais (docs/adr/032). */
  photo: string | null;
}

/** Meus grupos, na ordem em que entrei. */
export async function myGroups(db: DbOrTx, userId: string): Promise<GroupSummary[]> {
  const memberCount = sql<number>`(select count(*)::int from ${groupMembers} gm where gm.group_id = ${groups.id})`;
  const rows = await db
    .select({
      id: groups.id,
      name: groups.name,
      description: groups.description,
      photoId: groups.photoId,
      ownerId: groups.ownerId,
      createEventPolicy: groups.createEventPolicy,
      createInvitePolicy: groups.createInvitePolicy,
      visibleInCalendar: groupMembers.visibleInCalendar,
      memberCount,
      eventGranted: grantedSql("create_event", userId),
      inviteGranted: grantedSql("create_invite", userId),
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
    viewerCanCreateEvent: allowedByPolicy(g.createEventPolicy, g.ownerId === userId, g.eventGranted),
    viewerCanInvite: allowedByPolicy(g.createInvitePolicy, g.ownerId === userId, g.inviteGranted),
    visibleInCalendar: g.visibleInCalendar,
    photo: groupPhotoPath(g.photoId),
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
  /** Permissões dadas pelo dono a essa pessoa (valem no modo "apenas selecionados"). */
  grants: GroupPermission[];
  /** Amizade de quem está vendo com essa pessoa ("self" para a própria pessoa). */
  relation: Relation;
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

const byName = new Intl.Collator("pt-BR", { sensitivity: "base" });

/** Ordem da lista de membros: o dono, depois eu, depois meus amigos e por fim os demais, em ordem alfabética. */
export function orderMembers<T extends { isOwner: boolean; relation: Relation; displayName: string }>(members: T[]): T[] {
  const tier = (m: T) => (m.isOwner ? 0 : m.relation === "self" ? 1 : m.relation === "friend" ? 2 : 3);
  return [...members].sort((a, b) => tier(a) - tier(b) || byName.compare(a.displayName, b.displayName));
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
  const grantRows = await db
    .select({ userId: groupPermissionGrants.userId, permission: groupPermissionGrants.permission })
    .from(groupPermissionGrants)
    .where(eq(groupPermissionGrants.groupId, groupId));
  const grantsOf = (userId: string) => grantRows.filter((g) => g.userId === userId).map((g) => g.permission);
  const relations = await relationsWith(db, viewerId, memberRows.map((m) => m.id).filter((id) => id !== viewerId));
  const members = orderMembers(
    memberRows.map((m) => ({
      ...m,
      isOwner: m.id === group.ownerId,
      grants: grantsOf(m.id),
      relation: m.id === viewerId ? "self" : (relations.get(m.id) ?? "none"),
    })),
  );
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    ownerId: group.ownerId,
    memberCount: members.length,
    viewerIsOwner: group.ownerId === viewerId,
    viewerCanCreateEvent: allowedByPolicy(group.createEventPolicy, group.ownerId === viewerId, grantsOf(viewerId).includes("create_event")),
    viewerCanInvite: allowedByPolicy(group.createInvitePolicy, group.ownerId === viewerId, grantsOf(viewerId).includes("create_invite")),
    visibleInCalendar: me?.visibleInCalendar ?? true,
    photo: groupPhotoPath(group.photoId),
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
