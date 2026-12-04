import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { notifications, proposalVotes } from "@/db/schema";
import { DomainError } from "@/domain/errors";
import { createEvent, joinEvent, leaveEvent } from "@/domain/events";
import {
  createProposal,
  decidePlaceProposal,
  supportPlaceProposal,
  voteOnTimeProposal,
} from "@/domain/proposals";
import { eventDetail } from "@/domain/queries";
import { at, db, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const base = { title: "Bar", description: "", date: "2026-12-10", arrivalTime: "18:00", place: "Bar do Zé" };

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code);
}

/** Rolê com `n` presentes; o primeiro é o criador. */
async function eventWith(n: number) {
  const people = [];
  for (let i = 0; i < n; i++) people.push(await makeUser(`P${i}`));
  const event = await createEvent(db, people[0].id, base, NOW);
  for (let i = 1; i < n; i++) await joinEvent(db, people[i].id, event.id, at("2026-12-04", `12:0${i}`));
  return { event, people };
}

const detail = (eventId: string, viewerId: string) => eventDetail(db, eventId, viewerId, NOW);

beforeEach(resetDb);

describe("abrir proposta", () => {
  it("só presentes propõem, e com mais de uma pessoa", async () => {
    const { event, people } = await eventWith(1);
    const outsider = await makeUser();
    await expectCode(createProposal(db, people[0].id, event.id, { field: "time", value: "19:00" }, NOW), "sole_attendee");
    await joinEvent(db, outsider.id, event.id, NOW);
    const p = await createProposal(db, outsider.id, event.id, { field: "time", value: "19:00" }, NOW);
    expect(p.status).toBe("open");
    const stranger = await makeUser();
    await expectCode(createProposal(db, stranger.id, event.id, { field: "place", value: "X" }, NOW), "not_attendee");
  });

  it("avisa os outros presentes, não quem propôs", async () => {
    const { event, people } = await eventWith(3);
    await createProposal(db, people[1].id, event.id, { field: "place", value: "Praia" }, NOW);
    const rows = await db.select().from(notifications).where(eq(notifications.type, "proposal_opened"));
    expect(rows.map((r) => r.userId).sort()).toEqual([people[0].id, people[2].id].sort());
  });

  it("recusa valor igual ao atual", async () => {
    const { event, people } = await eventWith(2);
    await expectCode(createProposal(db, people[1].id, event.id, { field: "time", value: "18:00" }, NOW), "same_value");
  });

  it("quem propõe não vota automaticamente", async () => {
    const { event, people } = await eventWith(2);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "19:00" }, NOW);
    const votes = await db.select().from(proposalVotes).where(eq(proposalVotes.proposalId, p.id));
    expect(votes).toEqual([]);
  });
});

