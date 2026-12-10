import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { leaveGroup } from "@/domain/memberships";
import { handleApi, requireApiMember } from "@/lib/api";

/** POST /api/v1/grupos/{id}/sair: sai do grupo (o dono sai pela sucessão, que vem depois). */
export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await leaveGroup(getDb(), user.id, (await params).id);
    return new Response(null, { status: 204 });
  });
}
