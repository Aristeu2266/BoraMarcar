import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { groups, users } from "@/db/schema";
import { changeMemberStatus } from "@/domain/accounts";
import { setGroupPhoto } from "@/domain/group-photos";
import { myGroups } from "@/domain/groups";
import { leaveGroup } from "@/domain/memberships";
import {
  moderateDeleteGroup,
  moderateRemoveGroupPhoto,
  moderationOverview,
  searchAccounts,
  searchGroups,
} from "@/domain/moderation";
import { listNotifications } from "@/domain/notifications";
import { DiskStorage } from "@/lib/storage";
import { at, createEvent, db, makeGroup, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const only = { inDefaultGroup: false };
let dir: string;
let storage: DiskStorage;

beforeEach(async () => {
  await resetDb();
  dir = await mkdtemp(path.join(tmpdir(), "bm-moderacao-"));
  storage = new DiskStorage(dir);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

async function admin() {
  const [row] = await db
    .insert(users)
    .values({ username: "admin", displayName: "Admin", passwordHash: "x", avatarColor: "#475569", role: "admin" })
    .returning();
  return row;
}

async function setup() {
  const ana = await makeUser("Ana Souza", "approved", only);
  const bia = await makeUser("Bia", "approved", only);
  const caio = await makeUser("Caio", "approved", only);
  await db.update(users).set({ username: "ana_100%", googleSub: "g-ana" }).where(eq(users.id, ana.id));
  const praia = await makeGroup(ana.id, [bia.id, caio.id], "Praia");
  const bar = await makeGroup(bia.id, [ana.id], "Bar");
  return { ana, bia, caio, praia, bar };
}

describe("painel de moderação", () => {
  it("resume contas, grupos e rolês futuros", async () => {
    const { ana, caio, praia } = await setup();
    await createEvent(db, ana.id, { title: "Sol", description: "", date: "2026-12-20", arrivalTime: "10:00", place: "Praia", groupId: praia.id }, NOW);
    await changeMemberStatus(db, caio.id, "disable", NOW);
    await admin();
    expect(await moderationOverview(db, NOW)).toEqual({ activeAccounts: 2, disabledAccounts: 1, groups: 2, upcomingEvents: 1 });
  });

  it("busca contas por usuário ou nome, com Google e grupos, e trata % como letra", async () => {
    const { caio } = await setup();
    await admin();
    await changeMemberStatus(db, caio.id, "disable", NOW);

    const all = await searchAccounts(db, { status: "approved" });
    expect(all.total).toBe(2);
    expect(all.items.map((a) => a.displayName).sort()).toEqual(["Ana Souza", "Bia"]);

    const ana = await searchAccounts(db, { q: "souza", status: "approved" });
    expect(ana.items).toHaveLength(1);
    expect(ana.items[0]).toMatchObject({ displayName: "Ana Souza", google: true, ownedGroups: 1, memberOf: 2 });

    expect((await searchAccounts(db, { q: "100%", status: "approved" })).total).toBe(1);
    expect((await searchAccounts(db, { q: "%", status: "approved" })).items.map((a) => a.username)).toEqual(["ana_100%"]);
    expect((await searchAccounts(db, { status: "disabled" })).items.map((a) => a.displayName)).toEqual(["Caio"]);
  });

  it("busca grupos pelo nome ou pelo usuário do dono, com os membros", async () => {
    const { ana, bia } = await setup();
    const byName = await searchGroups(db, { q: "pra", state: "active" }, NOW);
    expect(byName.total).toBe(1);
    expect(byName.items[0]).toMatchObject({ name: "Praia", memberCount: 3, owner: { id: ana.id }, upcomingEvents: 0, photo: null });
    expect(byName.items[0].members.map((m) => m.displayName)).toEqual(["Ana Souza", "Bia", "Caio"]);

    const [{ username }] = await db.select({ username: users.username }).from(users).where(eq(users.id, bia.id));
    expect((await searchGroups(db, { q: username, state: "active" }, NOW)).items.map((g) => g.name)).toEqual(["Bar"]);
    expect((await searchGroups(db, { state: "deleted" }, NOW)).total).toBe(0);
  });

  it("apagar um grupo avisa todos, o dono também, e o grupo vai para os apagados", async () => {
    const { ana, bia, praia } = await setup();
    const { id: adminId } = await admin();
    await moderateDeleteGroup(db, adminId, praia.id, NOW);

    expect((await myGroups(db, bia.id)).map((g) => g.name)).toEqual(["Bar"]);
    for (const userId of [ana.id, bia.id]) {
      const [notice] = (await listNotifications(db, userId, NOW)).filter((n) => n.type === "group_deleted");
      expect(notice.text).toBe("O grupo Praia foi apagado pela moderação do BoraMarcar.");
      expect(notice.actor).toBeNull();
    }
    expect((await searchGroups(db, { state: "deleted" }, NOW)).items.map((g) => g.name)).toEqual(["Praia"]);
    await expect(moderateDeleteGroup(db, adminId, praia.id, NOW)).rejects.toMatchObject({ code: "group_not_found" });
  });

  it("o aviso de quando o dono sai sem sucessor continua o mesmo", async () => {
    const ana = await makeUser("Ana", "approved", only);
    const bia = await makeUser("Bia", "approved", only);
    const group = await makeGroup(ana.id, [bia.id], "Praia");
    await leaveGroup(db, ana.id, group.id, { confirmDelete: true }, NOW);
    const [notice] = (await listNotifications(db, bia.id, NOW)).filter((n) => n.type === "group_deleted");
    expect(notice.text).toBe("O grupo Praia foi apagado: o dono saiu e ninguém podia herdar.");
    expect(notice.actor?.id).toBe(ana.id);
  });

  it("tira a foto de um grupo e apaga o arquivo", async () => {
    const { ana, praia } = await setup();
    const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#e8590c" } }).png().toBuffer();
    await setGroupPhoto(db, storage, ana.id, praia.id, png);
    expect(await readdir(path.join(dir, "grupos"))).toHaveLength(1);

    await moderateRemoveGroupPhoto(db, storage, praia.id);
    const [row] = await db.select({ photoId: groups.photoId }).from(groups).where(eq(groups.id, praia.id));
    expect(row.photoId).toBeNull();
    expect(await readdir(path.join(dir, "grupos"))).toHaveLength(0);
    await expect(moderateRemoveGroupPhoto(db, storage, "nao-e-uuid")).rejects.toMatchObject({ code: "group_not_found" });
  });
});
