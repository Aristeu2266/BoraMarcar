import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { events, groupMembers, groups, users } from "@/db/schema";
import { localNow } from "@/lib/time";
import type { FileStorage } from "@/lib/storage";
import { fail } from "./errors";
import { photoKey } from "./group-photos";
import { groupPhotoPath, lockGroup } from "./groups";
import { softDeleteGroup } from "./memberships";
import { isUuid } from "./shared";

/*
 * Painel de moderação do admin global (docs/adr/034). O admin não é membro de nenhum grupo: aqui ele
 * busca contas e grupos, desativa contas (em accounts.ts), apaga grupos e tira fotos. Só pelo site.
 */

export const MODERATION_PAGE_SIZE = 50;

/** Texto da busca virando padrão de ILIKE, com % e _ tratados como letras. */
function pattern(q: string) {
  return `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function moderationOverview(db: DbOrTx, now = new Date()) {
  const [accounts] = await db
    .select({
      active: sql<number>`count(*) filter (where ${users.status} = 'approved')::int`,
      disabled: sql<number>`count(*) filter (where ${users.status} = 'disabled')::int`,
    })
    .from(users)
    .where(eq(users.role, "member"));
  const [group] = await db.select({ n: count() }).from(groups).where(isNull(groups.deletedAt));
  const [upcoming] = await db
    .select({ n: count() })
    .from(events)
    .innerJoin(groups, eq(groups.id, events.groupId))
    .where(and(isNull(events.deletedAt), isNull(groups.deletedAt), gte(events.date, localNow(now).date)));
  return { activeAccounts: accounts.active, disabledAccounts: accounts.disabled, groups: group.n, upcomingEvents: upcoming.n };
}

export type AccountStatusFilter = "approved" | "disabled";

/** Contas de membro por usuário ou nome, mais novas primeiro. Contas apagadas ("Ex-membro") não aparecem. */
export async function searchAccounts(db: DbOrTx, options: { q?: string; status: AccountStatusFilter; limit?: number }) {
  const where: SQL[] = [eq(users.role, "member"), eq(users.status, options.status)];
  if (options.q?.trim()) where.push(or(ilike(users.username, pattern(options.q)), ilike(users.displayName, pattern(options.q)))!);
  const filter = and(...where);
  const [{ total }] = await db.select({ total: count() }).from(users).where(filter);
  const items = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      status: users.status,
      createdAt: users.createdAt,
      google: sql<boolean>`${users.googleSub} is not null`,
      ownedGroups: sql<number>`(select count(*)::int from ${groups} g where g.owner_id = "users"."id" and g.deleted_at is null)`,
      memberOf: sql<number>`(select count(*)::int from ${groupMembers} gm join ${groups} g on g.id = gm.group_id
        and g.deleted_at is null where gm.user_id = "users"."id")`,
    })
    .from(users)
    .where(filter)
    .orderBy(desc(users.createdAt))
    .limit(options.limit ?? MODERATION_PAGE_SIZE);
  return { total, items };
}

export type GroupStateFilter = "active" | "deleted";

/** Grupos por nome do grupo ou usuário do dono, com dono, membros e rolês futuros. */
export async function searchGroups(db: DbOrTx, options: { q?: string; state: GroupStateFilter; limit?: number }, now = new Date()) {
  const where: SQL[] = [options.state === "active" ? isNull(groups.deletedAt) : isNotNull(groups.deletedAt)];
  if (options.q?.trim()) where.push(or(ilike(groups.name, pattern(options.q)), ilike(users.username, pattern(options.q)))!);
  const filter = and(...where);
  const [{ total }] = await db.select({ total: count() }).from(groups).innerJoin(users, eq(users.id, groups.ownerId)).where(filter);
  const rows = await db
    .select({
      id: groups.id,
      name: groups.name,
      description: groups.description,
      photoId: groups.photoId,
      createdAt: groups.createdAt,
      deletedAt: groups.deletedAt,
      owner: { id: users.id, username: users.username, displayName: users.displayName, avatarColor: users.avatarColor },
      upcomingEvents: sql<number>`(select count(*)::int from ${events} e where e.group_id = "groups"."id"
        and e.deleted_at is null and e.date >= ${localNow(now).date})`,
    })
    .from(groups)
    .innerJoin(users, eq(users.id, groups.ownerId))
    .where(filter)
    .orderBy(options.state === "active" ? desc(groups.createdAt) : desc(groups.deletedAt))
    .limit(options.limit ?? MODERATION_PAGE_SIZE);

  const ids = rows.map((r) => r.id);
  const members = ids.length
    ? await db
        .select({
          groupId: groupMembers.groupId,
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarColor: users.avatarColor,
        })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
        .where(inArray(groupMembers.groupId, ids))
        .orderBy(asc(groupMembers.joinedAt), asc(users.displayName))
    : [];

  const items = rows.map(({ photoId, ...g }) => {
    // O dono primeiro, depois por ordem de entrada.
    const list = members
      .filter((m) => m.groupId === g.id)
      .map((m) => ({ id: m.id, username: m.username, displayName: m.displayName, avatarColor: m.avatarColor }))
      .sort((a, b) => Number(b.id === g.owner.id) - Number(a.id === g.owner.id));
    return { ...g, photo: groupPhotoPath(photoId), memberCount: list.length, members: list };
  });
  return { total, items };
}

/**
 * O admin apaga um grupo (apagamento lógico, como quando o dono sai sem sucessor). Todos os membros,
 * o dono incluído, são avisados no sino de que foi a moderação.
 */
export async function moderateDeleteGroup(db: Db, adminId: string, groupId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const group = await lockGroup(tx, groupId);
    await softDeleteGroup(tx, group, now, adminId);
  });
}

/** O admin tira a foto de um grupo (ativo ou apagado); o grupo volta às iniciais. */
export async function moderateRemoveGroupPhoto(db: Db, storage: FileStorage, groupId: string) {
  if (!isUuid(groupId)) fail("group_not_found", "Grupo não encontrado.");
  const old = await db.transaction(async (tx) => {
    const [group] = await tx.select({ photoId: groups.photoId }).from(groups).where(eq(groups.id, groupId)).for("update").limit(1);
    if (!group) fail("group_not_found", "Grupo não encontrado.");
    if (group.photoId) await tx.update(groups).set({ photoId: null }).where(eq(groups.id, groupId));
    return group.photoId;
  });
  if (old) await storage.remove(photoKey(old));
}
