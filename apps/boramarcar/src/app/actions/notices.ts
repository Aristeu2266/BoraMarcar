"use server";

import { getDb } from "@/db";
import { markNoticesSeen } from "@/domain/notifications";
import { requireMember } from "@/lib/auth/current";

export async function markNoticesSeenAction(ids: number[]) {
  const user = await requireMember();
  if (!Array.isArray(ids)) return;
  const clean = ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, 100);
  await markNoticesSeen(getDb(), user.id, clean);
}
