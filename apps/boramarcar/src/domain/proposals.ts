import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { events, proposalVotes, proposals, type Proposal } from "@/db/schema";
import { hasStarted, localNow, toHHMM } from "@/lib/time";
import { fail } from "./errors";
import { publish } from "./live";
import { decideTimeProposal, pickWinner } from "./majority";
import { assertAttendee, assertNotStarted, attendeeIds, isUuid, lockEvent, notify } from "./shared";
import { dateSchema, parseOrFail, placeSchema, timeSchema } from "./validation";

export type ProposalInput =
  | { field: "time"; value: string }
  | { field: "place"; value: string }
  | { field: "date"; date: string; time?: string | null };

/*
 * Propostas de mudança (RF10 a RF13). Regras:
 * - só presentes propõem e votam; quem propõe já entra votando a favor (docs/adr/017);
 * - propor um valor que já tem proposta aberta não cria outra: vira voto a favor na existente;
 * - horário: voto a favor ou contra, em quantas propostas quiser, mas nunca os dois na mesma;
 *   mais de 50% dos presentes decide, e a aprovada encerra as outras de horário. Se mais de uma
 *   passar de 50% ao mesmo tempo, vence a com mais votos a favor e, no empate, o horário mais cedo;
 * - local e data: apoio em quantas quiser, só indicativo; o criador aceita ou recusa. A proposta de
 *   data pode trazer um horário novo junto; aceitar uma data encerra as outras de data e de horário
 *   abertas, que foram pensadas para o dia antigo (docs/adr/019);
 * - proposta aberta expira quando o rolê começa (calculado na leitura, docs/adr/008).
 */

async function lockProposal(tx: DbOrTx, proposalId: string, userId: string) {
  if (!isUuid(proposalId)) fail("proposal_not_found", "Proposta não encontrada.");
  const [proposal] = await tx.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1);
  if (!proposal) fail("proposal_not_found", "Proposta não encontrada.");
  const event = await lockEvent(tx, proposal.eventId, userId);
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
  for (const id of new Set(expired.map((p) => p.eventId))) await publish(db, { t: "event", id });
  return expired.length;
}

export async function createProposal(
  db: Db,
  userId: string,
  eventId: string,
  input: ProposalInput,
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const event = await lockEvent(tx, eventId, userId);
    assertNotStarted(event, now);
    const attendees = await assertAttendee(tx, eventId, userId);
    if (attendees.length < 2) {
      fail("sole_attendee", "Você é o único presente: altere direto, sem proposta.");
    }

    let values: { newDate: string | null; newTime: string | null; newPlace: string | null };
    if (input.field === "time") {
      const newTime = parseOrFail(timeSchema, input.value);
      if (newTime === toHHMM(event.arrivalTime)) fail("same_value", "Esse já é o horário do rolê.");
      if (hasStarted(event.date, newTime, now)) fail("in_the_past", "Esse horário já passou.");
      values = { newDate: null, newTime, newPlace: null };
    } else if (input.field === "place") {
      const newPlace = parseOrFail(placeSchema, input.value);
      if (samePlace(newPlace, event.place)) fail("same_value", "Esse já é o local do rolê.");
      values = { newDate: null, newTime: null, newPlace };
    } else {
      const newDate = parseOrFail(dateSchema, input.date);
      let newTime = input.time ? parseOrFail(timeSchema, input.time) : null;
      if (newTime === toHHMM(event.arrivalTime)) newTime = null; // mesmo horário: só a data muda
      if (newDate === event.date) {
        if (newTime === null) fail("same_value", "Essa já é a data do rolê.");
        fail("same_value", "A data é a mesma: para mudar só o horário, proponha pelo horário.");
      }
      if (hasStarted(newDate, newTime ?? event.arrivalTime, now)) fail("in_the_past", "Essa data e horário já passaram.");
      values = { newDate, newTime, newPlace: null };
    }

    // Já existe proposta aberta com esse valor? Conta o voto a favor nela em vez de abrir outra.
    const open = await tx
      .select()
      .from(proposals)
      .where(and(eq(proposals.eventId, eventId), eq(proposals.field, input.field), eq(proposals.status, "open")));
    const existing = open.find((p) => {
      if (input.field === "time") return toHHMM(p.newTime!) === values.newTime;
      if (input.field === "place") return samePlace(p.newPlace!, values.newPlace!);
      return p.newDate === values.newDate && (p.newTime ? toHHMM(p.newTime) : null) === values.newTime;
    });

    const proposal =
      existing ??
      (
        await tx
          .insert(proposals)
          .values({ eventId, field: input.field, proposedBy: userId, ...values, createdAt: now })
          .returning()
      )[0];

    // Quem propõe (ou repete uma proposta aberta) já vota a favor. Se tinha votado contra, vira a favor.
    await tx
      .insert(proposalVotes)
      .values({ proposalId: proposal.id, userId, vote: "for", createdAt: now })
      .onConflictDoUpdate({
        target: [proposalVotes.proposalId, proposalVotes.userId],
        set: { vote: "for", createdAt: now },
      });

    if (!existing) {
      await notify(
        tx,
        attendees.filter((id) => id !== userId),
        "proposal_opened",
        { eventId, proposalId: proposal.id },
      );
    }
    if (input.field === "time") await evaluateTimeProposals(tx, eventId, now);
    // Relê: o voto pode ter acabado de decidir a proposta.
    const [fresh] = await tx.select().from(proposals).where(eq(proposals.id, proposal.id));
    return { ...fresh, merged: Boolean(existing) };
  });
}

