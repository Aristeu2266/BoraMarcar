import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { events, notifications } from "@/db/schema";
import { DomainError } from "@/domain/errors";
import { changeEventDirectly, joinEvent, leaveEvent, updateEventDetails } from "@/domain/events";
import { eventDetail, pastEvents, upcomingEvents } from "@/domain/queries";
import { at, createEvent, db, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const base = { title: "Churrasco", description: "Leva carne", date: "2026-12-10", arrivalTime: "18:00", place: "Casa do Zé" };

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code);
}

beforeEach(resetDb);

describe("criar rolê", () => {
  it("cria com o criador presente", async () => {
    const ana = await makeUser("Ana");
    const event = await createEvent(db, ana.id, base, NOW);
    const detail = await eventDetail(db, event.id, ana.id, NOW);
    expect(detail?.attendees.map((a) => a.id)).toEqual([ana.id]);
    expect(detail?.viewerIsCreator).toBe(true);
  });

  it("não aceita data no passado", async () => {
    const ana = await makeUser();
    await expectCode(createEvent(db, ana.id, { ...base, date: "2026-12-04", arrivalTime: "11:00" }, NOW), "in_the_past");
  });

  it("valida os campos", async () => {
    const ana = await makeUser();
    await expect(createEvent(db, ana.id, { ...base, title: "  " }, NOW)).rejects.toThrow("Dê um nome ao rolê.");
  });
});

describe("presença", () => {
  it("lista em ordem de chegada e ignora presença repetida", async () => {
    const [ana, bia, caio] = [await makeUser("Ana"), await makeUser("Bia"), await makeUser("Caio")];
    const event = await createEvent(db, ana.id, base, NOW);
    await joinEvent(db, caio.id, event.id, at("2026-12-04", "13:00"));
    await joinEvent(db, bia.id, event.id, at("2026-12-04", "14:00"));
    await joinEvent(db, caio.id, event.id, at("2026-12-04", "15:00"));
    const detail = await eventDetail(db, event.id, bia.id, NOW);
    expect(detail?.attendees.map((a) => a.displayName)).toEqual(["Ana", "Caio", "Bia"]);
  });

  it("não deixa entrar em rolê que já começou", async () => {
    const [ana, bia] = [await makeUser(), await makeUser()];
    const event = await createEvent(db, ana.id, base, NOW);
    await expectCode(joinEvent(db, bia.id, event.id, at("2026-12-10", "18:00")), "event_started");
  });

  it("criador que sai passa o posto para o presente mais antigo e ele recebe aviso", async () => {
    const [ana, bia, caio] = [await makeUser(), await makeUser(), await makeUser()];
    const event = await createEvent(db, ana.id, base, NOW);
    await joinEvent(db, bia.id, event.id, at("2026-12-04", "13:00"));
    await joinEvent(db, caio.id, event.id, at("2026-12-04", "14:00"));
    const result = await leaveEvent(db, ana.id, event.id, {}, NOW);
    expect(result).toEqual({ outcome: "transferred", newCreatorId: bia.id });
    const [row] = await db.select().from(events).where(eq(events.id, event.id));
    expect(row.creatorId).toBe(bia.id);
    const notes = await db.select().from(notifications).where(eq(notifications.userId, bia.id));
    expect(notes.map((n) => n.type).filter((t) => t !== "event_created")).toEqual(["creator_transferred"]);
  });

  it("criador sozinho precisa confirmar, e aí o rolê é apagado", async () => {
    const ana = await makeUser();
    const event = await createEvent(db, ana.id, base, NOW);
    await expectCode(leaveEvent(db, ana.id, event.id, {}, NOW), "confirm_delete_required");
    expect(await leaveEvent(db, ana.id, event.id, { confirmDelete: true }, NOW)).toEqual({ outcome: "deleted" });
    expect(await eventDetail(db, event.id, ana.id, NOW)).toBeNull();
    expect(await upcomingEvents(db, ana.id, NOW)).toEqual([]);
  });

  it("quem não está no rolê não pode sair", async () => {
    const [ana, bia] = [await makeUser(), await makeUser()];
    const event = await createEvent(db, ana.id, base, NOW);
    await expectCode(leaveEvent(db, bia.id, event.id, {}, NOW), "not_attendee");
  });
});

describe("edição", () => {
  it("só o criador muda nome e descrição", async () => {
    const [ana, bia] = [await makeUser(), await makeUser()];
    const event = await createEvent(db, ana.id, base, NOW);
    await joinEvent(db, bia.id, event.id, NOW);
    await expectCode(updateEventDetails(db, bia.id, event.id, { title: "X", description: "" }, NOW), "not_creator");
    await updateEventDetails(db, ana.id, event.id, { title: "Churras", description: "Novo" }, NOW);
    const detail = await eventDetail(db, event.id, ana.id, NOW);
    expect(detail?.title).toBe("Churras");
  });

  it("criador sozinho muda horário e local direto", async () => {
    const ana = await makeUser();
    const event = await createEvent(db, ana.id, base, NOW);
    await changeEventDirectly(db, ana.id, event.id, { arrivalTime: "20:30", place: "Bar" }, NOW);
    const detail = await eventDetail(db, event.id, ana.id, NOW);
    expect(detail).toMatchObject({ arrivalTime: "20:30", place: "Bar" });
  });

  it("com mais gente, mudar direto exige votação", async () => {
    const [ana, bia] = [await makeUser(), await makeUser()];
    const event = await createEvent(db, ana.id, base, NOW);
    await joinEvent(db, bia.id, event.id, NOW);
    await expectCode(changeEventDirectly(db, ana.id, event.id, { place: "Bar" }, NOW), "needs_vote");
  });

  it("rolê que já começou fica só para leitura", async () => {
    const ana = await makeUser();
    const event = await createEvent(db, ana.id, base, NOW);
    const later = at("2026-12-10", "19:00");
    await expectCode(updateEventDetails(db, ana.id, event.id, { title: "X", description: "" }, later), "event_started");
    expect((await pastEvents(db, ana.id, later)).map((e) => e.id)).toEqual([event.id]);
    expect(await upcomingEvents(db, ana.id, later)).toEqual([]);
  });
});

describe("ids inválidos", () => {
  it("viram 'não encontrado' em vez de erro de SQL", async () => {
    const ana = await makeUser();
    await expectCode(joinEvent(db, ana.id, "nao-e-um-uuid", NOW), "event_not_found");
  });
});
