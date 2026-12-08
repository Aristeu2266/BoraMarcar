import { and, asc, between, eq, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { availabilities, events, users } from "@/db/schema";
import { localNow, toHHMM } from "@/lib/time";
import { fail } from "./errors";
import { publish } from "./live";
import { dateSchema, parseOrFail, timeSchema } from "./validation";

/* Calendário geral de disponibilidade (RF04, RF05). Não tem ligação direta com rolês. */

export async function setAvailability(
  db: DbOrTx,
  userId: string,
  input: { day: string; availableFrom: string | null },
  now = new Date(),
) {
  const day = parseOrFail(dateSchema, input.day);
  const availableFrom = input.availableFrom ? parseOrFail(timeSchema, input.availableFrom) : null;
  if (day < localNow(now).date) fail("in_the_past", "Esse dia já passou.");
  await db
    .insert(availabilities)
    .values({ userId, day, availableFrom })
    .onConflictDoUpdate({ target: [availabilities.userId, availabilities.day], set: { availableFrom } });
  await publish(db, { t: "calendar" });
}

export async function clearAvailability(db: DbOrTx, userId: string, dayInput: string) {
  const day = parseOrFail(dateSchema, dayInput);
  await db.delete(availabilities).where(and(eq(availabilities.userId, userId), eq(availabilities.day, day)));
  await publish(db, { t: "calendar" });
}

export interface DayAvailability {
  userId: string;
  displayName: string;
  avatarColor: string;
  /** "HH:MM" ou null para o dia todo */
  availableFrom: string | null;
}

/** Disponibilidades entre duas datas, agrupadas por dia; só contas aprovadas contam. */
export async function availabilityBetween(db: DbOrTx, from: string, to: string) {
  const rows = await db
    .select({
      day: availabilities.day,
      userId: users.id,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      availableFrom: availabilities.availableFrom,
    })
    .from(availabilities)
    .innerJoin(users, eq(users.id, availabilities.userId))
    .where(and(between(availabilities.day, from, to), eq(users.status, "approved"), eq(users.role, "member")))
    .orderBy(asc(availabilities.day), asc(availabilities.availableFrom), asc(users.displayName));

  const byDay = new Map<string, DayAvailability[]>();
  for (const r of rows) {
    const list = byDay.get(r.day) ?? [];
    list.push({
      userId: r.userId,
      displayName: r.displayName,
      avatarColor: r.avatarColor,
      availableFrom: r.availableFrom ? toHHMM(r.availableFrom) : null,
    });
    byDay.set(r.day, list);
  }
  return byDay;
}

/** Rolês entre duas datas, para marcar no calendário. */
export async function eventsBetween(db: DbOrTx, from: string, to: string) {
  return db
    .select({ id: events.id, title: events.title, date: events.date, arrivalTime: events.arrivalTime })
    .from(events)
    .where(and(between(events.date, from, to), isNull(events.deletedAt)))
    .orderBy(asc(events.date), asc(events.arrivalTime));
}

/** Quantos membros aprovados existem (base da escala de cor do calendário). */
export async function countMembers(db: DbOrTx): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.status, "approved"), eq(users.role, "member")));
  return row?.n ?? 0;
}
