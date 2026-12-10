import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { cancelFriendRequest } from "@/domain/friends";
import { handleApi, requireApiMember } from "@/lib/api";

/** DELETE /api/v1/amigos/pedidos/{id}: cancela um pedido que eu mandei. */
export function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await cancelFriendRequest(getDb(), user.id, (await params).id);
    return new Response(null, { status: 204 });
  });
}
