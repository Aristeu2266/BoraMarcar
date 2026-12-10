import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { unbanMember } from "@/domain/memberships";
import { handleApi, requireApiMember } from "@/lib/api";

/** DELETE /api/v1/grupos/{id}/bloqueios/{userId}: desbloqueia (a pessoa precisa de um convite novo para voltar). */
export function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; userId: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { id, userId } = await params;
    await unbanMember(getDb(), user.id, id, userId);
    return new Response(null, { status: 204 });
  });
}
