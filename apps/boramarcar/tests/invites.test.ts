import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { attendances, availabilityGroups, events, groupMembers, groups } from "@/db/schema";
import { setAvailability } from "@/domain/availability";
import { joinEvent } from "@/domain/events";
import { groupDetail, myGroups, updateGroupPermissions } from "@/domain/groups";
import { getOrCreateInviteLink, joinByInvite, listInviteLinks, previewInvite, revokeInviteLink } from "@/domain/invites";
import { banMember, leaveGroup, listBans, removeMember, unbanMember } from "@/domain/memberships";
import { at, createEvent, db, makeGroup, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const only = { inDefaultGroup: false };

beforeEach(resetDb);

async function setup() {
  const [ana, bia, caio] = [await makeUser("Ana", "approved", only), await makeUser("Bia", "approved", only), await makeUser("Caio", "approved", only)];
  const group = await makeGroup(ana.id, [bia.id], "Amigos");
  return { ana, bia, caio, group };
}

const hoursLater = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

describe("links de convite", () => {
  it("abre com o meu link de 7 dias e ilimitado, e reaproveita enquanto a configuração não muda", async () => {
    const { ana, group } = await setup();
    const first = await getOrCreateInviteLink(db, ana.id, group.id, undefined, NOW);
    expect(first.code).toMatch(/^[A-Za-z0-9]{8}$/);
    expect([first.expiry, first.maxUses]).toEqual(["7d", null]);
    expect(first.expiresAt?.getTime()).toBe(NOW.getTime() + 7 * 86_400_000);
    expect((await getOrCreateInviteLink(db, ana.id, group.id, undefined, NOW)).id).toBe(first.id);
    expect((await getOrCreateInviteLink(db, ana.id, group.id, { expiry: "7d", maxUses: null }, NOW)).id).toBe(first.id);

    const other = await getOrCreateInviteLink(db, ana.id, group.id, { expiry: "nunca", maxUses: 10 }, hoursLater(1));
    expect(other.id).not.toBe(first.id);
    expect([other.expiry, other.maxUses, other.expiresAt]).toEqual(["nunca", 10, null]);
    // O antigo continua valendo até expirar.
    expect((await listInviteLinks(db, ana.id, group.id, NOW)).map((l) => l.id)).toEqual([other.id, first.id]);
  });

  it("recusa opções fora da lista do Discord", async () => {
    const { ana, group } = await setup();
    await expect(getOrCreateInviteLink(db, ana.id, group.id, { expiry: "2d" }, NOW)).rejects.toMatchObject({ code: "invalid" });
    await expect(getOrCreateInviteLink(db, ana.id, group.id, { maxUses: 7 }, NOW)).rejects.toMatchObject({ code: "invalid" });
  });

  it("entrar gasta um uso; quem já é membro não gasta", async () => {
    const { ana, bia, caio, group } = await setup();
    const link = await getOrCreateInviteLink(db, ana.id, group.id, { expiry: "1h", maxUses: 1 }, NOW);
    expect(await previewInvite(db, link.code, null, NOW)).toMatchObject({ state: "ok", group: { name: "Amigos", memberCount: 2 } });
    expect((await previewInvite(db, link.code, bia.id, NOW)).state).toBe("member");
    expect(await joinByInvite(db, bia.id, link.code, NOW)).toEqual({ groupId: group.id, alreadyMember: true });
    expect(await joinByInvite(db, caio.id, link.code, NOW)).toEqual({ groupId: group.id, alreadyMember: false });
    expect((await myGroups(db, caio.id)).map((g) => g.name)).toEqual(["Amigos"]);

    const dani = await makeUser("Dani", "approved", only);
    await expect(joinByInvite(db, dani.id, link.code, NOW)).rejects.toMatchObject({ code: "invite_used_up" });
  });

  it("explica por que o link não vale: expirado, revogado, inexistente ou grupo apagado", async () => {
    const { ana, caio, group } = await setup();
    const link = await getOrCreateInviteLink(db, ana.id, group.id, { expiry: "30min" }, NOW);
    await expect(joinByInvite(db, caio.id, link.code, hoursLater(1))).rejects.toMatchObject({ code: "invite_expired" });
    const link2 = await getOrCreateInviteLink(db, ana.id, group.id, { expiry: "nunca" }, NOW);
    await revokeInviteLink(db, ana.id, link2.id, NOW);
    await expect(previewInvite(db, link2.code, caio.id, NOW)).rejects.toMatchObject({ code: "invite_revoked" });
    await expect(joinByInvite(db, caio.id, "AAAAAAAA", NOW)).rejects.toMatchObject({ code: "invite_not_found" });
    const link3 = await getOrCreateInviteLink(db, ana.id, group.id, { expiry: "1d" }, NOW);
    await db.update(groups).set({ deletedAt: NOW }).where(eq(groups.id, group.id));
    await expect(joinByInvite(db, caio.id, link3.code, NOW)).rejects.toMatchObject({ code: "invite_not_found" });
  });

  it("o dono vê e revoga todos; os outros, só os seus", async () => {
    const { ana, bia, group } = await setup();
    const mine = await getOrCreateInviteLink(db, ana.id, group.id, undefined, NOW);
    const hers = await getOrCreateInviteLink(db, bia.id, group.id, undefined, NOW);
    expect((await listInviteLinks(db, ana.id, group.id, NOW)).map((l) => l.createdBy.displayName).sort()).toEqual(["Ana", "Bia"]);
    expect((await listInviteLinks(db, bia.id, group.id, NOW)).map((l) => l.id)).toEqual([hers.id]);
    await expect(revokeInviteLink(db, bia.id, mine.id, NOW)).rejects.toMatchObject({ code: "cannot_revoke" });
    await revokeInviteLink(db, ana.id, hers.id, NOW);
    expect(await listInviteLinks(db, bia.id, group.id, NOW)).toEqual([]);
  });
});

describe("permissões do grupo", () => {
  it('"apenas eu" e "apenas selecionados" valem para convite e rolê', async () => {
    const { ana, bia, caio, group } = await setup();
    await db.insert(groupMembers).values({ groupId: group.id, userId: caio.id });
    await updateGroupPermissions(db, ana.id, group.id, { createInvitePolicy: "owner", createEventPolicy: "selected", eventGrantees: [bia.id] });
    await expect(getOrCreateInviteLink(db, bia.id, group.id, undefined, NOW)).rejects.toMatchObject({ code: "cannot_invite" });
    const base = { title: "Bar", description: "", date: "2026-12-10", arrivalTime: "20:00", place: "X", groupId: group.id };
    await createEvent(db, bia.id, base, NOW);
    await expect(createEvent(db, caio.id, base, NOW)).rejects.toMatchObject({ code: "cannot_create_event" });

    await updateGroupPermissions(db, ana.id, group.id, { createInvitePolicy: "selected", inviteGrantees: [caio.id] });
    await getOrCreateInviteLink(db, caio.id, group.id, undefined, NOW);
    const detail = await groupDetail(db, group.id, caio.id);
    expect([detail?.viewerCanInvite, detail?.viewerCanCreateEvent]).toEqual([true, false]);
    expect(detail?.members.find((m) => m.id === bia.id)?.grants).toEqual(["create_event"]);
  });

  it("só o dono muda, e só membros podem ser escolhidos", async () => {
    const { ana, bia, caio, group } = await setup();
    await expect(updateGroupPermissions(db, bia.id, group.id, { createEventPolicy: "owner" })).rejects.toMatchObject({ code: "not_owner" });
    await expect(updateGroupPermissions(db, ana.id, group.id, { eventGrantees: [caio.id] })).rejects.toMatchObject({ code: "not_member" });
    await expect(updateGroupPermissions(db, ana.id, group.id, { createEventPolicy: "todos" })).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("sair, remover e bloquear", () => {
  it("sair tira a presença dos rolês futuros do grupo, os links e o grupo das disponibilidades", async () => {
    const { ana, bia, group } = await setup();
    const other = await makeGroup(bia.id, [], "Outro");
    const event = await createEvent(db, bia.id, { title: "Bar", description: "", date: "2026-12-10", arrivalTime: "20:00", place: "X", groupId: group.id }, NOW);
    await joinEvent(db, ana.id, event.id, NOW);
    const link = await getOrCreateInviteLink(db, bia.id, group.id, undefined, NOW);
    await setAvailability(db, bia.id, { day: "2026-12-12", availableFrom: null, visibleTo: [group.id, other.id] }, NOW);

    await leaveGroup(db, bia.id, group.id, NOW);
    expect((await myGroups(db, bia.id)).map((g) => g.name)).toEqual(["Outro"]);
    // A coroa passou para a Ana, que continua no rolê.
    const [e] = await db.select().from(events).where(eq(events.id, event.id));
    expect(e.creatorId).toBe(ana.id);
    expect(await db.select().from(attendances).where(and(eq(attendances.eventId, event.id), eq(attendances.userId, bia.id)))).toEqual([]);
    await expect(previewInvite(db, link.code, null, NOW)).rejects.toMatchObject({ code: "invite_revoked" });
    expect((await db.select().from(availabilityGroups).where(eq(availabilityGroups.userId, bia.id))).map((r) => r.groupId)).toEqual([other.id]);
  });

  it("o dono não sai (ainda) e não pode ser removido", async () => {
    const { ana, group } = await setup();
    await expect(leaveGroup(db, ana.id, group.id, NOW)).rejects.toMatchObject({ code: "owner_cannot_leave" });
    await expect(removeMember(db, ana.id, group.id, ana.id, NOW)).rejects.toMatchObject({ code: "cannot_remove_owner" });
  });

  it("só o dono remove; removida, a pessoa volta com um convite", async () => {
    const { ana, bia, caio, group } = await setup();
    await db.insert(groupMembers).values({ groupId: group.id, userId: caio.id });
    await expect(removeMember(db, bia.id, group.id, caio.id, NOW)).rejects.toMatchObject({ code: "not_owner" });
    await removeMember(db, ana.id, group.id, caio.id, NOW);
    expect(await myGroups(db, caio.id)).toEqual([]);
    await expect(removeMember(db, ana.id, group.id, caio.id, NOW)).rejects.toMatchObject({ code: "not_member" });
    const link = await getOrCreateInviteLink(db, ana.id, group.id, undefined, NOW);
    await joinByInvite(db, caio.id, link.code, NOW);
    expect(await myGroups(db, caio.id)).toHaveLength(1);
  });

  it("bloquear remove e impede voltar; desbloquear exige convite novo", async () => {
    const { ana, bia, group } = await setup();
    const link = await getOrCreateInviteLink(db, ana.id, group.id, undefined, NOW);
    await banMember(db, ana.id, group.id, bia.id, NOW);
    expect(await myGroups(db, bia.id)).toEqual([]);
    expect((await listBans(db, ana.id, group.id)).map((b) => b.displayName)).toEqual(["Bia"]);
    await expect(previewInvite(db, link.code, bia.id, NOW)).rejects.toMatchObject({ code: "group_banned" });
    await expect(joinByInvite(db, bia.id, link.code, NOW)).rejects.toMatchObject({ code: "group_banned" });

    await unbanMember(db, ana.id, group.id, bia.id);
    expect(await myGroups(db, bia.id)).toEqual([]);
    await joinByInvite(db, bia.id, link.code, NOW);
    expect(await myGroups(db, bia.id)).toHaveLength(1);
  });
});
