import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setAvailability } from "@/domain/availability";
import { postComment } from "@/domain/comments";
import { DomainError } from "@/domain/errors";
import { joinEvent } from "@/domain/events";
import { LIVE_CHANNEL, type LiveMessage } from "@/domain/live";
import { createProposal } from "@/domain/proposals";
import { TEST_DATABASE_URL, at, createEvent, db, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const base = { title: "Bar", description: "", date: "2026-12-10", arrivalTime: "18:00", place: "Bar do Zé" };

const listener = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
let received: LiveMessage[] = [];

beforeAll(async () => {
  await listener.listen(LIVE_CHANNEL, (payload) => received.push(JSON.parse(payload)));
});
afterAll(() => listener.end());
beforeEach(async () => {
  await resetDb();
  received = [];
});

/** O NOTIFY chega por outra conexão: espera um pouco antes de conferir. */
async function messages() {
  await new Promise((r) => setTimeout(r, 150));
  return received;
}

describe("tempo real (pg_notify)", () => {
  it("criar rolê e entrar nele avisam o rolê", async () => {
    const [ana, bia] = [await makeUser(), await makeUser()];
    const event = await createEvent(db, ana.id, base, NOW);
    await joinEvent(db, bia.id, event.id, NOW);
    const got = await messages();
    expect(got.filter((m) => m.t === "event" && m.id === event.id).length).toBeGreaterThanOrEqual(2);
  });

  it("proposta avisa o rolê e manda aviso pessoal só para os outros presentes", async () => {
    const [ana, bia] = [await makeUser(), await makeUser()];
    const event = await createEvent(db, ana.id, base, NOW);
    await joinEvent(db, bia.id, event.id, NOW);
    await messages();
    received = [];
    await createProposal(db, bia.id, event.id, { field: "time", value: "19:00" }, NOW);
    const got = await messages();
    expect(got).toContainEqual({ t: "event", id: event.id });
    expect(got).toContainEqual({ t: "notice", users: [ana.id] });
  });

  it("regra que falha não avisa ninguém (o NOTIFY só sai no commit)", async () => {
    const ana = await makeUser();
    const event = await createEvent(db, ana.id, base, NOW);
    await messages(); // deixa chegar o aviso da criação antes de zerar
    received = [];
    await expect(createProposal(db, ana.id, event.id, { field: "time", value: "19:00" }, NOW)).rejects.toBeInstanceOf(
      DomainError,
    );
    expect(await messages()).toEqual([]);
  });

  it("chat e calendário", async () => {
    const ana = await makeUser();
    const event = await createEvent(db, ana.id, base, NOW);
    received = [];
    await postComment(db, ana.id, event.id, "oi", NOW);
    await setAvailability(db, ana.id, { day: "2026-12-10", availableFrom: null }, NOW);
    const got = await messages();
    expect(got).toContainEqual({ t: "chat", id: event.id });
    expect(got).toContainEqual({ t: "calendar" });
  });
});
