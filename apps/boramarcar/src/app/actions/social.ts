"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { answerFriendRequest, cancelFriendRequest, removeFriend, searchUsers, sendFriendRequest } from "@/domain/friends";
import { answerGroupInvite, inviteCandidates, sendGroupInvite, type InviteCandidate } from "@/domain/group-invites";
import { markAllSeen } from "@/domain/notifications";
import { runAction, type ActionState } from "@/lib/action";
import { requireMember } from "@/lib/auth/current";

/* Server actions do sino, das amizades e do convite no app: cascas finas sobre o domínio, como a API v1. */

export async function markAllSeenAction() {
  const user = await requireMember();
  await markAllSeen(getDb(), user.id);
}

export async function answerGroupInviteAction(inviteId: string, accept: boolean): Promise<ActionState & { groupId?: string }> {
  const user = await requireMember();
  let groupId: string | undefined;
  const result = await runAction(async () => {
    groupId = (await answerGroupInvite(getDb(), user.id, String(inviteId), accept === true)).groupId;
  });
  revalidatePath("/", "layout");
  return { ...result, groupId: accept ? groupId : undefined };
}

export async function answerFriendRequestAction(requestId: string, accept: boolean): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => answerFriendRequest(getDb(), user.id, String(requestId), accept === true));
  revalidatePath("/amigos");
  return result;
}

export async function sendFriendRequestAction(userId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(async () => {
    const outcome = await sendFriendRequest(getDb(), user.id, String(userId));
    return { ok: true, message: outcome === "now_friends" ? "Agora vocês são amigos!" : "Pedido enviado." };
  });
  revalidatePath("/amigos");
  return result;
}

export async function cancelFriendRequestAction(requestId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => cancelFriendRequest(getDb(), user.id, String(requestId)));
  revalidatePath("/amigos");
  return result;
}

export async function removeFriendAction(userId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => removeFriend(getDb(), user.id, String(userId)));
  revalidatePath("/amigos");
  return result;
}

export async function searchUsersAction(query: string) {
  const user = await requireMember();
  return searchUsers(getDb(), user.id, String(query));
}

export async function inviteCandidatesAction(groupId: string, query: string): Promise<{ people?: InviteCandidate[]; error?: string }> {
  const user = await requireMember();
  let people: InviteCandidate[] | undefined;
  const result = await runAction(async () => {
    people = await inviteCandidates(getDb(), user.id, String(groupId), String(query));
  });
  return result?.error ? { error: result.error } : { people };
}

export async function sendGroupInviteAction(groupId: string, userId: string): Promise<ActionState> {
  const user = await requireMember();
  return runAction(async () => {
    await sendGroupInvite(getDb(), user.id, String(groupId), String(userId));
  });
}
