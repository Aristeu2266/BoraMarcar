"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { createGroup, setCalendarVisibility, updateGroup } from "@/domain/groups";
import { runAction, str, type ActionState } from "@/lib/action";
import { requireMember } from "@/lib/auth/current";

/* Server actions dos grupos: cascas finas sobre domain/groups, como as rotas /api/v1/grupos. */

export async function createGroupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  let id = "";
  const result = await runAction(async () => {
    const group = await createGroup(getDb(), user.id, { name: str(formData, "name"), description: str(formData, "description") });
    id = group.id;
  });
  if (result?.error) return result;
  revalidatePath("/", "layout");
  redirect(`/grupos/${id}`);
}

export async function updateGroupAction(groupId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(async () => {
    await updateGroup(getDb(), user.id, groupId, { name: str(formData, "name"), description: str(formData, "description") });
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
