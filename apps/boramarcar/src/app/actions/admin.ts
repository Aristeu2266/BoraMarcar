"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { changeMemberStatus, deleteMember, resetMemberPassword } from "@/domain/accounts";
import { moderateDeleteGroup, moderateRemoveGroupPhoto } from "@/domain/moderation";
import { runAction, type ActionState } from "@/lib/action";
import { requireAdmin } from "@/lib/auth/current";
import { getStorage } from "@/lib/storage";

const ACTIONS = ["disable", "enable"] as const;

export async function memberStatusAction(userId: string, action: (typeof ACTIONS)[number]): Promise<ActionState> {
  await requireAdmin();
  if (!ACTIONS.includes(action)) return { error: "Ação inválida." };
  const result = await runAction(() => changeMemberStatus(getDb(), userId, action));
  revalidatePath("/admin");
  return result;
}

export async function resetPasswordAction(userId: string): Promise<ActionState> {
  await requireAdmin();
  return runAction(async () => {
    const temporary = await resetMemberPassword(getDb(), userId);
    return { ok: true, message: temporary };
  });
}

export async function deleteMemberAction(userId: string): Promise<ActionState> {
  await requireAdmin();
  const result = await runAction(() => deleteMember(getDb(), userId));
  revalidatePath("/admin");
  return result;
}

/** Painel de moderação (docs/adr/034): apagar um grupo. Os membros são avisados no sino. */
export async function moderateDeleteGroupAction(groupId: string): Promise<ActionState> {
  const { user } = await requireAdmin();
  const result = await runAction(() => moderateDeleteGroup(getDb(), user.id, groupId));
  revalidatePath("/admin");
  return result;
}

/** Painel de moderação: tirar a foto de um grupo (volta às iniciais). */
export async function moderateRemoveGroupPhotoAction(groupId: string): Promise<ActionState> {
  await requireAdmin();
  const result = await runAction(() => moderateRemoveGroupPhoto(getDb(), getStorage(), groupId));
  revalidatePath("/admin");
  return result;
}
