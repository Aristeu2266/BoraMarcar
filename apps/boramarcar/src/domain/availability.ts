import { and, asc, between, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { availabilities, availabilityGroups, events, groupMembers, groups, users } from "@/db/schema";
import { localNow, toHHMM } from "@/lib/time";
import { fail } from "./errors";
import { myGroupIds } from "./groups";
import { isUuid } from "./shared";
import { publish } from "./live";
import { dateSchema, parseOrFail, timeSchema } from "./validation";

/*
 * Calendário de disponibilidade (RF04, RF05). Não tem ligação direta com rolês.
 * O calendário junta os grupos como as agendas do Google Calendar (docs/adr/028): cada pessoa
 * liga e desliga os seus grupos, e cada dia livre diz para quais grupos vale ("Visível para").
 * Vejo a disponibilidade de alguém quando dividimos um grupo ligado no meu calendário e ela
 * deixou o dia visível para esse grupo (ou para "Todos").
 */

/** Grupos ativos de que faço parte e que estão ligados no meu calendário. */
function myVisibleGroupIds(db: DbOrTx, viewerId: string) {
  return db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, viewerId), eq(groupMembers.visibleInCalendar, true), isNull(groups.deletedAt)));
}

/** "Visível para": "all" (Todos, inclusive grupos futuros) ou a lista de grupos marcados. */
export type VisibleTo = "all" | string[];

export async function setAvailability(
  db: DbOrTx,
  userId: string,
  input: { day: string; availableFrom: string | null; visibleTo?: VisibleTo },
  now = new Date(),
) {
  const day = parseOrFail(dateSchema, input.day);
  const availableFrom = input.availableFrom ? parseOrFail(timeSchema, input.availableFrom) : null;
  if (day < localNow(now).date) fail("in_the_past", "Esse dia já passou.");
  const visibleTo = input.visibleTo ?? "all";
  const allGroups = visibleTo === "all";
  const groupIds = allGroups ? [] : [...new Set(visibleTo)];
  if (!allGroups && groupIds.length === 0) fail("visible_to_required", "Escolha pelo menos um grupo em “Visível para”.");

  await db.transaction(async (tx) => {
    if (!allGroups) {
      const mine = new Set((await myGroupIds(tx, userId)).map((g) => g.id));
      if (!groupIds.every((id) => isUuid(id) && mine.has(id))) fail("group_not_found", "Grupo não encontrado.");
    }
    await tx
      .insert(availabilities)
      .values({ userId, day, availableFrom, allGroups })
      .onConflictDoUpdate({ target: [availabilities.userId, availabilities.day], set: { availableFrom, allGroups } });
    await tx.delete(availabilityGroups).where(and(eq(availabilityGroups.userId, userId), eq(availabilityGroups.day, day)));
    if (groupIds.length > 0) {
      await tx.insert(availabilityGroups).values(groupIds.map((groupId) => ({ userId, day, groupId })));
    }
    await publish(tx, { t: "calendar" });
  });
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
  /**
   * Para os outros: os grupos ligados no meu calendário em que vejo a pessoa nesse dia.
   * Para mim: null quando marquei "Todos", senão os grupos que escolhi.
   */
  groupIds: string[] | null;
}

/**
 * Disponibilidades entre duas datas, agrupadas por dia: a minha e as que vejo pelos grupos ligados.
 * Só contas ativas contam.
 */
export async function availabilityBetween(db: DbOrTx, from: string, to: string, viewerId: string) {
  // Grupos ligados no meu calendário em que a pessoa está e para os quais o dia está visível.
  const sharedGroups = sql<string[]>`array(
    select gv.group_id
    from ${groupMembers} gv
    join ${groups} g on g.id = gv.group_id and g.deleted_at is null
    join ${groupMembers} gp on gp.group_id = gv.group_id and gp.user_id = ${availabilities.userId}
    where gv.user_id = ${viewerId}
      and gv.visible_in_calendar
      and (${availabilities.allGroups} or exists (
        select 1 from ${availabilityGroups} ag
        where ag.user_id = ${availabilities.userId} and ag.day = ${availabilities.day} and ag.group_id = gv.group_id
      ))
    order by lower(g.name), g.id
  )`;
  const chosenGroups = sql<string[]>`array(
    select ag.group_id from ${availabilityGroups} ag
    join ${groups} g on g.id = ag.group_id and g.deleted_at is null
    where ag.user_id = ${availabilities.userId} and ag.day = ${availabilities.day}
    order by lower(g.name), g.id
  )`;
  const rows = await db
    .select({
      day: availabilities.day,
      userId: users.id,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      availableFrom: availabilities.availableFrom,
      allGroups: availabilities.allGroups,
      sharedGroups,
      chosenGroups,
    })
    .from(availabilities)
    .innerJoin(users, eq(users.id, availabilities.userId))
    .where(and(between(availabilities.day, from, to), eq(users.status, "approved"), eq(users.role, "member")))
    .orderBy(asc(availabilities.day), asc(availabilities.availableFrom), asc(users.displayName));

  const byDay = new Map<string, DayAvailability[]>();
  for (const r of rows) {
    const me = r.userId === viewerId;
    if (!me && r.sharedGroups.length === 0) continue;
    const list = byDay.get(r.day) ?? [];
    list.push({
      userId: r.userId,
      displayName: r.displayName,
      avatarColor: r.avatarColor,
      availableFrom: r.availableFrom ? toHHMM(r.availableFrom) : null,
      groupIds: me ? (r.allGroups ? null : r.chosenGroups) : r.sharedGroups,
    });
    byDay.set(r.day, list);
  }
  return byDay;
}

/** Rolês dos grupos ligados no meu calendário entre duas datas, para marcar no calendário. */
export async function eventsBetween(db: DbOrTx, from: string, to: string, viewerId: string) {
  return db
    .select({ id: events.id, title: events.title, date: events.date, arrivalTime: events.arrivalTime, groupId: events.groupId })
    .from(events)
    .where(
      and(between(events.date, from, to), isNull(events.deletedAt), inArray(events.groupId, myVisibleGroupIds(db, viewerId))),
    )
    .orderBy(asc(events.date), asc(events.arrivalTime));
}

/**
 * Quantas pessoas ativas dividem comigo um grupo ligado no calendário, eu incluído (base da escala
 * de cor do calendário). Quem está em dois grupos ligados conta uma vez.
 */
export async function countMembers(db: DbOrTx, viewerId: string): Promise<number> {
  const inVisibleGroups = db
    .selectDistinct({ id: groupMembers.userId })
    .from(groupMembers)
    .where(inArray(groupMembers.groupId, myVisibleGroupIds(db, viewerId)));
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(
      and(eq(users.status, "approved"), eq(users.role, "member"), or(eq(users.id, viewerId), inArray(users.id, inVisibleGroups))),
    );
  return row?.n ?? 0;
}
