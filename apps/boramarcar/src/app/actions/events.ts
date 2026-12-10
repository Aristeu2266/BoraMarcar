"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { postComment } from "@/domain/comments";
import { changeEventDirectly, createEvent, joinEvent, leaveEvent, updateEventDetails } from "@/domain/events";
import {
  createProposal,
  decideProposal,
  type ProposalInput,
  supportProposal,
  voteOnTimeProposal,
} from "@/domain/proposals";
import { runAction, str, type ActionState } from "@/lib/action";
import { requireMember } from "@/lib/auth/current";

/*
 * Server Actions dos rolês. Cada uma revalida a sessão e delega para o domínio,
 * que confere todas as permissões e regras (RNF09: nunca só na interface).
 */

function refresh(eventId: string) {
  revalidatePath(`/roles/${eventId}`);
  revalidatePath("/");
}

export async function createEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  let id = "";
  const result = await runAction(async () => {
    const event = await createEvent(getDb(), user.id, {
      groupId: str(formData, "groupId"),
      title: str(formData, "title"),
      description: str(formData, "description"),
      date: str(formData, "date"),
      arrivalTime: str(formData, "arrivalTime"),
      place: str(formData, "place"),
    });
    id = event.id;
  });
  if (result?.error) return result;
  revalidatePath("/");
  redirect(`/roles/${id}`);
}

export async function updateDetailsAction(eventId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(async () => {
    await updateEventDetails(getDb(), user.id, eventId, {
      title: str(formData, "title"),
      description: str(formData, "description"),
    });
    return { ok: true, message: "Salvo." };
  });
  refresh(eventId);
  return result;
}

export async function changeDirectlyAction(eventId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(async () => {
    // Cada submenu manda só os campos dele (data e horário juntos, ou só horário, ou só local).
    const opt = (key: string) => (formData.has(key) ? str(formData, key) : undefined);
    await changeEventDirectly(getDb(), user.id, eventId, {
      date: opt("date"),
      arrivalTime: opt("arrivalTime"),
      place: opt("place"),
    });
    return { ok: true, message: "Alterado." };
  });
  refresh(eventId);
  return result;
}

export async function joinAction(eventId: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => joinEvent(getDb(), user.id, eventId));
  refresh(eventId);
  return result;
}

export async function leaveAction(eventId: string, confirmDelete: boolean): Promise<ActionState> {
  const user = await requireMember();
  let deleted = false;
  const result = await runAction(async () => {
    const outcome = await leaveEvent(getDb(), user.id, eventId, { confirmDelete: confirmDelete === true });
    deleted = outcome.outcome === "deleted";
  });
  if (deleted) {
    revalidatePath("/");
    redirect("/");
  }
  refresh(eventId);
  return result;
}

export async function proposeAction(eventId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireMember();
  const field = str(formData, "field");
  const input: ProposalInput =
    field === "date"
      ? { field, date: str(formData, "date"), time: str(formData, "arrivalTime") || null }
      : field === "place"
        ? { field, value: str(formData, "place") }
        : { field: "time", value: str(formData, "arrivalTime") };
  const result = await runAction(async () => {
    const proposal = await createProposal(getDb(), user.id, eventId, input);
    const message =
      proposal.status === "accepted"
        ? "Seu voto completou a maioria: o horário mudou."
        : proposal.merged
          ? "Já tinha uma proposta aberta igual: contamos seu voto a favor nela."
          : "Proposta aberta com seu voto a favor. Avisamos quem vai.";
    return { ok: true, message };
  });
  refresh(eventId);
  return result;
}

export async function voteTimeAction(eventId: string, proposalId: string, vote: "for" | "against" | null): Promise<ActionState> {
  const user = await requireMember();
  if (vote !== null && vote !== "for" && vote !== "against") return { error: "Voto inválido." };
  const result = await runAction(() => voteOnTimeProposal(getDb(), user.id, proposalId, vote));
  refresh(eventId);
  return result;
}

export async function supportAction(eventId: string, proposalId: string, support: boolean): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => supportProposal(getDb(), user.id, proposalId, support === true));
  refresh(eventId);
  return result;
}

export async function decideAction(eventId: string, proposalId: string, accept: boolean): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => decideProposal(getDb(), user.id, proposalId, accept === true));
  refresh(eventId);
  return result;
}

export async function postCommentAction(eventId: string, body: string): Promise<ActionState> {
  const user = await requireMember();
  return runAction(async () => {
    await postComment(getDb(), user.id, eventId, typeof body === "string" ? body : "");
  });
}
