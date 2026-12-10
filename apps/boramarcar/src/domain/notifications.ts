import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DbOrTx } from "@/db";
import { events, friendRequests, groupInvites, groupMembers, groups, notifications, proposals, users } from "@/db/schema";
import { formatLongDate, formatTime } from "@/lib/time";
import { publish } from "./live";

/*
 * Sino de notificações (docs/adr/030), no lugar do pop-up de avisos (RF17). O número mostra as não lidas.
 * Abrir a lista marca como lidas, menos convites e pedidos de amizade ainda sem resposta. Notificações
 * com mais de 30 dias são apagadas quando a lista é aberta.
 */

export const NOTIFICATION_RETENTION_DAYS = 30;

export type BellAction = {
  kind: "group_invite" | "friend_request";
  id: string;
  state: "pending" | "accepted" | "declined" | "expired";
};

export interface BellItem {
  id: number;
  type: (typeof notifications.$inferSelect)["type"];
  text: string;
  /** Para onde a notificação leva (no site, sem o /boramarcar). */
  href: string | null;
  createdAt: string;
  seen: boolean;
  actor: { id: string; displayName: string; avatarColor: string } | null;
  group: { id: string; name: string } | null;
  action: BellAction | null;
}

/** Convite ou pedido ainda esperando resposta: fica "não lido" até a pessoa responder. */
function pendingActionSql(now: Date) {
  return sql<boolean>`(
    (${notifications.groupInviteId} is not null and exists (select 1 from ${groupInvites} gi
      where gi.id = ${notifications.groupInviteId} and gi.status = 'pending' and gi.expires_at > ${now.toISOString()}::timestamptz))
    or (${notifications.friendRequestId} is not null and exists (select 1 from ${friendRequests} fr
      where fr.id = ${notifications.friendRequestId} and fr.status = 'pending'))
  )`;
}

/** Notificações de rolê só valem enquanto o rolê existe e eu estou no grupo dele, e o grupo não foi apagado. */
function visibleSql(userId: string) {
  return or(
    isNull(notifications.eventId),
    and(
      isNull(events.deletedAt),
      sql`exists (select 1 from ${groupMembers} gm join ${groups} g on g.id = gm.group_id and g.deleted_at is null
        where gm.group_id = ${events.groupId} and gm.user_id = ${userId})`,
    ),
  );
}