describe("votação de horário", () => {
  it("mais de 50% a favor muda o horário na hora", async () => {
    const { event, people } = await eventWith(3);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "20:00" }, NOW);
    await voteOnTimeProposal(db, people[1].id, p.id, "for", NOW);
    expect((await detail(event.id, people[0].id))?.arrivalTime).toBe("18:00");
    await voteOnTimeProposal(db, people[2].id, p.id, "for", NOW);
    const d = await detail(event.id, people[0].id);
    expect(d?.arrivalTime).toBe("20:00");
    expect(d?.closedProposals[0].status).toBe("accepted");
  });

  it("metade exata não decide", async () => {
    const { event, people } = await eventWith(4);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "20:00" }, NOW);
    await voteOnTimeProposal(db, people[0].id, p.id, "for", NOW);
    await voteOnTimeProposal(db, people[1].id, p.id, "for", NOW);
    await voteOnTimeProposal(db, people[2].id, p.id, "against", NOW);
    await voteOnTimeProposal(db, people[3].id, p.id, "against", NOW);
    expect((await detail(event.id, people[0].id))?.openProposals).toHaveLength(1);
  });

  it("mais de 50% contra rejeita", async () => {
    const { event, people } = await eventWith(3);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "20:00" }, NOW);
    await voteOnTimeProposal(db, people[0].id, p.id, "against", NOW);
    await voteOnTimeProposal(db, people[2].id, p.id, "against", NOW);
    const d = await detail(event.id, people[0].id);
    expect(d?.arrivalTime).toBe("18:00");
    expect(d?.closedProposals[0].status).toBe("rejected");
  });

  it("voto a favor é exclusivo: o anterior some, sem virar contra", async () => {
    const { event, people } = await eventWith(5);
    const a = await createProposal(db, people[1].id, event.id, { field: "time", value: "19:00" }, NOW);
    const b = await createProposal(db, people[2].id, event.id, { field: "time", value: "20:00" }, NOW);
    await voteOnTimeProposal(db, people[0].id, a.id, "for", NOW);
    await voteOnTimeProposal(db, people[0].id, b.id, "for", NOW);
    const votes = await db.select().from(proposalVotes).where(eq(proposalVotes.userId, people[0].id));
    expect(votes).toEqual([expect.objectContaining({ proposalId: b.id, vote: "for" })]);
  });

  it("dá para votar contra várias propostas ao mesmo tempo", async () => {
    const { event, people } = await eventWith(5);
    const a = await createProposal(db, people[1].id, event.id, { field: "time", value: "19:00" }, NOW);
    const b = await createProposal(db, people[2].id, event.id, { field: "time", value: "20:00" }, NOW);
    const c = await createProposal(db, people[3].id, event.id, { field: "time", value: "21:00" }, NOW);
    await voteOnTimeProposal(db, people[0].id, a.id, "against", NOW);
    await voteOnTimeProposal(db, people[0].id, b.id, "against", NOW);
    await voteOnTimeProposal(db, people[0].id, c.id, "for", NOW);
    const votes = await db.select().from(proposalVotes).where(eq(proposalVotes.userId, people[0].id));
    expect(votes).toHaveLength(3);
  });

  it("aprovar um horário encerra as outras propostas de horário", async () => {
    const { event, people } = await eventWith(3);
    const a = await createProposal(db, people[1].id, event.id, { field: "time", value: "19:00" }, NOW);
    const b = await createProposal(db, people[2].id, event.id, { field: "time", value: "20:00" }, NOW);
    const place = await createProposal(db, people[2].id, event.id, { field: "place", value: "Praia" }, NOW);
    await voteOnTimeProposal(db, people[0].id, a.id, "for", NOW);
    await voteOnTimeProposal(db, people[1].id, a.id, "for", NOW);
    const d = await detail(event.id, people[0].id);
    expect(d?.closedProposals.find((p) => p.id === b.id)?.status).toBe("rejected");
    expect(d?.openProposals.map((p) => p.id)).toEqual([place.id]);
  });

  it("tirar o voto funciona", async () => {
    const { event, people } = await eventWith(3);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "19:00" }, NOW);
    await voteOnTimeProposal(db, people[0].id, p.id, "for", NOW);
    await voteOnTimeProposal(db, people[0].id, p.id, null, NOW);
    expect((await detail(event.id, people[0].id))?.openProposals[0].votesFor).toEqual([]);
  });

  it("quem não está presente não vota", async () => {
    const { event, people } = await eventWith(2);
    const outsider = await makeUser();
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "19:00" }, NOW);
    await expectCode(voteOnTimeProposal(db, outsider.id, p.id, "for", NOW), "not_attendee");
  });

  it("quando alguém sai, os votos dele somem e a maioria é recontada", async () => {
    const { event, people } = await eventWith(4);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "21:00" }, NOW);
    await voteOnTimeProposal(db, people[0].id, p.id, "for", NOW);
    await voteOnTimeProposal(db, people[1].id, p.id, "for", NOW);
    await voteOnTimeProposal(db, people[3].id, p.id, "against", NOW);
    // 2 de 4: não decide. A pessoa 3 (contra) sai: 2 de 3 a favor, aprova.
    await leaveEvent(db, people[3].id, event.id, {}, NOW);
    const d = await detail(event.id, people[0].id);
    expect(d?.arrivalTime).toBe("21:00");
    const leftover = await db
      .select()
      .from(proposalVotes)
      .where(and(eq(proposalVotes.userId, people[3].id), eq(proposalVotes.proposalId, p.id)));
    expect(leftover).toEqual([]);
  });

  it("proposta sem decisão expira quando o rolê começa e avisa quem propôs", async () => {
    const { event, people } = await eventWith(2);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "19:00" }, NOW);
    const later = at("2026-12-10", "18:00");
    const d = await eventDetail(db, event.id, people[0].id, later);
    expect(d?.closedProposals[0]).toMatchObject({ id: p.id, status: "expired" });
    const notes = await db.select().from(notifications).where(eq(notifications.type, "proposal_expired"));
    expect(notes.map((n) => n.userId)).toEqual([people[1].id]);
    await expectCode(voteOnTimeProposal(db, people[0].id, p.id, "for", later), "proposal_closed");
  });
});

