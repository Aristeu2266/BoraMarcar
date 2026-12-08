import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DbOrTx } from "@/db";
import { events, notifications, proposals, users } from "@/db/schema";
import { formatLongDate, formatTime } from "@/lib/time";

/* Avisos dentro do site (RF17): aparecem num pop-up até a pessoa dar ciente. */

export interface Notice {
  id: number;
  eventId: string | null;
  text: string;
  createdAt: string;
}

export async function unseenNotices(db: DbOrTx, userId: string): Promise<Notice[]> {
  const proposer = alias(users, "proposer");
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      createdAt: notifications.createdAt,
      eventId: notifications.eventId,
      eventTitle: events.title,
      field: proposals.field,
      newDate: proposals.newDate,
      newTime: proposals.newTime,
      newPlace: proposals.newPlace,
      proposerName: proposer.displayName,
    })
    .from(notifications)
    .leftJoin(events, eq(events.id, notifications.eventId))
    .leftJoin(proposals, eq(proposals.id, notifications.proposalId))
    .leftJoin(proposer, eq(proposer.id, proposals.proposedBy))
    .where(and(eq(notifications.userId, userId), isNull(notifications.seenAt), isNull(events.deletedAt)))
    .orderBy(desc(notifications.id))
    .limit(30);

  return rows.map((r) => {
    const role = `"${r.eventTitle ?? "rolê"}"`;
    const change =
      r.field === "time"
        ? `o horário para ${formatTime(r.newTime ?? "00:00")}`
        : r.field === "date"
          ? `a data para ${formatLongDate(r.newDate ?? "2000-01-01").toLowerCase()}${r.newTime ? ` às ${formatTime(r.newTime)}` : ""}`
          : `o local para ${r.newPlace ?? ""}`;
    let text: string;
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
    }
    return { id: r.id, eventId: r.eventId, text, createdAt: r.createdAt.toISOString() };
  });
}

export async function markNoticesSeen(db: DbOrTx, userId: string, ids: number[], now = new Date()) {
  if (ids.length === 0) return;
  await db
    .update(notifications)
    .set({ seenAt: now })
    .where(and(eq(notifications.userId, userId), inArray(notifications.id, ids), isNull(notifications.seenAt)));
}
