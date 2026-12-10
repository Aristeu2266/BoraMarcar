import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { answerFriendRequest } from "@/domain/friends";
import { handleApi, requireApiMember } from "@/lib/api";

/** POST /api/v1/amigos/pedidos/{id}/recusar */
export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await answerFriendRequest(getDb(), user.id, (await params).id, false);
    return new Response(null, { status: 204 });
  });
}
