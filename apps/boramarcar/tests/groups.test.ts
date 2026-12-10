import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { groupMembers, groups, users } from "@/db/schema";
import { changeMemberStatus, deleteMember } from "@/domain/accounts";
import { availabilityBetween, countMembers, eventsBetween, setAvailability } from "@/domain/availability";
import { listComments, postComment, recentComments } from "@/domain/comments";
import { DomainError } from "@/domain/errors";
import { joinEvent } from "@/domain/events";
import { sendFriendRequest } from "@/domain/friends";
import { createGroup, groupCreationStatus, groupDetail, MAX_OWNED_GROUPS, myGroups, updateGroup } from "@/domain/groups";
import { createProposal } from "@/domain/proposals";
import { eventDetail, pastEvents, upcomingEvents } from "@/domain/queries";
import { at, createEvent, db, makeGroup, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const base = { title: "Churrasco", description: "", date: "2026-12-10", arrivalTime: "18:00", place: "Casa do Zé" };

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code);
}

/** Conta com Google (sem passar pelo login), fora do grupo padrão dos testes. */
async function googleUser(name: string) {
  const user = await makeUser(name, "approved", { inDefaultGroup: false });
  await db.update(users).set({ googleSub: `g-${user.id}` }).where(eq(users.id, user.id));
  return user;
}

beforeEach(resetDb);

describe("criar e editar grupo", () => {
  it("só conta com Google cria; quem cria é dono e membro", async () => {
    const semGoogle = await makeUser("Sem Google", "approved", { inDefaultGroup: false });
    await expectCode(createGroup(db, semGoogle.id, { name: "Amigos" }), "google_required");
    expect(await groupCreationStatus(db, semGoogle.id)).toMatchObject({ hasGoogle: false, canCreate: false });

    const ana = await googleUser("Ana");
    const group = await createGroup(db, ana.id, { name: "  Amigos  ", description: "A galera" });
    expect(group).toMatchObject({ name: "Amigos", description: "A galera", ownerId: ana.id, createEventPolicy: "anyone" });
    const detail = await groupDetail(db, group.id, ana.id);
    expect(detail).toMatchObject({ viewerIsOwner: true, viewerCanCreateEvent: true, memberCount: 1 });
    expect(detail?.members.map((m) => [m.id, m.isOwner])).toEqual([[ana.id, true]]);
  });

  it("membros: o dono, depois eu, meus amigos e os demais, em ordem alfabética, com a amizade de cada um", async () => {
    const only = { inDefaultGroup: false };
    const zeca = await makeUser("Zeca", "approved", only);
    const eu = await makeUser("Eu", "approved", only);
    const [bia, carla, davi, ana] = [await makeUser("Bia", "approved", only), await makeUser("carla", "approved", only), await makeUser("Davi", "approved", only), await makeUser("Ana", "approved", only)];
    const group = await makeGroup(zeca.id, [davi.id, carla.id, eu.id, bia.id, ana.id], "Praia");
    // Davi e Bia são meus amigos; pedi a Carla; a Ana me pediu.
    for (const friend of [davi, bia]) {
      await sendFriendRequest(db, eu.id, friend.id, NOW);
      await sendFriendRequest(db, friend.id, eu.id, NOW);
    }
    await sendFriendRequest(db, eu.id, carla.id, NOW);
    await sendFriendRequest(db, ana.id, eu.id, NOW);

    const detail = await groupDetail(db, group.id, eu.id);
    expect(detail?.members.map((m) => [m.displayName, m.relation])).toEqual([
      ["Zeca", "none"],
      ["Eu", "self"],
      ["Bia", "friend"],
      ["Davi", "friend"],
      ["Ana", "request_received"],
      ["carla", "request_sent"],
    ]);
  });

  it(`no máximo ${MAX_OWNED_GROUPS} grupos como dono`, async () => {
    const ana = await googleUser("Ana");
    for (let i = 1; i <= MAX_OWNED_GROUPS; i++) await createGroup(db, ana.id, { name: `G${i}` });
    await expectCode(createGroup(db, ana.id, { name: "Mais um" }), "group_limit");
    expect(await groupCreationStatus(db, ana.id)).toMatchObject({ owned: MAX_OWNED_GROUPS, canCreate: false });
    // Grupo apagado libera a vaga.
    await db.update(groups).set({ deletedAt: NOW }).where(eq(groups.name, "G1"));
    await createGroup(db, ana.id, { name: "Mais um" });
  });

  it("nome único por dono, sem diferenciar maiúsculas; outro dono pode repetir", async () => {
    const [ana, bia] = [await googleUser("Ana"), await googleUser("Bia")];
    const amigos = await createGroup(db, ana.id, { name: "Amigos" });
    await expectCode(createGroup(db, ana.id, { name: "AMIGOS" }), "group_name_taken");
    await createGroup(db, bia.id, { name: "Amigos" });
    const trampo = await createGroup(db, ana.id, { name: "Trampo" });
    await expectCode(updateGroup(db, ana.id, trampo.id, { name: "amigos" }), "group_name_taken");
    await updateGroup(db, ana.id, amigos.id, { name: "Amigos" }); // o próprio nome não conflita
    await expect(createGroup(db, ana.id, { name: "   " })).rejects.toThrow("Dê um nome ao grupo.");
  });

  it("só o dono edita; quem é de fora nem vê o grupo", async () => {
    const [ana, bia, caio] = [await googleUser("Ana"), await googleUser("Bia"), await googleUser("Caio")];
    const group = await makeGroup(ana.id, [bia.id], "Amigos");
    await updateGroup(db, ana.id, group.id, { description: "Nova" });
    expect((await groupDetail(db, group.id, bia.id))?.description).toBe("Nova");
    await expectCode(updateGroup(db, bia.id, group.id, { name: "Meu" }), "not_owner");
    await expectCode(updateGroup(db, caio.id, group.id, { name: "Meu" }), "group_not_found");
    expect(await groupDetail(db, group.id, caio.id)).toBeNull();
    expect(await groupDetail(db, "nao-e-uuid", ana.id)).toBeNull();
  });

  it("meus grupos: só os meus, ativos, com contagem de membros", async () => {
    const [ana, bia] = [await googleUser("Ana"), await googleUser("Bia")];
    const amigos = await makeGroup(ana.id, [bia.id], "Amigos");
    await makeGroup(bia.id, [], "Da Bia");
    const apagado = await makeGroup(ana.id, [], "Apagado");
    await db.update(groups).set({ deletedAt: NOW }).where(eq(groups.id, apagado.id));
    expect((await myGroups(db, ana.id)).map((g) => [g.name, g.memberCount, g.viewerIsOwner])).toEqual([["Amigos", 2, true]]);
    expect((await myGroups(db, bia.id)).map((g) => g.name)).toEqual(["Amigos", "Da Bia"]);
    expect(amigos.id).toBeTruthy();
  });
});

