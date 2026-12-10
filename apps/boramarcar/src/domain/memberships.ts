import { and, asc, eq, gte, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { attendances, events, groupBans, groupInviteLinks, groupInvites, groupMembers, groups, users } from "@/db/schema";
import { hasStarted, localNow } from "@/lib/time";
import { fail } from "./errors";
import { leaveEvent } from "./events";
import { assertMember, lockGroup, MAX_OWNED_GROUPS } from "./groups";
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
export interface SuccessorCandidate {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
}

/**
 * Quem pode herdar o grupo (docs/adr/031): membro com Google, ativo, dono de menos de MAX_OWNED_GROUPS
 * grupos e com "Permitir que outros grupos sejam transferidos para mim" ligado. Mais antigos no grupo primeiro.
 */
async function eligibleSuccessors(tx: DbOrTx, groupId: string, ownerId: string, onlyId?: string): Promise<SuccessorCandidate[]> {
  const owned = sql<number>`(select count(*) from ${groups} g where g.owner_id = "users"."id" and g.deleted_at is null)`;
  return tx
    .select({ id: users.id, username: users.username, displayName: users.displayName, avatarColor: users.avatarColor })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(
      and(
        eq(groupMembers.groupId, groupId),
        ne(users.id, ownerId),
        onlyId ? eq(users.id, onlyId) : undefined,
        eq(users.status, "approved"),
        eq(users.role, "member"),
        isNotNull(users.googleSub),
        eq(users.allowGroupTransfers, true),
        sql`${owned} < ${MAX_OWNED_GROUPS}`,
      ),
    )
    .orderBy(asc(groupMembers.joinedAt), asc(users.displayName));
}

/** Lista do modal "Sair do grupo" do dono. Vazia: sair apaga o grupo. */
export async function successorCandidates(db: DbOrTx, ownerId: string, groupId: string) {
  const group = await lockGroupForRead(db, groupId);
  await assertMember(db, groupId, ownerId);
  if (group.ownerId !== ownerId) fail("not_owner", "Só o dono escolhe quem herda o grupo.");
  return eligibleSuccessors(db, groupId, ownerId);
}

async function lockGroupForRead(db: DbOrTx, groupId: string) {
  if (!isUuid(groupId)) fail("group_not_found", "Grupo não encontrado.");
  const [group] = await db.select().from(groups).where(and(eq(groups.id, groupId), isNull(groups.deletedAt))).limit(1);
  if (!group) fail("group_not_found", "Grupo não encontrado.");
  return group;
}

/** Nome livre entre os grupos ativos do novo dono, no estilo do Windows: "Praia", "Praia (2)", "Praia (3)". */
async function freeName(tx: DbOrTx, ownerId: string, name: string) {
  const taken = new Set(
    (await tx.select({ name: groups.name }).from(groups).where(and(eq(groups.ownerId, ownerId), isNull(groups.deletedAt)))).map((g) =>
      g.name.toLowerCase(),
    ),
  );
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const candidate = `${name} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** Passa o grupo (já travado) para o sucessor, que é avisado no sino. */
async function transferGroup(tx: DbOrTx, group: { id: string; name: string; ownerId: string }, successorId: string, now: Date) {
  // Trava o sucessor para a contagem de grupos dele não mudar no meio (criar grupo trava a mesma linha).
  await tx.select({ id: users.id }).from(users).where(eq(users.id, successorId)).for("update");
  const [ok] = await eligibleSuccessors(tx, group.id, group.ownerId, successorId);
  if (!ok) fail("successor_not_allowed", "Essa pessoa não pode herdar o grupo. Escolha outra.");
  const name = await freeName(tx, successorId, group.name);
  await tx.update(groups).set({ ownerId: successorId, name }).where(eq(groups.id, group.id));
  await notify(tx, [successorId], "group_inherited", { groupId: group.id, actorId: group.ownerId, at: now });
  return { name };
}

/**
 * Apaga o grupo de forma lógica: some para todos, com o histórico. Os membros são avisados, menos quem
 * apagou (o dono que saiu, ou ninguém quando foi a moderação: aí o dono também é avisado).
 */
export async function softDeleteGroup(tx: DbOrTx, group: { id: string; ownerId: string }, now: Date, actorId = group.ownerId) {
  await tx.update(groups).set({ deletedAt: now }).where(eq(groups.id, group.id));
  // Convites pendentes para o grupo somem do sino de quem foi convidado.
  await tx.delete(groupInvites).where(and(eq(groupInvites.groupId, group.id), eq(groupInvites.status, "pending")));
  const others = await tx
    .select({ id: groupMembers.userId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, group.id), ne(groupMembers.userId, actorId)));
  await notify(
    tx,
    others.map((m) => m.id),
    "group_deleted",
    { groupId: group.id, actorId, at: now },
  );
}

export type LeaveGroupOptions = { successorId?: string; confirmDelete?: boolean };
export type LeaveGroupResult = { outcome: "left" } | { outcome: "transferred"; successorId: string; name: string } | { outcome: "deleted" };

/**
 * Sair do grupo. O dono (docs/adr/031) passa o grupo para um sucessor escolhido; se ninguém pode herdar,
 * sair apaga o grupo, depois de confirmar. Com alguém que pode herdar, apagar não é opção.
 */
export async function leaveGroup(db: Db, userId: string, groupId: string, options: LeaveGroupOptions = {}, now = new Date()): Promise<LeaveGroupResult> {
  const result = await db.transaction(async (tx): Promise<LeaveGroupResult> => {
    const group = await lockGroup(tx, groupId);
    await assertMember(tx, groupId, userId);
    if (group.ownerId !== userId) return { outcome: "left" };
    if (options.successorId) {
      if (!isUuid(options.successorId)) fail("successor_not_allowed", "Essa pessoa não pode herdar o grupo. Escolha outra.");
      const { name } = await transferGroup(tx, group, options.successorId, now);
      return { outcome: "transferred", successorId: options.successorId, name };
    }
    if ((await eligibleSuccessors(tx, groupId, userId)).length > 0) {
      fail("successor_required", "Escolha quem vai ficar com o grupo antes de sair.");
    }
    if (!options.confirmDelete) fail("confirm_delete_group", "Ninguém pode herdar o grupo: sair vai apagá-lo. Confirme para continuar.");
    await softDeleteGroup(tx, group, now);
    return { outcome: "deleted" };
  });
  if (result.outcome !== "deleted") await dropMembership(db, groupId, userId, now);
  return result;
}

/**
 * Conta apagada pelo admin (docs/adr/023): cada grupo de que a pessoa era dona passa para quem está há mais
 * tempo no grupo e pode herdar; sem ninguém, o grupo é apagado.
 */
export async function handOverOwnedGroups(db: Db, userId: string, now = new Date()) {
  const owned = await db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.ownerId, userId), isNull(groups.deletedAt)));
  for (const { id } of owned) {
    const outcome = await db.transaction(async (tx) => {
      const group = await lockGroup(tx, id);
      const [first] = await eligibleSuccessors(tx, id, userId);
      if (first) {
        await transferGroup(tx, group, first.id, now);
        return "transferred";
      }
      await softDeleteGroup(tx, group, now);
      return "deleted";
    });
    if (outcome === "transferred") await dropMembership(db, id, userId, now);
  }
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
