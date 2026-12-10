"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { processPhoto, removeGroupPhoto, setGroupPhoto } from "@/domain/group-photos";
import { createGroup, setCalendarVisibility, updateGroup, updateGroupPermissions } from "@/domain/groups";
import { banMember, leaveGroup, removeMember, unbanMember } from "@/domain/memberships";
import { runAction, str, type ActionState } from "@/lib/action";
import { requireMember } from "@/lib/auth/current";
import { getStorage } from "@/lib/storage";

/* Server actions dos grupos: cascas finas sobre domain/groups, como as rotas /api/v1/grupos. */

/** Foto escolhida no formulário (campo "photo"), ou null se nenhuma. */
async function photoFrom(formData: FormData) {
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return null;
  return Buffer.from(await file.arrayBuffer());
}

export async function createGroupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  let id = "";
  const result = await runAction(async () => {
    const photo = await photoFrom(formData);
    // Foto inválida para antes de criar o grupo, para não sobrar um grupo sem a foto que a pessoa queria.
    if (photo) await processPhoto(photo);
    const db = getDb();
    const group = await createGroup(db, user.id, { name: str(formData, "name"), description: str(formData, "description") });
    id = group.id;
    if (photo) await setGroupPhoto(db, getStorage(), user.id, group.id, photo);
  });
  if (result?.error) return result;
  revalidatePath("/", "layout");
  redirect(`/grupos/${id}`);
}

export async function updateGroupAction(groupId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(async () => {
    const db = getDb();
    const photo = await photoFrom(formData);
    if (photo) await processPhoto(photo);
    await updateGroup(db, user.id, groupId, { name: str(formData, "name"), description: str(formData, "description") });
    if (photo) await setGroupPhoto(db, getStorage(), user.id, groupId, photo);
    else if (str(formData, "removePhoto") === "1") await removeGroupPhoto(db, getStorage(), user.id, groupId);
    return { ok: true, message: "Grupo atualizado." };
  });
  revalidatePath("/", "layout");
  return result;
}

/** Liga ou desliga um grupo no meu calendário (a caixa ao lado do grupo na barra lateral). */
export async function setCalendarVisibilityAction(groupId: string, visible: boolean): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => setCalendarVisibility(getDb(), user.id, String(groupId), visible === true));
  revalidatePath("/");
  return result;
}

/** Permissões (só o dono). Os membros escolhidos vêm como várias entradas do mesmo nome no formulário. */
export async function updatePermissionsAction(groupId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  const ids = (key: string) => formData.getAll(key).filter((v): v is string => typeof v === "string");
  const result = await runAction(async () => {
    await updateGroupPermissions(getDb(), user.id, groupId, {
      createEventPolicy: str(formData, "createEventPolicy"),
      createInvitePolicy: str(formData, "createInvitePolicy"),
      eventGrantees: ids("eventGrantees"),
      inviteGrantees: ids("inviteGrantees"),
    });
    return { ok: true, message: "Permissões salvas." };
  });
  revalidatePath("/", "layout");
  return result;
}

/** Sair do grupo. O dono passa o grupo para `successorId` ou, sem ninguém para herdar, confirma o apagamento. */
export async function leaveGroupAction(groupId: string, options: { successorId?: string; confirmDelete?: boolean } = {}): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(async () => {
    await leaveGroup(getDb(), user.id, String(groupId), {
      successorId: options.successorId ? String(options.successorId) : undefined,
      confirmDelete: options.confirmDelete === true,
    });
  });
  if (result?.error) return result;
  revalidatePath("/", "layout");
  redirect("/");
}

export async function removeMemberAction(groupId: string, userId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => removeMember(getDb(), user.id, String(groupId), String(userId)));
  revalidatePath("/", "layout");
  return result;
}

export async function banMemberAction(groupId: string, userId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => banMember(getDb(), user.id, String(groupId), String(userId)));
  revalidatePath("/", "layout");
  return result;
}

export async function unbanMemberAction(groupId: string, userId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => unbanMember(getDb(), user.id, String(groupId), String(userId)));
  revalidatePath("/", "layout");
  return result;
}
