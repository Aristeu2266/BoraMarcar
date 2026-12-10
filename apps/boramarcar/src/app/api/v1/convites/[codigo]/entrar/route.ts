import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { joinByInvite } from "@/domain/invites";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

/** POST /api/v1/convites/{codigo}/entrar: entra no grupo pelo link (quem já é membro não gasta uso). */
export function POST(request: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const result = await joinByInvite(getDb(), user.id, (await params).codigo);
    return apiJson({ grupoId: result.groupId, jaEraMembro: result.alreadyMember }, result.alreadyMember ? 200 : 201);
  });
}
