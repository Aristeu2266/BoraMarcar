import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, photoIsActive, photoKey, removeGroupPhoto, setGroupPhoto } from "@/domain/group-photos";
import { groupDetail, myGroups } from "@/domain/groups";
import { leaveGroup } from "@/domain/memberships";
import { DiskStorage } from "@/lib/storage";
import { db, makeGroup, makeUser, resetDb } from "./helpers";

const only = { inDefaultGroup: false };
let dir: string;
let storage: DiskStorage;

beforeEach(async () => {
  await resetDb();
  dir = await mkdtemp(path.join(tmpdir(), "bm-fotos-"));
  storage = new DiskStorage(dir);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const image = (format: "png" | "jpeg" | "gif", width = 600, height = 400) =>
  sharp({ create: { width, height, channels: 3, background: "#e8590c" } })
    .toFormat(format)
    .toBuffer();

const files = async () => readdir(path.join(dir, "grupos")).catch(() => [] as string[]);

async function setup() {
  const ana = await makeUser("Ana", "approved", only);
  const bia = await makeUser("Bia", "approved", only);
  const group = await makeGroup(ana.id, [bia.id], "Praia");
  return { ana, bia, group };
}

describe("foto do grupo", () => {
  it("vira um quadrado WebP de 256 px e aparece nos grupos de todos os membros", async () => {
    const { ana, bia, group } = await setup();
    const photoId = await setGroupPhoto(db, storage, ana.id, group.id, await image("png"));
    expect(photoId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const stored = await storage.get(photoKey(photoId));
    const meta = await sharp(stored!).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 256, 256]);
    expect((await myGroups(db, bia.id))[0].photo).toBe(`/arquivos/${photoId}.webp`);
    expect((await groupDetail(db, group.id, bia.id))?.photo).toBe(`/arquivos/${photoId}.webp`);
    expect(await photoIsActive(db, photoId)).toBe(true);
  });

  it("trocar gera um id novo e apaga o arquivo antigo; remover volta para as iniciais", async () => {
    const { ana, group } = await setup();
    const first = await setGroupPhoto(db, storage, ana.id, group.id, await image("jpeg"));
    const second = await setGroupPhoto(db, storage, ana.id, group.id, await image("png", 300, 900));
    expect(second).not.toBe(first);
    expect(await files()).toEqual([`${second}.webp`]);
    expect(await photoIsActive(db, first)).toBe(false);

    await removeGroupPhoto(db, storage, ana.id, group.id);
    expect(await files()).toEqual([]);
    expect((await myGroups(db, ana.id))[0].photo).toBeNull();
  });

  it("só o dono troca, e só JPEG, PNG ou WebP até 5 MB", async () => {
    const { ana, bia, group } = await setup();
    await expect(setGroupPhoto(db, storage, bia.id, group.id, await image("png"))).rejects.toMatchObject({ code: "not_owner" });
    await expect(removeGroupPhoto(db, storage, bia.id, group.id)).rejects.toMatchObject({ code: "not_owner" });
    await expect(setGroupPhoto(db, storage, ana.id, group.id, await image("gif"))).rejects.toMatchObject({ code: "photo_invalid" });
    await expect(setGroupPhoto(db, storage, ana.id, group.id, Buffer.from("não é imagem"))).rejects.toMatchObject({ code: "photo_invalid" });
    await expect(setGroupPhoto(db, storage, ana.id, group.id, Buffer.alloc(MAX_PHOTO_BYTES + 1))).rejects.toMatchObject({
      code: "photo_too_large",
    });
    expect(await files()).toEqual([]);
  });

  it("foto de grupo apagado não é mais entregue", async () => {
    const { ana, group } = await setup();
    const solo = await makeGroup(ana.id, [], "Solo");
    const photoId = await setGroupPhoto(db, storage, ana.id, solo.id, await image("png"));
    await leaveGroup(db, ana.id, solo.id, { confirmDelete: true });
    expect(await photoIsActive(db, photoId)).toBe(false);
    expect(await photoIsActive(db, "../../etc/passwd")).toBe(false);
    expect(group.id).toBeTruthy();
  });

  it("o armazenamento em disco recusa chaves que sairiam da pasta", async () => {
    await expect(storage.put("../fora.webp", Buffer.from("x"))).rejects.toThrow();
    await expect(storage.get("grupos/../../x.webp")).rejects.toThrow();
    expect(await storage.get("grupos/naoexiste.webp")).toBeNull();
  });
});
