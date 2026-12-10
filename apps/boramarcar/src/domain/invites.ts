import { randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { groupInviteLinks, groupInvites, groupMembers, groups, users } from "@/db/schema";
import { fail } from "./errors";
import { assertMember, groupPhotoPath, hasGroupPermission, isMember } from "./groups";
import { isBanned } from "./memberships";
import { isUuid } from "./shared";
import { DEFAULT_EXPIRY, INVITE_EXPIRY, INVITE_MAX_USES, type InviteExpiry, type InviteMaxUses } from "@/lib/invite-options";

export { DEFAULT_EXPIRY, INVITE_EXPIRY, INVITE_MAX_USES, type InviteExpiry, type InviteMaxUses };

/*
 * Links de convite (docs/adr/029): /boramarcar/convite/<código>. Quem tem o link entra direto no grupo,
 * depois de confirmar. As opções são as do Discord, na mesma ordem. Cada pessoa reaproveita o próprio
 * link ativo do grupo; "Gerar um novo link" só cria outro código quando a configuração muda.
 */

export interface InviteSettings {
  expiry: InviteExpiry;
  maxUses: InviteMaxUses;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const CODE_LENGTH = 8;

function newCode() {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

export function isInviteCode(value: string) {
  return /^[A-Za-z0-9]{8}$/.test(value);
}

function parseSettings(input: { expiry?: string; maxUses?: number | null }): InviteSettings {
  const expiry = INVITE_EXPIRY.find((o) => o.key === (input.expiry ?? DEFAULT_EXPIRY));
  if (!expiry) fail("invalid", "Opção de expiração inválida.");
  const maxUses = input.maxUses === undefined ? null : input.maxUses;
  if (!(INVITE_MAX_USES as readonly (number | null)[]).includes(maxUses)) fail("invalid", "Opção de número de usos inválida.");
  return { expiry: expiry.key, maxUses: maxUses as InviteMaxUses };
}

function expiryKey(seconds: number | null): InviteExpiry {
  return INVITE_EXPIRY.find((o) => o.seconds === seconds)?.key ?? DEFAULT_EXPIRY;
}

/** Link que ainda vale: não revogado, não expirado e com usos sobrando. */
function validAt(now: Date) {
  return and(
    isNull(groupInviteLinks.revokedAt),
    or(isNull(groupInviteLinks.expiresAt), gt(groupInviteLinks.expiresAt, now)),
    or(isNull(groupInviteLinks.maxUses), sql`${groupInviteLinks.uses} < ${groupInviteLinks.maxUses}`),
  );
}

export interface InviteLink {
  id: string;
  code: string;
  groupId: string;
  createdBy: { id: string; displayName: string; avatarColor: string };
  uses: number;
  maxUses: number | null;
  expiry: InviteExpiry;
  expiresAt: Date | null;
  createdAt: Date;
}

const linkColumns = {
  id: groupInviteLinks.id,
  code: groupInviteLinks.code,
  groupId: groupInviteLinks.groupId,
  uses: groupInviteLinks.uses,
  maxUses: groupInviteLinks.maxUses,
  maxAgeSeconds: groupInviteLinks.maxAgeSeconds,
  expiresAt: groupInviteLinks.expiresAt,
  createdAt: groupInviteLinks.createdAt,
  creatorId: users.id,
  creatorName: users.displayName,
  creatorColor: users.avatarColor,
};

function toLink(r: {
  id: string;
  code: string;
  groupId: string;
  uses: number;
  maxUses: number | null;
  maxAgeSeconds: number | null;
  expiresAt: Date | null;
  createdAt: Date;
  creatorId: string;
  creatorName: string;
  creatorColor: string;
}): InviteLink {
  return {
    id: r.id,
    code: r.code,
    groupId: r.groupId,
    createdBy: { id: r.creatorId, displayName: r.creatorName, avatarColor: r.creatorColor },
    uses: r.uses,
    maxUses: r.maxUses,
    expiry: expiryKey(r.maxAgeSeconds),
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  };
}

export async function assertCanInvite(db: DbOrTx, userId: string, groupId: string) {
  if (!isUuid(groupId)) fail("group_not_found", "Grupo não encontrado.");
  await assertMember(db, groupId, userId);
  const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!(await hasGroupPermission(db, group, userId, "create_invite"))) {
    fail("cannot_invite", "Nesse grupo, só algumas pessoas criam convites.");
  }
}

async function myValidLink(db: DbOrTx, userId: string, groupId: string, now: Date) {
  const [row] = await db
    .select(linkColumns)
    .from(groupInviteLinks)
    .innerJoin(users, eq(users.id, groupInviteLinks.createdBy))
    .where(and(eq(groupInviteLinks.groupId, groupId), eq(groupInviteLinks.createdBy, userId), validAt(now)))
    .orderBy(desc(groupInviteLinks.createdAt))
    .limit(1);
  return row ? toLink(row) : null;
}

/**
 * Link que aparece ao abrir "Convidar": o meu link ativo do grupo, ou um novo com a configuração padrão
 * (7 dias, ilimitado). Com settings, é o "Gerar um novo link": reaproveita o meu link ativo se ele já tem
 * essa configuração, senão cria outro (os antigos continuam valendo até expirar ou serem revogados).
 */
export async function getOrCreateInviteLink(
  db: Db,
  userId: string,
  groupId: string,
  settingsInput?: { expiry?: string; maxUses?: number | null },
  now = new Date(),
): Promise<InviteLink> {
  const settings = settingsInput ? parseSettings(settingsInput) : null;
  await assertCanInvite(db, userId, groupId);
  const current = await myValidLink(db, userId, groupId, now);
  if (current && (!settings || (current.expiry === settings.expiry && current.maxUses === settings.maxUses))) return current;

  const { expiry, maxUses } = settings ?? { expiry: DEFAULT_EXPIRY, maxUses: null };
  const seconds = INVITE_EXPIRY.find((o) => o.key === expiry)!.seconds;
  for (let attempt = 0; attempt < 5; attempt++) {
    const [created] = await db
      .insert(groupInviteLinks)
      .values({
        groupId,
        code: newCode(),
        createdBy: userId,
        maxUses,
        maxAgeSeconds: seconds,
        expiresAt: seconds === null ? null : new Date(now.getTime() + seconds * 1000),
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: groupInviteLinks.id });
    if (created) {
      const link = await linkById(db, created.id);
      return link!;
    }
  }
  throw new Error("Não deu para gerar um código de convite único.");
}

async function linkById(db: DbOrTx, id: string) {
  const [row] = await db
    .select(linkColumns)
    .from(groupInviteLinks)
    .innerJoin(users, eq(users.id, groupInviteLinks.createdBy))
    .where(eq(groupInviteLinks.id, id))
    .limit(1);
  return row ? toLink(row) : null;
}

/** Links que ainda valem: o dono vê todos; os outros membros, só os seus. */
export async function listInviteLinks(db: DbOrTx, viewerId: string, groupId: string, now = new Date()) {
  if (!isUuid(groupId)) fail("group_not_found", "Grupo não encontrado.");
  await assertMember(db, groupId, viewerId);
  const [group] = await db.select({ ownerId: groups.ownerId }).from(groups).where(eq(groups.id, groupId)).limit(1);
  const rows = await db
    .select(linkColumns)
    .from(groupInviteLinks)
    .innerJoin(users, eq(users.id, groupInviteLinks.createdBy))
    .where(
      and(
        eq(groupInviteLinks.groupId, groupId),
        validAt(now),
        group.ownerId === viewerId ? undefined : eq(groupInviteLinks.createdBy, viewerId),
      ),
    )
    .orderBy(desc(groupInviteLinks.createdAt));
  return rows.map(toLink);
}

/** Revoga um link: o dono do grupo ou quem criou. */
export async function revokeInviteLink(db: Db, viewerId: string, linkId: string, now = new Date()) {
  if (!isUuid(linkId)) fail("invite_not_found", "Convite não encontrado.");
  await db.transaction(async (tx) => {
    const [link] = await tx
      .select({ groupId: groupInviteLinks.groupId, createdBy: groupInviteLinks.createdBy, ownerId: groups.ownerId })
      .from(groupInviteLinks)
      .innerJoin(groups, and(eq(groups.id, groupInviteLinks.groupId), isNull(groups.deletedAt)))
      .where(eq(groupInviteLinks.id, linkId))
      .for("update", { of: groupInviteLinks })
      .limit(1);
    if (!link || !(await isMember(tx, link.groupId, viewerId))) fail("invite_not_found", "Convite não encontrado.");
    if (link.ownerId !== viewerId && link.createdBy !== viewerId) {
      fail("cannot_revoke", "Só o dono do grupo e quem criou o convite podem revogá-lo.");
    }
    await tx.update(groupInviteLinks).set({ revokedAt: now }).where(and(eq(groupInviteLinks.id, linkId), isNull(groupInviteLinks.revokedAt)));
  });
}

type LinkRow = { id: string; groupId: string; uses: number; maxUses: number | null; expiresAt: Date | null; revokedAt: Date | null };

/** Motivo claro para cada link que não vale mais. */
function assertUsable(link: LinkRow | undefined, now: Date): asserts link is LinkRow {
  if (!link) fail("invite_not_found", "Esse convite não existe ou o grupo foi apagado.");
  if (link.revokedAt) fail("invite_revoked", "Esse convite foi revogado. Peça um link novo.");
  if (link.expiresAt && link.expiresAt <= now) fail("invite_expired", "Esse convite expirou. Peça um link novo.");
  if (link.maxUses !== null && link.uses >= link.maxUses) fail("invite_used_up", "Esse convite já foi usado o máximo de vezes. Peça um link novo.");
}

const BANNED = "Você não pode entrar nesse grupo.";

export interface InvitePreview {
  group: { id: string; name: string; description: string; memberCount: number; photo: string | null };
  /** ok = pode entrar; member = já está no grupo. */
  state: "ok" | "member";
}

/** O que o modal "Entrar no grupo?" mostra. Sem viewerId (deslogado), só confere o link. */
export async function previewInvite(db: DbOrTx, code: string, viewerId: string | null, now = new Date()): Promise<InvitePreview> {
  if (!isInviteCode(code)) fail("invite_not_found", "Esse convite não existe ou o grupo foi apagado.");
  const memberCount = sql<number>`(select count(*)::int from ${groupMembers} gm where gm.group_id = ${groups.id})`;
  const [row] = await db
    .select({
      id: groupInviteLinks.id,
      groupId: groups.id,
      uses: groupInviteLinks.uses,
      maxUses: groupInviteLinks.maxUses,
      expiresAt: groupInviteLinks.expiresAt,
      revokedAt: groupInviteLinks.revokedAt,
      name: groups.name,
      description: groups.description,
      photoId: groups.photoId,
      memberCount,
    })
    .from(groupInviteLinks)
    .innerJoin(groups, and(eq(groups.id, groupInviteLinks.groupId), isNull(groups.deletedAt)))
    .where(eq(groupInviteLinks.code, code))
    .limit(1);
  const group = row && {
    id: row.groupId,
    name: row.name,
    description: row.description,
    memberCount: row.memberCount,
    photo: groupPhotoPath(row.photoId),
  };
  // Quem já é membro vê "Você já está no grupo", mesmo com o link vencido.
  if (row && viewerId && (await isMember(db, row.groupId, viewerId))) return { group: group!, state: "member" };
  assertUsable(row, now);
  if (viewerId && (await isBanned(db, row.groupId, viewerId))) fail("group_banned", BANNED);
  return { group: group!, state: "ok" };
}

/** Entra no grupo pelo link. Quem já é membro só recebe o grupo de volta, sem gastar um uso. */
export async function joinByInvite(db: Db, userId: string, code: string, now = new Date()) {
  if (!isInviteCode(code)) fail("invite_not_found", "Esse convite não existe ou o grupo foi apagado.");
  return db.transaction(async (tx) => {
    const [link] = await tx
      .select({
        id: groupInviteLinks.id,
        groupId: groupInviteLinks.groupId,
        uses: groupInviteLinks.uses,
        maxUses: groupInviteLinks.maxUses,
        expiresAt: groupInviteLinks.expiresAt,
        revokedAt: groupInviteLinks.revokedAt,
      })
      .from(groupInviteLinks)
      .innerJoin(groups, and(eq(groups.id, groupInviteLinks.groupId), isNull(groups.deletedAt)))
      .where(eq(groupInviteLinks.code, code))
      .for("update", { of: groupInviteLinks })
      .limit(1);
    if (link && (await isMember(tx, link.groupId, userId))) return { groupId: link.groupId, alreadyMember: true };
    assertUsable(link, now);
    if (await isBanned(tx, link.groupId, userId)) fail("group_banned", BANNED);
    await tx.insert(groupMembers).values({ groupId: link.groupId, userId, joinedAt: now });
    // Convites abertos pelo app para esse grupo não fazem mais sentido.
    await tx
      .delete(groupInvites)
      .where(and(eq(groupInvites.groupId, link.groupId), eq(groupInvites.toUserId, userId), eq(groupInvites.status, "pending")));
    await tx.update(groupInviteLinks).set({ uses: sql`${groupInviteLinks.uses} + 1` }).where(eq(groupInviteLinks.id, link.id));
    return { groupId: link.groupId, alreadyMember: false };
  });
}
