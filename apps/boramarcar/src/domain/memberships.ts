import { and, asc, eq, gte, isNull } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { attendances, events, groupBans, groupInviteLinks, groupMembers, groups, users } from "@/db/schema";
import { hasStarted, localNow } from "@/lib/time";
import { fail } from "./errors";
import { leaveEvent } from "./events";
import { assertMember, lockGroup } from "./groups";
import { isUuid, notify } from "./shared";

/*
 * Sair, remover e bloquear (docs/adr/029). Sair ou ser removido é como desmarcar presença nos rolês
 * futuros do grupo (a coroa passa adiante e a maioria é recontada); rolês passados ficam como estão.
 * Os links de convite da pessoa nesse grupo deixam de valer. Bloquear também remove e impede voltar por
 * qualquer convite; desbloquear não devolve a pessoa, que precisa de um convite novo.
 */

/** Tira a pessoa do grupo: presença nos rolês futuros, links de convite e a própria participação. */
async function dropMembership(db: Db, groupId: string, userId: string, now: Date) {
  const future = await db
    .select({ id: events.id, date: events.date, arrivalTime: events.arrivalTime })
    .from(attendances)
    .innerJoin(events, eq(events.id, attendances.eventId))
    .where(
      and(eq(attendances.userId, userId), eq(events.groupId, groupId), isNull(events.deletedAt), gte(events.date, localNow(now).date)),
    );
  for (const e of future) {
    if (hasStarted(e.date, e.arrivalTime, now)) continue;
    await leaveEvent(db, userId, e.id, { confirmDelete: true }, now);
  }
  await db.transaction(async (tx) => {
    await tx
      .update(groupInviteLinks)
      .set({ revokedAt: now })
      .where(and(eq(groupInviteLinks.groupId, groupId), eq(groupInviteLinks.createdBy, userId), isNull(groupInviteLinks.revokedAt)));
    // Em cascata saem também as permissões dadas e o grupo do "Visível para" das disponibilidades.
    await tx.delete(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
  });
}

/** Qualquer membro sai do grupo. O dono sai pela sucessão, que vem depois (docs/adr/026). */
export async function leaveGroup(db: Db, userId: string, groupId: string, now = new Date()) {
  const group = await db.transaction(async (tx) => {
    const g = await lockGroup(tx, groupId);
    await assertMember(tx, groupId, userId);
    return g;
  });
  if (group.ownerId === userId) {
    fail("owner_cannot_leave", "O dono ainda não pode sair: passar o grupo para outra pessoa chega em breve.");
  }
  await dropMembership(db, groupId, userId, now);
}

/** Confere que quem age é o dono e que o alvo não é o dono; devolve se o alvo é membro. */
async function ownerActsOn(tx: DbOrTx, ownerId: string, groupId: string, targetId: string) {
  const group = await lockGroup(tx, groupId);
  await assertMember(tx, groupId, ownerId);
  if (group.ownerId !== ownerId) fail("not_owner", "Só o dono do grupo remove e bloqueia pessoas.");
  if (!isUuid(targetId)) fail("not_member", "Essa pessoa não está no grupo.");
  if (targetId === group.ownerId) fail("cannot_remove_owner", "O dono não pode ser removido do grupo.");
  const [row] = await tx
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetId)))
    .limit(1);
  return !!row;
}

export async function removeMember(db: Db, ownerId: string, groupId: string, targetId: string, now = new Date()) {
  const member = await db.transaction((tx) => ownerActsOn(tx, ownerId, groupId, targetId));
  if (!member) fail("not_member", "Essa pessoa não está no grupo.");
  await dropMembership(db, groupId, targetId, now);
  await notify(db, [targetId], "removed_from_group", { groupId, actorId: ownerId, at: now });
}

/** Bloqueia (e remove, se ainda estiver no grupo). Bloquear de novo não muda nada. */
export async function banMember(db: Db, ownerId: string, groupId: string, targetId: string, now = new Date()) {
  const member = await db.transaction(async (tx) => {
    const isMemberNow = await ownerActsOn(tx, ownerId, groupId, targetId);
    const [exists] = await tx.select({ id: users.id }).from(users).where(eq(users.id, targetId)).limit(1);
    if (!exists) fail("not_member", "Essa pessoa não está no grupo.");
    await tx.insert(groupBans).values({ groupId, userId: targetId, bannedBy: ownerId, createdAt: now }).onConflictDoNothing();
    return isMemberNow;
  });
  if (member) {
    await dropMembership(db, groupId, targetId, now);
    await notify(db, [targetId], "removed_from_group", { groupId, actorId: ownerId, at: now });
  }
}

export async function unbanMember(db: Db, ownerId: string, groupId: string, targetId: string) {
  await db.transaction(async (tx) => {
    await ownerActsOn(tx, ownerId, groupId, targetId);
    await tx.delete(groupBans).where(and(eq(groupBans.groupId, groupId), eq(groupBans.userId, targetId)));
  });
}

export async function isBanned(db: DbOrTx, groupId: string, userId: string) {
  const [row] = await db
    .select({ userId: groupBans.userId })
    .from(groupBans)
    .where(and(eq(groupBans.groupId, groupId), eq(groupBans.userId, userId)))
    .limit(1);
  return !!row;
}

/** Bloqueados do grupo (só o dono vê). */
export async function listBans(db: DbOrTx, ownerId: string, groupId: string) {
  await assertMember(db, groupId, ownerId);
  const [group] = await db.select({ ownerId: groups.ownerId }).from(groups).where(eq(groups.id, groupId)).limit(1);
  if (group.ownerId !== ownerId) fail("not_owner", "Só o dono do grupo vê os bloqueados.");
  return db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      bannedAt: groupBans.createdAt,
    })
    .from(groupBans)
    .innerJoin(users, eq(users.id, groupBans.userId))
    .where(eq(groupBans.groupId, groupId))
    .orderBy(asc(users.displayName));
}