export async function listNotifications(db: DbOrTx, userId: string, now = new Date(), limit = 50): Promise<BellItem[]> {
  const cutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * 86_400_000);
  await db.delete(notifications).where(and(eq(notifications.userId, userId), lt(notifications.createdAt, cutoff)));

  const proposer = alias(users, "proposer");
  const actor = alias(users, "actor");
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      createdAt: notifications.createdAt,
      seenAt: notifications.seenAt,
      eventId: notifications.eventId,
      eventTitle: events.title,
      field: proposals.field,
      newDate: proposals.newDate,
      newTime: proposals.newTime,
      newPlace: proposals.newPlace,
      proposerName: proposer.displayName,
      actorId: actor.id,
      actorName: actor.displayName,
      actorColor: actor.avatarColor,
      actorRole: actor.role,
      groupId: groups.id,
      groupName: groups.name,
      groupInviteId: groupInvites.id,
      inviteStatus: groupInvites.status,
      inviteExpiresAt: groupInvites.expiresAt,
      friendRequestId: friendRequests.id,
      requestStatus: friendRequests.status,
    })
    .from(notifications)
    .leftJoin(events, eq(events.id, notifications.eventId))
    .leftJoin(proposals, eq(proposals.id, notifications.proposalId))
    .leftJoin(proposer, eq(proposer.id, proposals.proposedBy))
    .leftJoin(actor, eq(actor.id, notifications.actorId))
    .leftJoin(groups, eq(groups.id, sql`coalesce(${notifications.groupId}, ${events.groupId})`))
    .leftJoin(groupInvites, eq(groupInvites.id, notifications.groupInviteId))
    .leftJoin(friendRequests, eq(friendRequests.id, notifications.friendRequestId))
    .where(and(eq(notifications.userId, userId), visibleSql(userId)))
    .orderBy(desc(notifications.id))
    .limit(limit);

  return rows.map((r) => {
    const who = r.actorName ?? "Alguém";
    const role = `"${r.eventTitle ?? "rolê"}"`;
    const group = r.groupName ?? "um grupo";
    const change =
      r.field === "time"
        ? `o horário para ${formatTime(r.newTime ?? "00:00")}`
        : r.field === "date"
          ? `a data para ${formatLongDate(r.newDate ?? "2000-01-01").toLowerCase()}${r.newTime ? ` às ${formatTime(r.newTime)}` : ""}`
          : `o local para ${r.newPlace ?? ""}`;
    const eventHref = r.eventId ? `/roles/${r.eventId}` : null;
    let text = "";
    let href: string | null = eventHref;
    let action: BellAction | null = null;
    switch (r.type) {
      case "proposal_opened":
        text = `${r.proposerName ?? "Alguém"} propôs mudar ${change} em ${role}. Vote!`;
        break;
      case "proposal_accepted":
        text = `Mudança aprovada em ${role}: ${change}.`;
        break;
      case "proposal_rejected":
        text = `Mudança recusada em ${role}: ${change}.`;
        break;
      case "proposal_expired":
        text = `Sua proposta de mudar ${change} em ${role} expirou sem decisão.`;
        break;
      case "creator_transferred":
        text = `Agora você é quem manda em ${role}: o posto de criador passou para você. 👑`;
        break;
      case "event_created":
        text = `${who} marcou ${role} em ${group}.`;
        break;
      case "group_invite": {
        // "cancelled" só acontece com convite vencido (ou trocado por um novo), então aparece como expirado.
        const expired = r.inviteStatus === "cancelled" || (r.inviteStatus === "pending" && r.inviteExpiresAt !== null && r.inviteExpiresAt <= now);
        text = `${who} te convidou para o grupo ${group}.`;
        href = null;
        if (r.groupInviteId) {
          const state = expired ? "expired" : r.inviteStatus === "pending" ? "pending" : r.inviteStatus === "accepted" ? "accepted" : "declined";
          action = { kind: "group_invite", id: r.groupInviteId, state };
          if (state === "accepted" && r.groupId) href = `/grupos/${r.groupId}`;
        }
        break;
      }
      case "friend_request":
        text = `${who} quer ser seu amigo.`;
        href = "/amigos";
        if (r.friendRequestId) {
          const state = r.requestStatus === "pending" ? "pending" : r.requestStatus === "accepted" ? "accepted" : "declined";
          action = { kind: "friend_request", id: r.friendRequestId, state };
        }
        break;
      case "friend_accepted":
        text = `${who} aceitou seu pedido de amizade.`;
        href = "/amigos";
        break;
      case "removed_from_group":
        text = `Você foi removido do grupo ${group}.`;
        href = null;
        break;
      case "group_inherited":
        text = `${who} saiu do grupo ${group} e agora você é o dono. 👑`;
        if (r.groupId) href = `/grupos/${r.groupId}`;
        break;
      case "group_deleted":
        text =
          r.actorRole === "admin"
            ? `O grupo ${group} foi apagado pela moderação do BoraMarcar.`
            : `O grupo ${group} foi apagado: o dono saiu e ninguém podia herdar.`;
        href = null;
        break;
    }
    return {
      id: r.id,
      type: r.type,
      text,
      href,
      createdAt: r.createdAt.toISOString(),
      seen: r.seenAt !== null,
      actor: r.actorId && r.actorRole !== "admin" ? { id: r.actorId, displayName: r.actorName!, avatarColor: r.actorColor! } : null,
      group: r.groupId ? { id: r.groupId, name: r.groupName! } : null,
      action,
    };
  });
}

/** O número do sino. */
export async function unseenCount(db: DbOrTx, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .leftJoin(events, eq(events.id, notifications.eventId))
    .where(and(eq(notifications.userId, userId), isNull(notifications.seenAt), visibleSql(userId)));
  return row?.n ?? 0;
}

/** Abrir a lista: tudo vira lido, menos convites e pedidos ainda sem resposta. */
export async function markAllSeen(db: DbOrTx, userId: string, now = new Date()) {
  await db
    .update(notifications)
    .set({ seenAt: now })
    .where(and(eq(notifications.userId, userId), isNull(notifications.seenAt), sql`not ${pendingActionSql(now)}`));
  await publish(db, { t: "notice", users: [userId] });
}
