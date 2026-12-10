import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { attendances, events, groupMembers } from "@/db/schema";
import { hasStarted, toHHMM } from "@/lib/time";
import { fail } from "./errors";
import { assertCanCreateEvent } from "./groups";
import { publish } from "./live";
import { evaluateTimeProposals, removeVotesOfLeaver } from "./proposals";
import { assertNotStarted, attendeeIds, lockEvent, notify } from "./shared";
import {
  dateSchema,
  eventDescriptionSchema,
  eventTitleSchema,
  parseOrFail,
  placeSchema,
  timeSchema,
} from "./validation";

/* Rolês: criar, editar, marcar e desmarcar presença (RF06 a RF09, RF14, RF16). */

export interface NewEventInput {
  /** Grupo do rolê, obrigatório: só os membros dele veem o rolê (docs/adr/026). */
  groupId: string;
  title: string;
  description: string;
  date: string;
  arrivalTime: string;
  place: string;
}

export async function createEvent(db: Db, userId: string, input: NewEventInput, now = new Date()) {
  const values = {
    title: parseOrFail(eventTitleSchema, input.title),
    description: parseOrFail(eventDescriptionSchema, input.description ?? ""),
    date: parseOrFail(dateSchema, input.date),
    arrivalTime: parseOrFail(timeSchema, input.arrivalTime),
    place: parseOrFail(placeSchema, input.place),
  };
  if (hasStarted(values.date, values.arrivalTime, now)) {
    fail("in_the_past", "Escolha uma data e horário que ainda não passaram.");
  }
  return db.transaction(async (tx) => {
    await assertCanCreateEvent(tx, input.groupId, userId);
    const [event] = await tx
      .insert(events)
      .values({ ...values, groupId: input.groupId, creatorId: userId, createdAt: now })
      .returning();
    // O criador entra com presença marcada.
    await tx.insert(attendances).values({ eventId: event.id, userId, joinedAt: now });
    // "Rolê novo" no sino dos outros membros do grupo (docs/adr/030).
    const members = await tx.select({ id: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, input.groupId));
    await notify(
      tx,
      members.map((m) => m.id).filter((id) => id !== userId),
      "event_created",
      { eventId: event.id, groupId: input.groupId, actorId: userId, at: now },
    );
    await publish(tx, { t: "event", id: event.id });
    return event;
  });
}

/** Nome e descrição: só o criador, sem votação (RF08). */
export async function updateEventDetails(
  db: Db,
  userId: string,
  eventId: string,
  input: { title: string; description: string },
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const event = await lockEvent(tx, eventId, userId);
    assertNotStarted(event, now);
    if (event.creatorId !== userId) fail("not_creator", "Só quem criou o rolê muda o nome e a descrição.");
    await tx
      .update(events)
      .set({
        title: parseOrFail(eventTitleSchema, input.title),
        description: parseOrFail(eventDescriptionSchema, input.description ?? ""),
      })
      .where(eq(events.id, eventId));
  });
}

/** Horário e local direto, sem votação: só quando o criador é o único presente (RF09). */
export async function changeEventDirectly(
  db: Db,
  userId: string,
  eventId: string,
  input: { date?: string; arrivalTime?: string; place?: string },
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const event = await lockEvent(tx, eventId, userId);
    assertNotStarted(event, now);
    if (event.creatorId !== userId) fail("not_creator", "Só quem criou o rolê pode alterar direto.");
    const attendees = await attendeeIds(tx, eventId);
    if (attendees.length > 1) fail("needs_vote", "Já tem mais gente no rolê: abra uma proposta.");

    const patch: { date?: string; arrivalTime?: string; place?: string } = {};
    const date = input.date !== undefined ? parseOrFail(dateSchema, input.date) : event.date;
    const arrivalTime = input.arrivalTime !== undefined ? parseOrFail(timeSchema, input.arrivalTime) : toHHMM(event.arrivalTime);
    if (date !== event.date || arrivalTime !== toHHMM(event.arrivalTime)) {
      if (hasStarted(date, arrivalTime, now)) fail("in_the_past", "Essa data e horário já passaram.");
      if (date !== event.date) patch.date = date;
      if (arrivalTime !== toHHMM(event.arrivalTime)) patch.arrivalTime = arrivalTime;
    }
    if (input.place !== undefined) {
      const place = parseOrFail(placeSchema, input.place);
      if (place !== event.place) patch.place = place;
    }
    if (Object.keys(patch).length > 0) await tx.update(events).set(patch).where(eq(events.id, eventId));
  });
}

export async function joinEvent(db: Db, userId: string, eventId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const event = await lockEvent(tx, eventId, userId);
    assertNotStarted(event, now);
    await tx.insert(attendances).values({ eventId, userId, joinedAt: now }).onConflictDoNothing();
  });
}

export type LeaveOutcome = { outcome: "left" } | { outcome: "transferred"; newCreatorId: string } | { outcome: "deleted" };

/**
 * Desmarcar presença (RF14):
 * - quem não é criador só sai, e os votos dele nas propostas abertas somem;
 * - criador com outros presentes passa o posto para quem chegou primeiro;
 * - criador sozinho precisa confirmar, e o rolê é apagado ("num rolê sem gente, não tem rolê").
 */
export async function leaveEvent(
  db: Db,
  userId: string,
  eventId: string,
  options: { confirmDelete?: boolean } = {},
  now = new Date(),
): Promise<LeaveOutcome> {
  return db.transaction(async (tx) => {
    const event = await lockEvent(tx, eventId, userId);
    assertNotStarted(event, now);
    const attendees = await attendeeIds(tx, eventId);
    if (!attendees.includes(userId)) fail("not_attendee", "Você não está nesse rolê.");

    const others = attendees.filter((id) => id !== userId);
    if (event.creatorId === userId && others.length === 0) {
      if (!options.confirmDelete) {
        fail("confirm_delete_required", "Num rolê sem gente, não tem rolê. Se você sair, o rolê será apagado.");
      }
      await tx.update(events).set({ deletedAt: now }).where(eq(events.id, eventId));
      await tx.delete(attendances).where(eq(attendances.eventId, eventId));
      return { outcome: "deleted" };
    }

    await tx.delete(attendances).where(and(eq(attendances.eventId, eventId), eq(attendances.userId, userId)));
    await removeVotesOfLeaver(tx, eventId, userId);

    let result: LeaveOutcome = { outcome: "left" };
    if (event.creatorId === userId) {
      const newCreatorId = others[0]; // presente mais antigo
      await tx.update(events).set({ creatorId: newCreatorId }).where(eq(events.id, eventId));
      await notify(tx, [newCreatorId], "creator_transferred", { eventId });
      result = { outcome: "transferred", newCreatorId };
    }
    // Com menos presentes, uma proposta de horário pode ter passado de 50%.
    await evaluateTimeProposals(tx, eventId, now);
    return result;
  });
}

export function isPast(event: { date: string; arrivalTime: string }, now = new Date()) {
  return hasStarted(event.date, event.arrivalTime, now);
}

