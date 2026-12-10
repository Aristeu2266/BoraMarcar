import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { answerGroupInvite } from "@/domain/group-invites";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

/** POST /api/v1/convites-app/{id}/recusar: responde a um convite para grupo recebido pelo app. */
export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { groupId } = await answerGroupInvite(getDb(), user.id, (await params).id, false);
    return apiJson({ grupoId: groupId });
  });
}
