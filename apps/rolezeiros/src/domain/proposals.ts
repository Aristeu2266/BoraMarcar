import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { events, proposalVotes, proposals, type Proposal } from "@/db/schema";
import { hasStarted, localNow, toHHMM } from "@/lib/time";
import { fail } from "./errors";
import { decideTimeProposal } from "./majority";
import { assertAttendee, assertNotStarted, attendeeIds, isUuid, lockEvent, notify } from "./shared";
import { parseOrFail, placeSchema, timeSchema } from "./validation";

/*
 * Propostas de mudança (RF10 a RF13). Regras:
 * - só presentes propõem e votam; quem propõe não vota automaticamente;
 * - horário: voto a favor ou contra; contra vale em quantas quiser, a favor só em uma
 *   por vez (votar a favor de outra retira o voto a favor anterior, sem virar contra);
 *   mais de 50% dos presentes decide, e a aprovada encerra as outras de horário;
 * - local: apoio em quantas quiser, só indicativo; o criador aceita ou recusa;
 * - proposta aberta expira quando o rolê começa (calculado na leitura, docs/adr/008).
 */

async function lockProposal(tx: DbOrTx, proposalId: string) {
  if (!isUuid(proposalId)) fail("proposal_not_found", "Proposta não encontrada.");
  const [proposal] = await tx.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1);
  if (!proposal) fail("proposal_not_found", "Proposta não encontrada.");
  const event = await lockEvent(tx, proposal.eventId);
  // Relê a proposta depois de travar o rolê: o status pode ter mudado na fila.
  const [fresh] = await tx.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1);
  return { proposal: fresh, event };
}

function assertOpen(proposal: Proposal) {
  if (proposal.status !== "open") fail("proposal_closed", "Essa proposta já foi encerrada.");
}

/**
 * Marca como expiradas as propostas abertas de rolês que já começaram e avisa quem propôs.
 * Roda no começo das leituras e escritas, então não precisa de cron.
 */
export async function expireDueProposals(db: DbOrTx, now = new Date(), eventId?: string) {
  const local = localNow(now);
  const started = sql`(${events.date} < ${local.date} or (${events.date} = ${local.date} and ${events.arrivalTime} <= ${local.time}))`;
  const expired = await db
    .update(proposals)
    .set({ status: "expired", resolvedAt: now })
    .from(events)
    .where(
      and(
        eq(proposals.eventId, events.id),
        eq(proposals.status, "open"),
        started,
        eventId ? eq(proposals.eventId, eventId) : undefined,
      ),
    )
    .returning({ id: proposals.id, eventId: proposals.eventId, proposedBy: proposals.proposedBy });
  for (const p of expired) {
    await notify(db, [p.proposedBy], "proposal_expired", { eventId: p.eventId, proposalId: p.id });
  }
  return expired.length;
}

export async function createProposal(
  db: Db,
  userId: string,
  eventId: string,
  input: { field: "time"; value: string } | { field: "place"; value: string },
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const event = await lockEvent(tx, eventId);
    assertNotStarted(event, now);
    const attendees = await assertAttendee(tx, eventId, userId);
    if (attendees.length < 2) {
      fail("sole_attendee", "Você é o único presente: altere direto, sem proposta.");
    }

    let values: { newTime: string | null; newPlace: string | null };
    if (input.field === "time") {
      const newTime = parseOrFail(timeSchema, input.value);
      if (newTime === toHHMM(event.arrivalTime)) fail("same_value", "Esse já é o horário do rolê.");
      if (hasStarted(event.date, newTime, now)) fail("in_the_past", "Esse horário já passou.");
      values = { newTime, newPlace: null };
    } else {
      const newPlace = parseOrFail(placeSchema, input.value);
      if (newPlace === event.place) fail("same_value", "Esse já é o local do rolê.");
      values = { newTime: null, newPlace };
    }

    const [proposal] = await tx
      .insert(proposals)
      .values({ eventId, field: input.field, proposedBy: userId, ...values, createdAt: now })
      .returning();
    await notify(
      tx,
      attendees.filter((id) => id !== userId),
      "proposal_opened",
      { eventId, proposalId: proposal.id },
    );
    return proposal;
  });
}

/**
 * Recalcula todas as propostas de horário abertas do rolê sobre os presentes atuais.
 * Chamado depois de cada voto e sempre que alguém sai do rolê (o denominador muda).
 */
export async function evaluateTimeProposals(tx: DbOrTx, eventId: string, now = new Date()) {
  const attendees = await attendeeIds(tx, eventId);
  const open = await tx
    .select({ id: proposals.id, newTime: proposals.newTime })
    .from(proposals)
    .where(and(eq(proposals.eventId, eventId), eq(proposals.field, "time"), eq(proposals.status, "open")));
  if (open.length === 0 || attendees.length === 0) return;

  const counts = await tx
    .select({
      proposalId: proposalVotes.proposalId,
      votesFor: sql<number>`count(*) filter (where ${proposalVotes.vote} = 'for')::int`,
      votesAgainst: sql<number>`count(*) filter (where ${proposalVotes.vote} = 'against')::int`,
    })
    .from(proposalVotes)
    .where(and(inArray(proposalVotes.proposalId, open.map((p) => p.id)), inArray(proposalVotes.userId, attendees)))
    .groupBy(proposalVotes.proposalId);
  const byId = new Map(counts.map((c) => [c.proposalId, c]));

  const [{ date }] = await tx.select({ date: events.date }).from(events).where(eq(events.id, eventId));

  for (const p of open) {
    const c = byId.get(p.id);
    let outcome = decideTimeProposal(c?.votesFor ?? 0, c?.votesAgainst ?? 0, attendees.length);
    // Um horário que passou enquanto a votação rolava não pode ser aplicado (o rolê viraria "passado").
    if (outcome === "accepted" && hasStarted(date, p.newTime!, now)) outcome = "rejected";
    if (outcome === "accepted") {
      await tx.update(events).set({ arrivalTime: p.newTime! }).where(eq(events.id, eventId));
      await tx.update(proposals).set({ status: "accepted", resolvedAt: now }).where(eq(proposals.id, p.id));
      // Aprovar um horário encerra as outras propostas de horário abertas.
      await tx
        .update(proposals)
        .set({ status: "rejected", resolvedAt: now })
        .where(
          and(
            eq(proposals.eventId, eventId),
            eq(proposals.field, "time"),
            eq(proposals.status, "open"),
            ne(proposals.id, p.id),
          ),
        );
      await notify(tx, attendees, "proposal_accepted", { eventId, proposalId: p.id });
      return; // só um voto a favor por pessoa: no máximo uma proposta passa de 50%
    }
    if (outcome === "rejected") {
      await tx.update(proposals).set({ status: "rejected", resolvedAt: now }).where(eq(proposals.id, p.id));
      await notify(tx, attendees, "proposal_rejected", { eventId, proposalId: p.id });
    }
  }
}