/** Locais iguais ignorando maiúsculas e espaços extras. */
function samePlace(a: string, b: string) {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  return norm(a) === norm(b);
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

  const decided = open.map((p) => {
    const c = byId.get(p.id);
    const votesFor = c?.votesFor ?? 0;
    let outcome = decideTimeProposal(votesFor, c?.votesAgainst ?? 0, attendees.length);
    // Um horário que passou enquanto a votação rolava não pode ser aplicado (o rolê viraria "passado").
    if (outcome === "accepted" && hasStarted(date, p.newTime!, now)) outcome = "rejected";
    return { ...p, votesFor, outcome };
  });

  const winner = pickWinner(decided.filter((p) => p.outcome === "accepted"));
  if (winner) {
    await tx.update(events).set({ arrivalTime: winner.newTime! }).where(eq(events.id, eventId));
    await tx.update(proposals).set({ status: "accepted", resolvedAt: now }).where(eq(proposals.id, winner.id));
    // Aprovar um horário encerra as outras propostas de horário abertas.
    await tx
      .update(proposals)
      .set({ status: "rejected", resolvedAt: now })
      .where(
        and(
          eq(proposals.eventId, eventId),
          eq(proposals.field, "time"),
          eq(proposals.status, "open"),
          ne(proposals.id, winner.id),
        ),
      );
    await notify(tx, attendees, "proposal_accepted", { eventId, proposalId: winner.id });
    return;
  }

  for (const p of decided) {
    if (p.outcome === "rejected") {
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
    const { proposal, event } = await lockProposal(tx, proposalId, userId);
    if (proposal.field !== "time") fail("wrong_field", "Essa proposta não é de horário.");
    assertOpen(proposal);
    assertNotStarted(event, now);
    await assertAttendee(tx, event.id, userId);

    if (vote === null) {
      await tx
        .delete(proposalVotes)
        .where(and(eq(proposalVotes.proposalId, proposalId), eq(proposalVotes.userId, userId)));
    } else {
      // Um voto por pessoa e proposta (chave primária): trocar de a favor para contra substitui o anterior.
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

/** Apoiar (ou deixar de apoiar) uma proposta de local ou de data. Só orienta: quem decide é o criador. */
export async function supportProposal(db: Db, userId: string, proposalId: string, support: boolean, now = new Date()) {
  return db.transaction(async (tx) => {
    const { proposal, event } = await lockProposal(tx, proposalId, userId);
    if (proposal.field === "time") fail("wrong_field", "Proposta de horário é por votação, não por apoio.");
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

/** O criador aceita ou recusa uma proposta de local ou de data. */
export async function decideProposal(db: Db, userId: string, proposalId: string, accept: boolean, now = new Date()) {
  return db.transaction(async (tx) => {
    const { proposal, event } = await lockProposal(tx, proposalId, userId);
    if (proposal.field === "time") fail("wrong_field", "Proposta de horário é decidida pela maioria.");
    assertOpen(proposal);
    assertNotStarted(event, now);
    if (event.creatorId !== userId) {
      fail("not_creator", proposal.field === "place" ? "Só quem criou o rolê decide o local." : "Só quem criou o rolê decide a data.");
    }

    const attendees = await attendeeIds(tx, event.id);
    const others = attendees.filter((id) => id !== userId);
    if (!accept) {
      await tx.update(proposals).set({ status: "rejected", resolvedAt: now }).where(eq(proposals.id, proposalId));
      await notify(tx, others, "proposal_rejected", { eventId: event.id, proposalId });
      return;
    }

    if (proposal.field === "place") {
      await tx.update(events).set({ place: proposal.newPlace! }).where(eq(events.id, event.id));
    } else {
      const arrivalTime = proposal.newTime ?? event.arrivalTime;
      if (hasStarted(proposal.newDate!, arrivalTime, now)) {
        fail("in_the_past", "Essa data e horário já passaram: recuse a proposta.");
      }
      await tx.update(events).set({ date: proposal.newDate!, arrivalTime }).where(eq(events.id, event.id));
    }
    await tx.update(proposals).set({ status: "accepted", resolvedAt: now }).where(eq(proposals.id, proposalId));
    // Aceitar encerra as outras do mesmo campo. Uma data nova também encerra as de horário,
    // porque foram pensadas para o dia antigo.
    const closes = proposal.field === "place" ? (["place"] as const) : (["date", "time"] as const);
    await tx
      .update(proposals)
      .set({ status: "rejected", resolvedAt: now })
      .where(
        and(
          eq(proposals.eventId, event.id),
          inArray(proposals.field, [...closes]),
          eq(proposals.status, "open"),
          ne(proposals.id, proposalId),
        ),
      );
    await notify(tx, others, "proposal_accepted", { eventId: event.id, proposalId });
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

