import { and, asc, eq, gt, ilike, inArray, ne, or, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { friendRequests, friendships, notifications, users } from "@/db/schema";
import { fail } from "./errors";
import { isUuid, notify } from "./shared";

/*
 * Amizades (docs/adr/030). "Adicionar amigo" manda um pedido, que chega no sino. Aceito, vale para os
 * dois lados. Pedidos cruzados viram amizade na hora. Quem recusou só recebe outro pedido da mesma pessoa
 * depois de 7 dias. Qualquer um desfaz a amizade, sem aviso ao outro.
 */

export const FRIEND_REQUEST_COOLDOWN_DAYS = 7;

const pair = (a: string, b: string) => (a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a });

export async function areFriends(db: DbOrTx, a: string, b: string) {
  const p = pair(a, b);
  const [row] = await db
    .select({ a: friendships.userAId })
    .from(friendships)
    .where(and(eq(friendships.userAId, p.userAId), eq(friendships.userBId, p.userBId)))
    .limit(1);
  return !!row;
}

/** Ids dos meus amigos (subconsulta). */
export function friendIdsOf(db: DbOrTx, userId: string) {
  return db
    .select({ id: sql<string>`case when ${friendships.userAId} = ${userId} then ${friendships.userBId} else ${friendships.userAId} end`.as("id") })
    .from(friendships)
    .where(or(eq(friendships.userAId, userId), eq(friendships.userBId, userId)));
}

async function activeMember(db: DbOrTx, userId: string) {
  if (!isUuid(userId)) fail("user_not_found", "Pessoa não encontrada.");
  const [user] = await db
    .select({ id: users.id, displayName: users.displayName, allowNonFriendInvites: users.allowNonFriendInvites })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.status, "approved"), eq(users.role, "member")))
    .limit(1);
  if (!user) fail("user_not_found", "Pessoa não encontrada.");
  return user;
}

export { activeMember };

/** Marca como lida a notificação do pedido, depois de respondido. */
async function settleNotification(tx: DbOrTx, requestId: string, now: Date) {
  await tx.update(notifications).set({ seenAt: now }).where(eq(notifications.friendRequestId, requestId));
}

async function befriend(tx: DbOrTx, a: string, b: string, now: Date) {
  await tx.insert(friendships).values({ ...pair(a, b), createdAt: now }).onConflictDoNothing();
}

export type FriendRequestResult = "sent" | "already_sent" | "now_friends";

export async function sendFriendRequest(db: Db, fromId: string, toId: string, now = new Date()): Promise<FriendRequestResult> {
  if (fromId === toId) fail("invalid", "Você não pode se adicionar.");
  await activeMember(db, toId);
  return db.transaction(async (tx) => {
    // Trava as duas contas na mesma ordem para dois pedidos cruzados não passarem juntos.
    await tx.select({ id: users.id }).from(users).where(inArray(users.id, [fromId, toId].sort())).orderBy(asc(users.id)).for("update");
    if (await areFriends(tx, fromId, toId)) fail("already_friends", "Vocês já são amigos.");
    const [open] = await tx
      .select()
      .from(friendRequests)
      .where(
        and(
          eq(friendRequests.status, "pending"),
          or(
            and(eq(friendRequests.fromUserId, fromId), eq(friendRequests.toUserId, toId)),
            and(eq(friendRequests.fromUserId, toId), eq(friendRequests.toUserId, fromId)),
          ),
        ),
      )
      .limit(1);
    if (open?.fromUserId === fromId) return "already_sent";
    if (open) {
      // Pedido cruzado: a outra pessoa já tinha pedido. Vira amizade na hora.
      await tx.update(friendRequests).set({ status: "accepted", answeredAt: now }).where(eq(friendRequests.id, open.id));
      await settleNotification(tx, open.id, now);
      await befriend(tx, fromId, toId, now);
      await notify(tx, [toId], "friend_accepted", { actorId: fromId, at: now });
      return "now_friends";
    }
    const cutoff = new Date(now.getTime() - FRIEND_REQUEST_COOLDOWN_DAYS * 86_400_000);
    const [declined] = await tx
      .select({ id: friendRequests.id })
      .from(friendRequests)
      .where(
        and(
          eq(friendRequests.fromUserId, fromId),
          eq(friendRequests.toUserId, toId),
          eq(friendRequests.status, "declined"),
          gt(friendRequests.answeredAt, cutoff),
        ),
      )
      .limit(1);
    if (declined) fail("friend_request_cooldown", "Essa pessoa recusou seu pedido há pouco. Tente de novo daqui a alguns dias.");
    const [request] = await tx.insert(friendRequests).values({ fromUserId: fromId, toUserId: toId, createdAt: now }).returning();
    await notify(tx, [toId], "friend_request", { actorId: fromId, friendRequestId: request.id, at: now });
    return "sent";
  });
}

/** Aceita ou recusa um pedido que chegou para mim. */
export async function answerFriendRequest(db: Db, userId: string, requestId: string, accept: boolean, now = new Date()) {
  if (!isUuid(requestId)) fail("request_not_found", "Pedido não encontrado.");
  await db.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.id, requestId), eq(friendRequests.toUserId, userId)))
      .for("update")
      .limit(1);
    if (!request) fail("request_not_found", "Pedido não encontrado.");
    if (request.status !== "pending") fail("request_answered", "Esse pedido já foi respondido.");
    await tx
      .update(friendRequests)
      .set({ status: accept ? "accepted" : "declined", answeredAt: now })
      .where(eq(friendRequests.id, requestId));
    await settleNotification(tx, requestId, now);
    if (accept) {
      await befriend(tx, request.fromUserId, userId, now);
      await notify(tx, [request.fromUserId], "friend_accepted", { actorId: userId, at: now });
    }
  });
}

