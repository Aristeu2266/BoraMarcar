"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { changeMemberStatus, resetMemberPassword } from "@/domain/accounts";
import { runAction, type ActionState } from "@/lib/action";
import { requireAdmin } from "@/lib/auth/current";

export async function memberStatusAction(userId: string, action: "approve" | "reject" | "disable" | "enable"): Promise<ActionState> {
  await requireAdmin();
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
