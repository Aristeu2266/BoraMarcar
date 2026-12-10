import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import sharp from "sharp";
import type { Db, DbOrTx } from "@/db";
import { groups } from "@/db/schema";
import type { FileStorage } from "@/lib/storage";
import { fail } from "./errors";
import { assertMember, lockGroup } from "./groups";

/*
 * Foto do grupo (docs/adr/032). Só o dono troca. A foto enviada vira um quadrado WebP de 256 px (o
 * original não é guardado) com um id aleatório novo a cada troca, então o cache longo nunca mostra a
 * foto antiga.
 */

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_SIZE = 256;
const ACCEPTED = new Set(["jpeg", "png", "webp"]);
const PHOTO_ID = /^[A-Za-z0-9_-]{22}$/;

export const photoKey = (photoId: string) => `grupos/${photoId}.webp`;
export const isPhotoId = (value: string) => PHOTO_ID.test(value);

/** Confere e converte: JPEG, PNG ou WebP até 5 MB; sai quadrado, girado pelo EXIF, em WebP. */
export async function processPhoto(data: Buffer) {
  if (data.length === 0) fail("photo_invalid", "Escolha uma foto.");
  if (data.length > MAX_PHOTO_BYTES) fail("photo_too_large", "A foto pode ter até 5 MB.");
  let format: string | undefined;
  try {
    format = (await sharp(data).metadata()).format;
  } catch {
    fail("photo_invalid", "Não deu para ler essa imagem. Use JPEG, PNG ou WebP.");
  }
  if (!format || !ACCEPTED.has(format)) fail("photo_invalid", "Use uma foto em JPEG, PNG ou WebP.");
  return sharp(data, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: "cover", position: "attention" })
    .webp({ quality: 82 })
    .toBuffer();
}

/** Grupo travado, conferindo que quem pede é o dono. */
async function lockOwnedGroup(tx: DbOrTx, userId: string, groupId: string) {
  const group = await lockGroup(tx, groupId);
  await assertMember(tx, groupId, userId);
  if (group.ownerId !== userId) fail("not_owner", "Só o dono do grupo troca a foto.");
  return group;
}

/** Troca a foto do grupo. Devolve o id novo. */
export async function setGroupPhoto(db: Db, storage: FileStorage, userId: string, groupId: string, data: Buffer) {
  // Confere a permissão antes do trabalho pesado de converter a imagem.
  await db.transaction((tx) => lockOwnedGroup(tx, userId, groupId));
  const webp = await processPhoto(data);
  const photoId = randomBytes(16).toString("base64url");
  await storage.put(photoKey(photoId), webp);
  let old: string | null;
  try {
    old = await db.transaction(async (tx) => {
      const group = await lockOwnedGroup(tx, userId, groupId);
      await tx.update(groups).set({ photoId }).where(eq(groups.id, groupId));
      return group.photoId;
    });
  } catch (error) {
    await storage.remove(photoKey(photoId));
    throw error;
  }
  // A foto antiga só sai depois de o banco apontar para a nova.
  if (old) await storage.remove(photoKey(old));
  return photoId;
}

/** Volta para as iniciais. */
export async function removeGroupPhoto(db: Db, storage: FileStorage, userId: string, groupId: string) {
  const old = await db.transaction(async (tx) => {
    const group = await lockOwnedGroup(tx, userId, groupId);
    if (group.photoId) await tx.update(groups).set({ photoId: null }).where(eq(groups.id, groupId));
    return group.photoId;
  });
  if (old) await storage.remove(photoKey(old));
}

/** A foto existe e é de um grupo ativo (a rota pública só entrega essas). */
export async function photoIsActive(db: Db, photoId: string) {
  if (!isPhotoId(photoId)) return false;
  const [row] = await db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.photoId, photoId), isNull(groups.deletedAt)))
    .limit(1);
  return !!row;
}
