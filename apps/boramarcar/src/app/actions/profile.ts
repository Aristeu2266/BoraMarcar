"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { changePassword, updatePrivacy, updateProfile } from "@/domain/accounts";
import { runAction, str, type ActionState } from "@/lib/action";
import { getCurrentSession, requireAdmin, requireMember } from "@/lib/auth/current";

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(async () => {
    await updateProfile(getDb(), user.id, {
      displayName: str(formData, "displayName"),
      avatarColor: str(formData, "avatarColor"),
    });
    return { ok: true, message: "Perfil atualizado." };
  });
  revalidatePath("/", "layout");
  return result;
}

/** Troca de senha de membro ou do admin; encerra as outras sessões. */
export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const current = await getCurrentSession();
  if (!current) return { error: "Sessão expirada. Entre de novo." };
  if (current.user.role === "admin") await requireAdmin();
  else await requireMember();
  const next = str(formData, "next");
  if (next !== str(formData, "confirm")) return { error: "As senhas novas não batem." };
  return runAction(async () => {
    await changePassword(getDb(), current.user.id, { current: str(formData, "current"), next }, current.session.id);
    return { ok: true, message: "Senha trocada. As outras sessões foram encerradas." };
  });
}

export type PrivacyField = "allowNonFriendInvites" | "allowGroupTransfers";

/** Chaves de privacidade do perfil (salvam ao clicar, docs/adr/030 e 031). */
export async function updatePrivacyAction(field: PrivacyField, value: boolean): Promise<ActionState> {
  const user = await requireMember();
  const key = field === "allowGroupTransfers" ? "allowGroupTransfers" : "allowNonFriendInvites";
  const result = await runAction(() => updatePrivacy(getDb(), user.id, { [key]: value === true }));
  revalidatePath("/perfil");
  return result;
}
