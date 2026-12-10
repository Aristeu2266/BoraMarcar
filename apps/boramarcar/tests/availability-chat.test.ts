import { beforeEach, describe, expect, it } from "vitest";
import { availabilityBetween, clearAvailability, eventsBetween, setAvailability } from "@/domain/availability";
import { listComments, postComment } from "@/domain/comments";
import { DomainError } from "@/domain/errors";
import { leaveEvent } from "@/domain/events";
import { listNotifications, markAllSeen } from "@/domain/notifications";
import { joinEvent } from "@/domain/events";
import { createProposal } from "@/domain/proposals";
import { at, createEvent, db, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");

beforeEach(resetDb);

describe("disponibilidade", () => {
  it("marca o dia todo ou a partir de um horário, e conta por dia", async () => {
    const [ana, bia, desativado] = [await makeUser("Ana"), await makeUser("Bia"), await makeUser("Zé", "disabled")];
    await setAvailability(db, ana.id, { day: "2026-12-12", availableFrom: null }, NOW);
    await setAvailability(db, bia.id, { day: "2026-12-12", availableFrom: "19:30" }, NOW);
    await setAvailability(db, desativado.id, { day: "2026-12-12", availableFrom: null }, NOW);
    await setAvailability(db, bia.id, { day: "2026-12-13", availableFrom: null }, NOW);
    const map = await availabilityBetween(db, "2026-12-01", "2026-12-31", ana.id);
    expect(map.get("2026-12-12")?.map((d) => [d.displayName, d.availableFrom])).toEqual([
      ["Bia", "19:30"],
      ["Ana", null],
    ]);
    expect(map.get("2026-12-13")).toHaveLength(1);
  });

  it("remarcar troca o horário; desmarcar remove", async () => {
    const ana = await makeUser();
    await setAvailability(db, ana.id, { day: "2026-12-12", availableFrom: "18:00" }, NOW);
    await setAvailability(db, ana.id, { day: "2026-12-12", availableFrom: null }, NOW);
    expect((await availabilityBetween(db, "2026-12-12", "2026-12-12", ana.id)).get("2026-12-12")?.[0].availableFrom).toBeNull();
    await clearAvailability(db, ana.id, "2026-12-12");
    expect((await availabilityBetween(db, "2026-12-12", "2026-12-12", ana.id)).size).toBe(0);
  });

  it("não marca dia que já passou", async () => {
    const ana = await makeUser();
    await expect(setAvailability(db, ana.id, { day: "2026-12-03", availableFrom: null }, NOW)).rejects.toBeInstanceOf(DomainError);
  });

  it("rolês aparecem no intervalo, menos os apagados", async () => {
    const ana = await makeUser();
    const base = { title: "A", description: "", arrivalTime: "18:00", place: "X" };
    const a = await createEvent(db, ana.id, { ...base, date: "2026-12-10" }, NOW);
    const b = await createEvent(db, ana.id, { ...base, date: "2026-12-11" }, NOW);
    await leaveEvent(db, ana.id, b.id, { confirmDelete: true }, NOW);
    expect((await eventsBetween(db, "2026-12-01", "2026-12-31", ana.id)).map((e) => e.id)).toEqual([a.id]);
  });
});

describe("chat", () => {
  it("qualquer membro escreve, inclusive em rolê passado; consulta incremental por id", async () => {
    const [ana, bia] = [await makeUser("Ana"), await makeUser("Bia")];
    const event = await createEvent(db, ana.id, { title: "A", description: "", date: "2026-12-10", arrivalTime: "18:00", place: "X" }, NOW);
    const m1 = await postComment(db, bia.id, event.id, "  bora!  ", NOW);
    await postComment(db, ana.id, event.id, "foi ótimo", at("2026-12-11", "10:00"));
    const all = await listComments(db, event.id, ana.id);
    expect(all.map((m) => [m.user.displayName, m.body])).toEqual([
      ["Bia", "bora!"],
      ["Ana", "foi ótimo"],
    ]);
    expect((await listComments(db, event.id, ana.id, m1.id)).map((m) => m.body)).toEqual(["foi ótimo"]);
    await expect(postComment(db, ana.id, event.id, "   ", NOW)).rejects.toThrow();
  });
});

const unseen = async (userId: string) => (await listNotifications(db, userId, NOW)).filter((n) => !n.seen);

describe("sino", () => {
  it("mostra o texto e para de contar depois de lido", async () => {
    const [ana, bia] = [await makeUser("Ana"), await makeUser("Bia")];
    const event = await createEvent(db, ana.id, { title: "Praia", description: "", date: "2026-12-10", arrivalTime: "18:00", place: "X" }, NOW);
    await joinEvent(db, bia.id, event.id, NOW);
    await createProposal(db, bia.id, event.id, { field: "time", value: "19:30" }, NOW);
    const notices = await unseen(ana.id);
    expect(notices).toHaveLength(1);
    expect(notices[0].text).toBe('Bia propôs mudar o horário para 19h30 em "Praia". Vote!');
    expect(notices[0].href).toBe(`/roles/${event.id}`);
    expect(await unseen(ana.id)).toHaveLength(1);
    await markAllSeen(db, ana.id, NOW);
    expect(await unseen(ana.id)).toEqual([]);
    // A Bia recebeu "rolê novo" quando a Ana criou o rolê.
    expect((await unseen(bia.id)).map((n) => n.text)).toEqual([`Ana marcou "Praia" em Teste.`]);
  });
});
