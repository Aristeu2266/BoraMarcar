import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleApi } from "@/lib/api";
import { deleteSessionCookie, getCurrentSession } from "@/lib/auth/current";
import { invalidateSession } from "@/lib/auth/session";

/** POST /api/v1/auth/sair: encerra a sessão atual (cookie ou Bearer). */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const current = await getCurrentSession();
    if (current) await invalidateSession(getDb(), current.session.id);
    if (current?.via !== "bearer") await deleteSessionCookie();
    return new Response(null, { status: 204 });
  });
}