export async function voteOnTimeProposal(
  db: Db,
  userId: string,
  proposalId: string,
  vote: "for" | "against" | null,
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const { proposal, event } = await lockProposal(tx, proposalId);
    if (proposal.field !== "time") fail("wrong_field", "Essa proposta não é de horário.");
    assertOpen(proposal);
    assertNotStarted(event, now);
    await assertAttendee(tx, event.id, userId);

    if (vote === null) {
      await tx
        .delete(proposalVotes)
        .where(and(eq(proposalVotes.proposalId, proposalId), eq(proposalVotes.userId, userId)));
    } else {
      if (vote === "for") {
        // Voto a favor é exclusivo: retira o "a favor" da pessoa nas outras propostas
        // de horário abertas deste rolê (o voto some, não vira "contra").
        const others = tx
          .select({ id: proposals.id })
          .from(proposals)
          .where(
            and(
              eq(proposals.eventId, event.id),
              eq(proposals.field, "time"),
              eq(proposals.status, "open"),
              ne(proposals.id, proposalId),
            ),
          );
        await tx
          .delete(proposalVotes)
          .where(
            and(
              eq(proposalVotes.userId, userId),
              eq(proposalVotes.vote, "for"),
              inArray(proposalVotes.proposalId, others),
            ),
          );
      }
      await tx
        .insert(proposalVotes)
        .values({ proposalId, userId, vote, createdAt: now })
        .onConflictDoUpdate({
          target: [proposalVotes.proposalId, proposalVotes.userId],
          set: { vote, createdAt: now },
        });
    }
    await evaluateTimeProposals(tx, event.id, now);
  });
}

export async function supportPlaceProposal(db: Db, userId: string, proposalId: string, support: boolean, now = new Date()) {
  return db.transaction(async (tx) => {
    const { proposal, event } = await lockProposal(tx, proposalId);
    if (proposal.field !== "place") fail("wrong_field", "Essa proposta não é de local.");
    assertOpen(proposal);
    assertNotStarted(event, now);
    await assertAttendee(tx, event.id, userId);
    if (support) {
      await tx
        .insert(proposalVotes)
        .values({ proposalId, userId, vote: "for", createdAt: now })
        .onConflictDoNothing();
    } else {
      await tx
        .delete(proposalVotes)
        .where(and(eq(proposalVotes.proposalId, proposalId), eq(proposalVotes.userId, userId)));
    }
  });
}

export async function decidePlaceProposal(db: Db, userId: string, proposalId: string, accept: boolean, now = new Date()) {
  return db.transaction(async (tx) => {
    const { proposal, event } = await lockProposal(tx, proposalId);
    if (proposal.field !== "place") fail("wrong_field", "Essa proposta não é de local.");
    assertOpen(proposal);
    assertNotStarted(event, now);
    if (event.creatorId !== userId) fail("not_creator", "Só quem criou o rolê decide o local.");

    const attendees = await attendeeIds(tx, event.id);
    const others = attendees.filter((id) => id !== userId);
    if (accept) {
      await tx.update(events).set({ place: proposal.newPlace! }).where(eq(events.id, event.id));
      await tx.update(proposals).set({ status: "accepted", resolvedAt: now }).where(eq(proposals.id, proposalId));
      // Aceitar um local encerra as outras propostas de local abertas.
      await tx
        .update(proposals)
        .set({ status: "rejected", resolvedAt: now })
        .where(
          and(
            eq(proposals.eventId, event.id),
            eq(proposals.field, "place"),
            eq(proposals.status, "open"),
            ne(proposals.id, proposalId),
          ),
        );
      await notify(tx, others, "proposal_accepted", { eventId: event.id, proposalId });
    } else {
      await tx.update(proposals).set({ status: "rejected", resolvedAt: now }).where(eq(proposals.id, proposalId));
      await notify(tx, others, "proposal_rejected", { eventId: event.id, proposalId });
    }
  });
}

/** Apaga os votos de quem saiu do rolê nas propostas ainda abertas. */
export async function removeVotesOfLeaver(tx: DbOrTx, eventId: string, userId: string) {
  const openIds = tx
    .select({ id: proposals.id })
    .from(proposals)
    .where(and(eq(proposals.eventId, eventId), eq(proposals.status, "open")));
  await tx.delete(proposalVotes).where(and(eq(proposalVotes.userId, userId), inArray(proposalVotes.proposalId, openIds)));
}