/** Cancela um pedido que eu mandei e ainda não foi respondido. */
export async function cancelFriendRequest(db: Db, userId: string, requestId: string, now = new Date()) {
  if (!isUuid(requestId)) fail("request_not_found", "Pedido não encontrado.");
  await db.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.id, requestId), eq(friendRequests.fromUserId, userId), eq(friendRequests.status, "pending")))
      .for("update")
      .limit(1);
    if (!request) fail("request_not_found", "Pedido não encontrado.");
    await tx.update(friendRequests).set({ status: "cancelled", answeredAt: now }).where(eq(friendRequests.id, requestId));
    // O pedido some do sino de quem ia receber.
    await tx.delete(notifications).where(eq(notifications.friendRequestId, requestId));
  });
}

export async function removeFriend(db: DbOrTx, userId: string, otherId: string) {
  if (!isUuid(otherId)) fail("not_friends", "Vocês não são amigos.");
  const p = pair(userId, otherId);
  const deleted = await db
    .delete(friendships)
    .where(and(eq(friendships.userAId, p.userAId), eq(friendships.userBId, p.userBId)))
    .returning({ a: friendships.userAId });
  if (deleted.length === 0) fail("not_friends", "Vocês não são amigos.");
}

export interface PersonSummary {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
}

const personColumns = { id: users.id, username: users.username, displayName: users.displayName, avatarColor: users.avatarColor };

export async function listFriends(db: DbOrTx, userId: string): Promise<PersonSummary[]> {
  return db
    .select(personColumns)
    .from(users)
    .where(and(inArray(users.id, friendIdsOf(db, userId)), eq(users.status, "approved")))
    .orderBy(asc(users.displayName));
}

/** Pedidos em aberto: os que recebi (Aceitar/Recusar) e os que mandei (Cancelar). */
export async function pendingFriendRequests(db: DbOrTx, userId: string) {
  const other = sql`case when ${friendRequests.fromUserId} = ${userId} then ${friendRequests.toUserId} else ${friendRequests.fromUserId} end`;
  const rows = await db
    .select({ requestId: friendRequests.id, fromUserId: friendRequests.fromUserId, createdAt: friendRequests.createdAt, ...personColumns })
    .from(friendRequests)
    .innerJoin(users, sql`${users.id} = ${other}`)
    .where(
      and(
        eq(friendRequests.status, "pending"),
        or(eq(friendRequests.fromUserId, userId), eq(friendRequests.toUserId, userId)),
        eq(users.status, "approved"),
      ),
    )
    .orderBy(asc(friendRequests.createdAt));
  const item = (r: (typeof rows)[number]) => ({
    requestId: r.requestId,
    createdAt: r.createdAt,
    person: { id: r.id, username: r.username, displayName: r.displayName, avatarColor: r.avatarColor },
  });
  return {
    received: rows.filter((r) => r.fromUserId !== userId).map(item),
    sent: rows.filter((r) => r.fromUserId === userId).map(item),
  };
}

export type Relation = "self" | "friend" | "request_sent" | "request_received" | "none";

/** Busca pelo nome de usuário (exato ou começo), com a relação de amizade de cada um. */
export async function searchUsers(db: DbOrTx, viewerId: string, query: string, limit = 20) {
  const term = query.trim().toLowerCase().replace(/^@/, "");
  if (term.length < 2) return [];
  const rows = await db
    .select(personColumns)
    .from(users)
    .where(
      and(
        ilike(users.username, `${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`),
        eq(users.status, "approved"),
        eq(users.role, "member"),
        ne(users.id, viewerId),
      ),
    )
    .orderBy(sql`${users.username} = ${term} desc`, asc(users.username))
    .limit(limit);
  const relations = await relationsWith(db, viewerId, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, relation: relations.get(r.id) ?? ("none" as Relation) }));
}

/** Relação de amizade com cada pessoa da lista. */
export async function relationsWith(db: DbOrTx, viewerId: string, ids: string[]) {
  const map = new Map<string, Relation>();
  if (ids.length === 0) return map;
  const friends = await db
    .select({ a: friendships.userAId, b: friendships.userBId })
    .from(friendships)
    .where(
      or(
        and(eq(friendships.userAId, viewerId), inArray(friendships.userBId, ids)),
        and(eq(friendships.userBId, viewerId), inArray(friendships.userAId, ids)),
      ),
    );
  for (const f of friends) map.set(f.a === viewerId ? f.b : f.a, "friend");
  const requests = await db
    .select({ from: friendRequests.fromUserId, to: friendRequests.toUserId })
    .from(friendRequests)
    .where(
      and(
        eq(friendRequests.status, "pending"),
        or(
          and(eq(friendRequests.fromUserId, viewerId), inArray(friendRequests.toUserId, ids)),
          and(eq(friendRequests.toUserId, viewerId), inArray(friendRequests.fromUserId, ids)),
        ),
      ),
    );
  for (const r of requests) {
    if (r.from === viewerId) map.set(r.to, "request_sent");
    else map.set(r.from, "request_received");
  }
  return map;
}
