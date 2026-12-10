import { and, eq, gt, ilike, inArray, isNull, lte, ne, notInArray, or, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { groupBans, groupInvites, groupMembers, groups, notifications, users } from "@/db/schema";
import { fail } from "./errors";
import { activeMember, areFriends, friendIdsOf } from "./friends";
import { isMember } from "./groups";
import { assertCanInvite } from "./invites";
import { isBanned } from "./memberships";
import { isUuid, notify } from "./shared";

/*
 * Convite para grupo dentro do app (docs/adr/030): chega no sino com Aceitar e Recusar e vale 7 dias.
 * Amigos sempre podem ser convidados; não amigos, só se deixaram "Permitir que não amigos te convidem
 * para um grupo" ligado. Some se a pessoa entrar no grupo por outro caminho.
 */

export const GROUP_INVITE_DAYS = 7;

export interface InviteCandidate {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  friend: boolean;
  /** Para não amigos: um grupo que divido com a pessoa ("Fulano [Grupo]"). */
  sharedGroup: string | null;
  invited: boolean;
}

const personColumns = { id: users.id, username: users.username, displayName: users.displayName, avatarColor: users.avatarColor };

/**
 * Quem aparece no modal "Convidar": primeiro os amigos, depois quem divide algum grupo comigo. Com busca,
 * qualquer pessoa pelo nome de usuário. Ficam de fora os membros do grupo, os bloqueados nele e os não
 * amigos que não aceitam convite de não amigos.
 */
export async function inviteCandidates(db: DbOrTx, viewerId: string, groupId: string, query = "", now = new Date()) {
  await assertCanInvite(db, viewerId, groupId);
  const members = db.select({ id: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, groupId));
  const banned = db.select({ id: groupBans.userId }).from(groupBans).where(eq(groupBans.groupId, groupId));
  const friends = friendIdsOf(db, viewerId);
  const myGroups = db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .innerJoin(groups, and(eq(groups.id, groupMembers.groupId), isNull(groups.deletedAt)))
    .where(eq(groupMembers.userId, viewerId));
  // Coluna sempre qualificada: no select o Drizzle escreve só "id", que dentro das subconsultas seria outro id.
  const userId = sql`"users"."id"`;
  const sharedGroup = sql<string | null>`(select g.name from ${groupMembers} gm join ${groups} g on g.id = gm.group_id
    where gm.user_id = ${userId} and gm.group_id in (${myGroups}) order by lower(g.name) limit 1)`;
  const isFriend = sql<boolean>`${userId} in (${friends})`;
  const term = query.trim().toLowerCase().replace(/^@/, "");
  const escaped = term.replace(/[\\%_]/g, (c) => `\\${c}`);
  const known = or(isFriend, sql`${sharedGroup} is not null`)!;
  // Busca como a do Discord: quem começa com o texto vem primeiro (a%), depois quem só contém (%a%).
  const startsWith = or(ilike(users.displayName, `${escaped}%`), ilike(users.username, `${escaped}%`))!;
  const contains = or(ilike(users.displayName, `%${escaped}%`), ilike(users.username, `%${escaped}%`))!;

  const rows = await db
    .select({ ...personColumns, friend: isFriend, sharedGroup })
    .from(users)
    .where(
      and(
        eq(users.status, "approved"),
        eq(users.role, "member"),
        ne(users.id, viewerId),
        notInArray(users.id, members),
        notInArray(users.id, banned),
        or(isFriend, eq(users.allowNonFriendInvites, true)),
        // Sem busca: amigos e quem divide grupo comigo. Com busca, já da primeira letra: esses mesmos, por
        // nome ou usuário; e, a partir de 2 letras, também quem eu não conheço, só pelo começo do usuário.
        !term
          ? known
          : term.length >= 2
            ? or(and(known, contains), ilike(users.username, `${escaped}%`))
            : and(known, contains),
      ),
    )
    .orderBy(...(term ? [sql`(${startsWith}) desc`] : []), sql`${isFriend} desc`, sql`lower(${users.displayName})`)
    .limit(30);

  const ids = rows.map((r) => r.id);
  const pending = ids.length
    ? await db
        .select({ to: groupInvites.toUserId })
        .from(groupInvites)
        .where(
          and(eq(groupInvites.groupId, groupId), eq(groupInvites.status, "pending"), gt(groupInvites.expiresAt, now), inArray(groupInvites.toUserId, ids)),
        )
    : [];
  const invited = new Set(pending.map((p) => p.to));
  return rows.map(
    (r): InviteCandidate => ({ ...r, sharedGroup: r.friend ? null : r.sharedGroup, invited: invited.has(r.id) }),
  );
}

export async function sendGroupInvite(db: Db, fromId: string, groupId: string, toId: string, now = new Date()) {
  await assertCanInvite(db, fromId, groupId);
  const target = await activeMember(db, toId);
  return db.transaction(async (tx) => {
    if (await isMember(tx, groupId, toId)) fail("already_member", "Essa pessoa já está no grupo.");
    if (await isBanned(tx, groupId, toId)) fail("cannot_invite_user", "Não dá para convidar essa pessoa para esse grupo.");
    if (!(await areFriends(tx, fromId, toId)) && !target.allowNonFriendInvites) {
      fail("cannot_invite_user", "Essa pessoa só aceita convites de amigos.");
    }
    // Convite vencido sai do caminho; um aberto e válido é reaproveitado.
    await tx
      .update(groupInvites)
      .set({ status: "cancelled", answeredAt: now })
      .where(
        and(eq(groupInvites.groupId, groupId), eq(groupInvites.toUserId, toId), eq(groupInvites.status, "pending"), lte(groupInvites.expiresAt, now)),
      );
    const [created] = await tx
      .insert(groupInvites)
      .values({ groupId, fromUserId: fromId, toUserId: toId, createdAt: now, expiresAt: new Date(now.getTime() + GROUP_INVITE_DAYS * 86_400_000) })
      .onConflictDoNothing()
      .returning();
    if (!created) return { sent: false };
    await notify(tx, [toId], "group_invite", { groupId, actorId: fromId, groupInviteId: created.id, at: now });
    return { sent: true };
  });
}

/** Aceita ou recusa um convite que chegou para mim. */
export async function answerGroupInvite(db: Db, userId: string, inviteId: string, accept: boolean, now = new Date()) {
  if (!isUuid(inviteId)) fail("invite_not_found", "Convite não encontrado.");
  const result = await db.transaction(async (tx) => {
    const [invite] = await tx
      .select({ id: groupInvites.id, groupId: groupInvites.groupId, status: groupInvites.status, expiresAt: groupInvites.expiresAt, deletedAt: groups.deletedAt })
      .from(groupInvites)
      .innerJoin(groups, eq(groups.id, groupInvites.groupId))
      .where(and(eq(groupInvites.id, inviteId), eq(groupInvites.toUserId, userId)))
      .for("update", { of: groupInvites })
      .limit(1);
    if (!invite || invite.deletedAt) fail("invite_not_found", "Esse convite não existe ou o grupo foi apagado.");
    if (invite.status !== "pending") fail("request_answered", "Esse convite já foi respondido.");
    await tx.update(notifications).set({ seenAt: now }).where(eq(notifications.groupInviteId, inviteId));
    if (invite.expiresAt <= now) {
      // Grava o vencimento antes de avisar o erro (um throw aqui desfaria a transação).
      await tx.update(groupInvites).set({ status: "cancelled", answeredAt: now }).where(eq(groupInvites.id, inviteId));
      return { expired: true as const, groupId: invite.groupId };
    }
    if (accept && (await isBanned(tx, invite.groupId, userId))) fail("group_banned", "Você não pode entrar nesse grupo.");
    await tx
      .update(groupInvites)
      .set({ status: accept ? "accepted" : "declined", answeredAt: now })
      .where(eq(groupInvites.id, inviteId));
    if (accept) await tx.insert(groupMembers).values({ groupId: invite.groupId, userId, joinedAt: now }).onConflictDoNothing();
    return { expired: false as const, groupId: invite.groupId };
  });
  if (result.expired) fail("invite_expired", "Esse convite expirou. Peça um novo.");
  return { groupId: result.groupId };
}
