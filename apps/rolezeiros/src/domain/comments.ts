import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { comments, events, users } from "@/db/schema";
import { fail } from "./errors";
import { publish } from "./live";
import { isUuid } from "./shared";
import { commentSchema, parseOrFail } from "./validation";

/* Chat do rolê (RF15): qualquer membro escreve, inclusive em rolês passados. */

export async function postComment(db: DbOrTx, userId: string, eventId: string, body: string, now = new Date()) {
  const text = parseOrFail(commentSchema, body);
  if (!isUuid(eventId)) fail("event_not_found", "Rolê não encontrado.");
  const [event] = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .limit(1);
  if (!event) fail("event_not_found", "Rolê não encontrado.");
  const [comment] = await db.insert(comments).values({ eventId, userId, body: text, createdAt: now }).returning();
  await publish(db, { t: "chat", id: eventId });
  return comment;
}

export interface ChatMessage {
  id: number;
  body: string;
  createdAt: string;
  user: { id: string; displayName: string; avatarColor: string };
}

function selectMessages(db: DbOrTx) {
  return db
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      userId: users.id,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId));
}

type MessageRow = Awaited<ReturnType<typeof selectMessages>>[number];

function toMessage(r: MessageRow): ChatMessage {
  return {
    id: r.id,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    user: { id: r.userId, displayName: r.displayName, avatarColor: r.avatarColor },
  };
}

/** Carga inicial: as `limit` mensagens mais recentes, em ordem cronológica. */
export async function recentComments(db: DbOrTx, eventId: string, limit = 200): Promise<ChatMessage[]> {
  const rows = await selectMessages(db).where(eq(comments.eventId, eventId)).orderBy(desc(comments.id)).limit(limit);
  return rows.reverse().map(toMessage);
}

/** Mensagens depois de um id (consulta periódica), em ordem cronológica. */
export async function listComments(db: DbOrTx, eventId: string, afterId = 0, limit = 200): Promise<ChatMessage[]> {
  const rows = await selectMessages(db)
    .where(and(eq(comments.eventId, eventId), gt(comments.id, afterId)))
    .orderBy(asc(comments.id))
    .limit(limit);
  return rows.map(toMessage);
}
