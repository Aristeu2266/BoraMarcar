"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { changeMemberStatus, deleteMember, resetMemberPassword } from "@/domain/accounts";
import { runAction, type ActionState } from "@/lib/action";
import { requireAdmin } from "@/lib/auth/current";

const ACTIONS = ["approve", "reject", "disable", "enable"] as const;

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
