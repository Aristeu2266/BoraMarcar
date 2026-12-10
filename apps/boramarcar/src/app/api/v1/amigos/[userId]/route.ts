import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { removeFriend } from "@/domain/friends";
import { handleApi, requireApiMember } from "@/lib/api";

/** DELETE /api/v1/amigos/{userId}: desfaz a amizade (sem aviso ao outro). */
export function DELETE(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await removeFriend(getDb(), user.id, (await params).userId);
    return new Response(null, { status: 204 });
  });
}
