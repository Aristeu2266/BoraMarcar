import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { groupMembers } from "@/db/schema";
import { availabilityBetween, countMembers, eventsBetween, setAvailability } from "@/domain/availability";
import { myGroups, setCalendarVisibility } from "@/domain/groups";
import { at, createEvent, db, makeGroup, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const DAY = "2026-12-12";

beforeEach(resetDb);

async function freeOn(viewerId: string, day = DAY) {
  return (await availabilityBetween(db, day, day, viewerId)).get(day) ?? [];
}

/** Ana e Bia no "Amigos"; Ana e Caio no "Trampo". Ninguém no grupo padrão. */
async function twoGroups() {
  const only = { inDefaultGroup: false };
  const [ana, bia, caio] = [await makeUser("Ana", "approved", only), await makeUser("Bia", "approved", only), await makeUser("Caio", "approved", only)];
  const amigos = await makeGroup(ana.id, [bia.id], "Amigos");
  const trampo = await makeGroup(ana.id, [caio.id], "Trampo");
  return { ana, bia, caio, amigos, trampo };
}

describe("calendário com vários grupos", () => {
  it("grupo novo entra ligado; desligar some com as pessoas, os rolês e a contagem dele", async () => {
    const { ana, bia, caio, amigos, trampo } = await twoGroups();
    expect((await myGroups(db, ana.id)).map((g) => g.visibleInCalendar)).toEqual([true, true]);
    await setAvailability(db, bia.id, { day: DAY, availableFrom: null }, NOW);
    await setAvailability(db, caio.id, { day: DAY, availableFrom: null }, NOW);
    await createEvent(db, ana.id, { title: "Bar", description: "", date: DAY, arrivalTime: "20:00", place: "X", groupId: trampo.id }, NOW);
    expect((await freeOn(ana.id)).map((p) => p.displayName)).toEqual(["Bia", "Caio"]);
    expect(await countMembers(db, ana.id)).toBe(3);

    await setCalendarVisibility(db, ana.id, trampo.id, false);
    expect((await freeOn(ana.id)).map((p) => [p.displayName, p.groupIds])).toEqual([["Bia", [amigos.id]]]);
    expect(await eventsBetween(db, DAY, DAY, ana.id)).toEqual([]);
    expect(await countMembers(db, ana.id)).toBe(2);
    // A escolha é só minha: Caio continua vendo o Trampo.
    expect(await eventsBetween(db, DAY, DAY, caio.id)).toHaveLength(1);
  });

  it("quem está em dois grupos ligados aparece e conta uma vez, com os ícones dos dois", async () => {
    const { ana, bia, amigos, trampo } = await twoGroups();
    await db.insert(groupMembers).values({ groupId: trampo.id, userId: bia.id });
    await setAvailability(db, bia.id, { day: DAY, availableFrom: "19:00" }, NOW);
    const people = await freeOn(ana.id);
    expect(people).toHaveLength(1);
    expect(people[0].groupIds).toEqual([amigos.id, trampo.id]);
    expect(await countMembers(db, ana.id)).toBe(3);
  });

  it("minha disponibilidade sempre aparece para mim, mesmo com tudo desligado", async () => {
    const { ana, amigos, trampo } = await twoGroups();
    await setCalendarVisibility(db, ana.id, amigos.id, false);
    await setCalendarVisibility(db, ana.id, trampo.id, false);
    await setAvailability(db, ana.id, { day: DAY, availableFrom: null }, NOW);
    expect((await freeOn(ana.id)).map((p) => [p.displayName, p.groupIds])).toEqual([["Ana", null]]);
    expect(await countMembers(db, ana.id)).toBe(1);
  });

  it("não liga nem desliga grupo de que não faço parte", async () => {
    const { bia, trampo } = await twoGroups();
    await expect(setCalendarVisibility(db, bia.id, trampo.id, false)).rejects.toMatchObject({ code: "group_not_found" });
  });
});

describe("Visível para", () => {
  it("só os grupos marcados veem o dia; para mim volta a lista escolhida", async () => {
    const { ana, bia, caio, amigos } = await twoGroups();
    await setAvailability(db, ana.id, { day: DAY, availableFrom: null, visibleTo: [amigos.id] }, NOW);
    expect((await freeOn(bia.id)).map((p) => p.displayName)).toEqual(["Ana"]);
    expect(await freeOn(caio.id)).toEqual([]);
    expect((await freeOn(ana.id))[0].groupIds).toEqual([amigos.id]);
  });

  it('"Todos" vale também para grupo em que entro depois', async () => {
    const { ana, bia, caio } = await twoGroups();
    await setAvailability(db, caio.id, { day: DAY, availableFrom: null, visibleTo: "all" }, NOW);
    expect(await freeOn(bia.id)).toEqual([]);
    const novo = await makeGroup(bia.id, [caio.id], "Novo");
    expect((await freeOn(bia.id)).map((p) => [p.displayName, p.groupIds])).toEqual([["Caio", [novo.id]]]);
    expect((await freeOn(ana.id)).map((p) => p.displayName)).toEqual(["Caio"]);
  });

  it("remarcar troca a lista; voltar para Todos limpa a lista", async () => {
    const { ana, bia, caio, amigos, trampo } = await twoGroups();
    await setAvailability(db, ana.id, { day: DAY, availableFrom: null, visibleTo: [amigos.id] }, NOW);
    await setAvailability(db, ana.id, { day: DAY, availableFrom: "18:00", visibleTo: [trampo.id] }, NOW);
    expect(await freeOn(bia.id)).toEqual([]);
    expect((await freeOn(caio.id)).map((p) => p.availableFrom)).toEqual(["18:00"]);
    await setAvailability(db, ana.id, { day: DAY, availableFrom: null, visibleTo: "all" }, NOW);
    expect((await freeOn(ana.id))[0].groupIds).toBeNull();
    expect(await freeOn(bia.id)).toHaveLength(1);
  });

  it("sair do grupo tira o grupo das minhas disponibilidades", async () => {
    const { bia, amigos, trampo } = await twoGroups();
    await db.insert(groupMembers).values({ groupId: trampo.id, userId: bia.id });
    await setAvailability(db, bia.id, { day: DAY, availableFrom: null, visibleTo: [amigos.id, trampo.id] }, NOW);
    await db.delete(groupMembers).where(and(eq(groupMembers.userId, bia.id), eq(groupMembers.groupId, amigos.id)));
    expect((await freeOn(bia.id))[0].groupIds).toEqual([trampo.id]);
  });

  it("recusa lista vazia e grupo de que não faço parte", async () => {
    const { bia, trampo } = await twoGroups();
    await expect(setAvailability(db, bia.id, { day: DAY, availableFrom: null, visibleTo: [] }, NOW)).rejects.toMatchObject({
      code: "visible_to_required",
    });
    await expect(setAvailability(db, bia.id, { day: DAY, availableFrom: null, visibleTo: [trampo.id] }, NOW)).rejects.toMatchObject({
      code: "group_not_found",
    });
    await expect(setAvailability(db, bia.id, { day: DAY, availableFrom: null, visibleTo: ["xyz"] }, NOW)).rejects.toMatchObject({
      code: "group_not_found",
    });
    expect(await freeOn(bia.id)).toEqual([]);
  });
});