describe("propostas de local", () => {
  it("apoio em várias, e o criador decide", async () => {
    const { event, people } = await eventWith(3);
    const a = await createProposal(db, people[1].id, event.id, { field: "place", value: "Praia" }, NOW);
    const b = await createProposal(db, people[2].id, event.id, { field: "place", value: "Sítio" }, NOW);
    await supportPlaceProposal(db, people[1].id, a.id, true, NOW);
    await supportPlaceProposal(db, people[1].id, b.id, true, NOW);
    await supportPlaceProposal(db, people[2].id, a.id, true, NOW);
    let d = await detail(event.id, people[0].id);
    expect(d?.openProposals.find((p) => p.id === a.id)?.votesFor).toHaveLength(2);
    expect(d?.openProposals.find((p) => p.id === b.id)?.votesFor).toHaveLength(1);
    // Apoios não decidem sozinhos.
    expect(d?.place).toBe("Bar do Zé");

    await expectCode(decidePlaceProposal(db, people[1].id, a.id, true, NOW), "not_creator");
    await decidePlaceProposal(db, people[0].id, a.id, true, NOW);
    d = await detail(event.id, people[0].id);
    expect(d?.place).toBe("Praia");
    expect(d?.openProposals).toEqual([]);
    expect(d?.closedProposals.find((p) => p.id === b.id)?.status).toBe("rejected");
  });

  it("criador pode recusar", async () => {
    const { event, people } = await eventWith(2);
    const a = await createProposal(db, people[1].id, event.id, { field: "place", value: "Praia" }, NOW);
    await decidePlaceProposal(db, people[0].id, a.id, false, NOW);
    const d = await detail(event.id, people[0].id);
    expect(d?.place).toBe("Bar do Zé");
    expect(d?.closedProposals[0].status).toBe("rejected");
  });

  it("tirar o apoio", async () => {
    const { event, people } = await eventWith(2);
    const a = await createProposal(db, people[1].id, event.id, { field: "place", value: "Praia" }, NOW);
    await supportPlaceProposal(db, people[0].id, a.id, true, NOW);
    await supportPlaceProposal(db, people[0].id, a.id, false, NOW);
    expect((await detail(event.id, people[0].id))?.openProposals[0].votesFor).toEqual([]);
  });

  it("novo criador herda a decisão do local", async () => {
    const { event, people } = await eventWith(3);
    const a = await createProposal(db, people[2].id, event.id, { field: "place", value: "Praia" }, NOW);
    await leaveEvent(db, people[0].id, event.id, {}, NOW);
    await decidePlaceProposal(db, people[1].id, a.id, true, NOW);
    expect((await detail(event.id, people[1].id))?.place).toBe("Praia");
  });
});

describe("concorrência", () => {
  it("votos simultâneos são contados certo (trava no rolê)", async () => {
    const { event, people } = await eventWith(5);
    const p = await createProposal(db, people[1].id, event.id, { field: "time", value: "22:00" }, NOW);
    await Promise.all(people.map((person) => voteOnTimeProposal(db, person.id, p.id, "for", NOW).catch((e) => e)));
    const d = await detail(event.id, people[0].id);
    expect(d?.arrivalTime).toBe("22:00");
    const accepted = await db.select().from(notifications).where(eq(notifications.type, "proposal_accepted"));
    expect(accepted).toHaveLength(5); // um aviso por presente, uma vez só
  });
});

describe("horário que já passou", () => {
  it("não dá para propor um horário que já passou", async () => {
    const people = [await makeUser(), await makeUser()];
    const today = await createEvent(db, people[0].id, { ...base, date: "2026-12-04", arrivalTime: "22:00" }, NOW);
    await joinEvent(db, people[1].id, today.id, NOW);
    await expectCode(createProposal(db, people[1].id, today.id, { field: "time", value: "11:00" }, NOW), "in_the_past");
  });

  it("proposta aprovada depois que o horário passou é recusada, não aplicada", async () => {
    const people = [await makeUser(), await makeUser(), await makeUser()];
    const today = await createEvent(db, people[0].id, { ...base, date: "2026-12-04", arrivalTime: "22:00" }, NOW);
    for (const p of people.slice(1)) await joinEvent(db, p.id, today.id, NOW);
    const p = await createProposal(db, people[1].id, today.id, { field: "time", value: "13:00" }, NOW);
    const later = at("2026-12-04", "14:00");
    await voteOnTimeProposal(db, people[0].id, p.id, "for", later);
    await voteOnTimeProposal(db, people[1].id, p.id, "for", later);
    const d = await eventDetail(db, today.id, people[0].id, later);
    expect(d?.arrivalTime).toBe("22:00");
    expect(d?.closedProposals[0].status).toBe("rejected");
  });
});
