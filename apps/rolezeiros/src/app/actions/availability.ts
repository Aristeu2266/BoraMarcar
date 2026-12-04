"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { clearAvailability, setAvailability } from "@/domain/availability";
import { runAction, type ActionState } from "@/lib/action";
import { requireMember } from "@/lib/auth/current";

export async function setAvailabilityAction(day: string, availableFrom: string | null): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => setAvailability(getDb(), user.id, { day, availableFrom }));
  revalidatePath("/");
  return result;
}

export async function clearAvailabilityAction(day: string): Promise<ActionState> {
  const user = await requireMember();
  const result = await runAction(() => clearAvailability(getDb(), user.id, day));
  revalidatePath("/");
  return result;
}
