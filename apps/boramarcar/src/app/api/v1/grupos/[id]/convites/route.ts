import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { sendGroupInvite } from "@/domain/group-invites";
import { apiJson, handleApi, readJson, requireApiMember, text } from "@/lib/api";

/** POST /api/v1/grupos/{id}/convites {"usuarioId"}: convida pelo app; a pessoa responde no sino. */
export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const body = await readJson(request);
    const { sent } = await sendGroupInvite(getDb(), user.id, (await params).id, text(body, "usuarioId"));
    return apiJson({ convidado: true, jaEstavaConvidado: !sent }, sent ? 201 : 200);
  });
}