describe("rolês são do grupo", () => {
  it("criar rolê exige grupo em que a pessoa pode criar", async () => {
    const [ana, bia, caio] = [await googleUser("Ana"), await googleUser("Bia"), await googleUser("Caio")];
    const group = await makeGroup(ana.id, [bia.id]);
    await expectCode(createEvent(db, ana.id, { ...base, groupId: "" }, NOW), "group_required");
    await expectCode(createEvent(db, caio.id, { ...base, groupId: group.id }, NOW), "group_not_found");
    const event = await createEvent(db, bia.id, { ...base, groupId: group.id }, NOW);
    expect((await eventDetail(db, event.id, ana.id, NOW))?.group).toEqual({ id: group.id, name: group.name, photo: null });

    await db.update(groups).set({ createEventPolicy: "owner" }).where(eq(groups.id, group.id));
    await expectCode(createEvent(db, bia.id, { ...base, groupId: group.id }, NOW), "cannot_create_event");
    await createEvent(db, ana.id, { ...base, groupId: group.id }, NOW);
    expect((await myGroups(db, bia.id))[0].viewerCanCreateEvent).toBe(false);
  });

  it("quem é de fora do grupo não vê nem mexe no rolê", async () => {
    const [ana, bia, caio] = [await googleUser("Ana"), await googleUser("Bia"), await googleUser("Caio")];
    const group = await makeGroup(ana.id, [bia.id]);
    await makeGroup(caio.id);
    const event = await createEvent(db, ana.id, { ...base, groupId: group.id }, NOW);
    await joinEvent(db, bia.id, event.id, NOW);

    expect(await eventDetail(db, event.id, caio.id, NOW)).toBeNull();
    await expectCode(joinEvent(db, caio.id, event.id, NOW), "event_not_found");
    await expectCode(createProposal(db, caio.id, event.id, { field: "place", value: "Outro" }, NOW), "event_not_found");
    await expectCode(postComment(db, caio.id, event.id, "oi", NOW), "event_not_found");
    await postComment(db, bia.id, event.id, "bora", NOW);
    await expectCode(listComments(db, event.id, caio.id), "event_not_found");
    expect(await recentComments(db, event.id, caio.id)).toEqual([]);
    expect((await recentComments(db, event.id, bia.id)).map((m) => m.body)).toEqual(["bora"]);

    expect((await upcomingEvents(db, bia.id, NOW)).map((e) => e.id)).toEqual([event.id]);
    expect(await upcomingEvents(db, caio.id, NOW)).toEqual([]);
    expect(await pastEvents(db, caio.id, at("2026-12-11", "12:00"))).toEqual([]);
    expect(await eventsBetween(db, "2026-12-01", "2026-12-31", caio.id)).toEqual([]);
    expect(await eventsBetween(db, "2026-12-01", "2026-12-31", bia.id)).toHaveLength(1);
  });

  it("rolês de grupo apagado somem", async () => {
    const ana = await googleUser("Ana");
    const group = await makeGroup(ana.id);
    const event = await createEvent(db, ana.id, { ...base, groupId: group.id }, NOW);
    await db.update(groups).set({ deletedAt: NOW }).where(eq(groups.id, group.id));
    expect(await eventDetail(db, event.id, ana.id, NOW)).toBeNull();
    expect(await upcomingEvents(db, ana.id, NOW)).toEqual([]);
  });

  it("filtra os próximos rolês por grupo", async () => {
    const ana = await googleUser("Ana");
    const [g1, g2] = [await makeGroup(ana.id), await makeGroup(ana.id)];
    const e1 = await createEvent(db, ana.id, { ...base, groupId: g1.id }, NOW);
    const e2 = await createEvent(db, ana.id, { ...base, groupId: g2.id, date: "2026-12-11" }, NOW);
    expect((await upcomingEvents(db, ana.id, NOW)).map((e) => e.id)).toEqual([e1.id, e2.id]);
    expect((await upcomingEvents(db, ana.id, NOW, { groupId: g2.id })).map((e) => e.id)).toEqual([e2.id]);
  });
});

