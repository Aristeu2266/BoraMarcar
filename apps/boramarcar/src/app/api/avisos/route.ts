import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { unseenNotices } from "@/domain/notifications";
import { getCurrentSession } from "@/lib/auth/current";

/** Avisos pendentes, consultados periodicamente pelo pop-up (docs/adr/009). */
export async function GET() {
  const current = await getCurrentSession();
  if (!current || current.user.role !== "member" || current.user.status !== "approved") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const notices = await unseenNotices(getDb(), current.user.id);
  return NextResponse.json({ notices }, { headers: { "Cache-Control": "no-store" } });
}
