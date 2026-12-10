"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getOrCreateInviteLink, joinByInvite, revokeInviteLink, type InviteExpiry } from "@/domain/invites";
import { runAction, type ActionState } from "@/lib/action";
import { cookieOptions, requireMember } from "@/lib/auth/current";
import { PENDING_INVITE_COOKIE } from "@/lib/invite-cookie";

/* Server actions dos convites: cascas finas sobre domain/invites, como as rotas /api/v1 de convites. */

export interface InviteLinkView {
  id: string;
  code: string;
  expiry: InviteExpiry;
  maxUses: number | null;
  uses: number;
  expiresAt: string | null;
}

/** Meu link ativo do grupo (ou um novo); com settings, é o "Gerar um novo link". */
export async function inviteLinkAction(
  groupId: string,
  settings?: { expiry: string; maxUses: number | null },
): Promise<{ link?: InviteLinkView; error?: string }> {
  const user = await requireMember();
  let link: InviteLinkView | undefined;
  const result = await runAction(async () => {
    const l = await getOrCreateInviteLink(getDb(), user.id, String(groupId), settings);
    link = { id: l.id, code: l.code, expiry: l.expiry, maxUses: l.maxUses, uses: l.uses, expiresAt: l.expiresAt?.toISOString() ?? null };
  });
  revalidatePath(`/grupos/${groupId}/configuracoes`);
  return result?.error ? { error: result.error } : { link };
}

export async function revokeInviteLinkAction(groupId: string, linkId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => revokeInviteLink(getDb(), user.id, String(linkId)));
  revalidatePath(`/grupos/${groupId}/configuracoes`);
  return result;
}

async function clearPendingInvite() {
  (await cookies()).set(PENDING_INVITE_COOKIE, "", { ...cookieOptions(new Date(0)), maxAge: 0 });
}

/** "Entrar no grupo" do modal do convite: entra e abre o grupo. */
export async function joinByInviteAction(code: string): Promise<ActionState> {
  const user = await requireMember();
  let groupId = "";
  const result = await runAction(async () => {
    groupId = (await joinByInvite(getDb(), user.id, String(code))).groupId;
  });
  await clearPendingInvite();
  if (result?.error) return result;
  revalidatePath("/", "layout");
  redirect(`/grupos/${groupId}`);
}

/** "Agora não" (ou fechar o modal): esquece o convite guardado no login. */
export async function dismissInviteAction() {
  await clearPendingInvite();
}