describe("calendário por grupo", () => {
  it("só mostra e conta quem divide algum grupo comigo", async () => {
    const [ana, bia, caio, davi] = [await googleUser("Ana"), await googleUser("Bia"), await googleUser("Caio"), await googleUser("Davi")];
    await makeGroup(ana.id, [bia.id]);
    await makeGroup(bia.id, [caio.id]);
    for (const u of [ana, bia, caio, davi]) await setAvailability(db, u.id, { day: "2026-12-12", availableFrom: null }, NOW);

    const names = async (viewer: string) =>
      ((await availabilityBetween(db, "2026-12-12", "2026-12-12", viewer)).get("2026-12-12") ?? []).map((d) => d.displayName).sort();
    expect(await names(ana.id)).toEqual(["Ana", "Bia"]);
    expect(await names(bia.id)).toEqual(["Ana", "Bia", "Caio"]);
    // Sem grupo, a pessoa ainda vê a própria disponibilidade.
    expect(await names(davi.id)).toEqual(["Davi"]);
    expect(await countMembers(db, bia.id)).toBe(3);
    expect(await countMembers(db, davi.id)).toBe(1);
  });
});

describe("apagar conta", () => {
  it("tira a pessoa dos grupos, e os grupos de que era dona passam adiante", async () => {
    const [ana, bia] = [await googleUser("Ana"), await googleUser("Bia")];
    await makeGroup(ana.id, [bia.id]);
    const daBia = await makeGroup(bia.id, [ana.id]);
    await changeMemberStatus(db, bia.id, "disable");
    await deleteMember(db, bia.id);
    expect(await db.select().from(groupMembers).where(eq(groupMembers.userId, bia.id))).toEqual([]);
    const [row] = await db.select().from(groups).where(eq(groups.id, daBia.id));
    expect(row.ownerId).toBe(ana.id);
  });
});
