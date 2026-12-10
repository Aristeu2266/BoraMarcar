import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { revokeInviteLink } from "@/domain/invites";
import { handleApi, requireApiMember } from "@/lib/api";

/** DELETE /api/v1/links/{id}: revoga um link de convite (o dono do grupo ou quem criou). */
export function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await revokeInviteLink(getDb(), user.id, (await params).id);
    return new Response(null, { status: 204 });
  });
}
