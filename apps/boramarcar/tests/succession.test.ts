import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { attendances, groupMembers, groups, users } from "@/db/schema";
import { deleteMember, changeMemberStatus } from "@/domain/accounts";
import { joinEvent } from "@/domain/events";
import { sendGroupInvite } from "@/domain/group-invites";
import { myGroups } from "@/domain/groups";
import { leaveGroup, successorCandidates } from "@/domain/memberships";
import { listNotifications } from "@/domain/notifications";
import { at, createEvent, db, makeGroup, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const only = { inDefaultGroup: false };

beforeEach(resetDb);

async function google(...ids: string[]) {
  for (const id of ids) await db.update(users).set({ googleSub: `g-${id}` }).where(eq(users.id, id));
}

async function setup() {
  const ana = await makeUser("Ana", "approved", only);
  const bia = await makeUser("Bia", "approved", only);
  const caio = await makeUser("Caio", "approved", only);
  const davi = await makeUser("Davi", "approved", only);
  await google(ana.id, bia.id, caio.id);
  const group = await makeGroup(ana.id, [], "Praia");
  // Ordem de entrada: Caio, Bia, Davi.
  for (const [user, hour] of [[caio, "13:00"], [bia, "14:00"], [davi, "15:00"]] as const) {
    await db.insert(groupMembers).values({ groupId: group.id, userId: user.id, joinedAt: at("2026-12-01", hour) });
  }
  return { ana, bia, caio, davi, group };
}

const names = (list: { displayName: string }[]) => list.map((p) => p.displayName);

describe("sucessão do dono", () => {
  it("lista quem pode herdar: com Google, menos de 3 grupos e aceitando receber grupos", async () => {
    const { ana, bia, caio, group } = await setup();
    expect(names(await successorCandidates(db, ana.id, group.id))).toEqual(["Caio", "Bia"]);
    await db.update(users).set({ allowGroupTransfers: false }).where(eq(users.id, caio.id));
    for (const name of ["A", "B", "C"]) await makeGroup(bia.id, [], name);
    expect(await successorCandidates(db, ana.id, group.id)).toEqual([]);
    await expect(successorCandidates(db, bia.id, group.id)).rejects.toMatchObject({ code: "not_owner" });
  });

  it("passa o grupo ao escolhido, que é avisado; o antigo dono sai dos rolês futuros", async () => {
    const { ana, bia, group } = await setup();
    const event = await createEvent(db, ana.id, { title: "Bar", description: "", date: "2026-12-10", arrivalTime: "20:00", place: "X", groupId: group.id }, NOW);
    await joinEvent(db, bia.id, event.id, NOW);

    await expect(leaveGroup(db, ana.id, group.id, {}, NOW)).rejects.toMatchObject({ code: "successor_required" });
    await expect(leaveGroup(db, ana.id, group.id, { confirmDelete: true }, NOW)).rejects.toMatchObject({ code: "successor_required" });
    expect(await leaveGroup(db, ana.id, group.id, { successorId: bia.id }, NOW)).toEqual({ outcome: "transferred", successorId: bia.id, name: "Praia" });

    const [row] = await db.select().from(groups).where(eq(groups.id, group.id));
    expect(row.ownerId).toBe(bia.id);
    expect(await myGroups(db, ana.id)).toEqual([]);
    expect(await db.select().from(attendances).where(and(eq(attendances.eventId, event.id), eq(attendances.userId, ana.id)))).toEqual([]);
    const bell = (await listNotifications(db, bia.id, NOW)).find((n) => n.type === "group_inherited");
    expect([bell?.text, bell?.href]).toEqual(["Ana saiu do grupo Praia e agora você é o dono. 👑", `/grupos/${group.id}`]);
  });

  it("recusa quem não pode herdar", async () => {
    const { ana, davi, group } = await setup();
    await expect(leaveGroup(db, ana.id, group.id, { successorId: davi.id }, NOW)).rejects.toMatchObject({ code: "successor_not_allowed" });
    await expect(leaveGroup(db, ana.id, group.id, { successorId: "x" }, NOW)).rejects.toMatchObject({ code: "successor_not_allowed" });
  });

  it("ajusta o nome se o herdeiro já tem um grupo igual, no estilo do Windows", async () => {
    const { ana, bia, group } = await setup();
    await makeGroup(bia.id, [], "praia");
    await makeGroup(bia.id, [], "Praia (2)");
    const result = await leaveGroup(db, ana.id, group.id, { successorId: bia.id }, NOW);
    expect(result).toMatchObject({ outcome: "transferred", name: "Praia (3)" });
  });

  it("sem ninguém para herdar, sair apaga o grupo depois de confirmar e avisa os membros", async () => {
    const { ana, bia, caio, davi, group } = await setup();
    await db.update(users).set({ allowGroupTransfers: false }).where(eq(users.id, bia.id));
    await db.update(users).set({ allowGroupTransfers: false }).where(eq(users.id, caio.id));
    const outsider = await makeUser("Edu", "approved", only);
    await sendGroupInvite(db, ana.id, group.id, outsider.id, NOW);

    await expect(leaveGroup(db, ana.id, group.id, {}, NOW)).rejects.toMatchObject({ code: "confirm_delete_group" });
    expect(await leaveGroup(db, ana.id, group.id, { confirmDelete: true }, NOW)).toEqual({ outcome: "deleted" });
    expect(await myGroups(db, davi.id)).toEqual([]);
    expect((await listNotifications(db, davi.id, NOW)).map((n) => n.text)).toEqual([
      "O grupo Praia foi apagado: o dono saiu e ninguém podia herdar.",
    ]);
    // O convite pendente some do sino de quem foi convidado.
    expect(await listNotifications(db, outsider.id, NOW)).toEqual([]);
  });

  it("dono sozinho no grupo: sair apaga", async () => {
    const ana = await makeUser("Ana", "approved", only);
    const group = await makeGroup(ana.id, [], "Solo");
    expect(await leaveGroup(db, ana.id, group.id, { confirmDelete: true }, NOW)).toEqual({ outcome: "deleted" });
  });

  it("conta apagada pelo admin passa os grupos para quem está há mais tempo e pode herdar", async () => {
    const { ana, caio, group } = await setup();
    const solo = await makeGroup(ana.id, [], "Solo");
    await changeMemberStatus(db, ana.id, "disable");
    await deleteMember(db, ana.id);
    const rows = await db.select().from(groups);
    expect(rows.find((g) => g.id === group.id)?.ownerId).toBe(caio.id);
    expect(rows.find((g) => g.id === solo.id)?.deletedAt).not.toBeNull();
    expect((await listNotifications(db, caio.id, NOW)).map((n) => n.text)).toEqual(["Ex-membro saiu do grupo Praia e agora você é o dono. 👑"]);
  });
});
