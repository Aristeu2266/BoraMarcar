import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { setCalendarVisibility } from "@/domain/groups";
import { removeMember } from "@/domain/memberships";
import { ApiError, apiJson, handleApi, readJson, requireApiMember } from "@/lib/api";

type Params = { params: Promise<{ id: string; userId: string }> };

/** PATCH /api/v1/grupos/{id}/membros/eu: liga ou desliga o grupo no meu calendário (docs/adr/028). */
export function PATCH(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { id, userId } = await params;
    if (userId !== "eu") throw new ApiError(404, "not_found", "Só dá para mudar as suas próprias opções: use membros/eu.");
    const body = await readJson(request);
    if (typeof body.visivelNoCalendario !== "boolean") throw new ApiError(422, "invalid", "Envie visivelNoCalendario (true ou false).");
    await setCalendarVisibility(getDb(), user.id, id, body.visivelNoCalendario);
    return apiJson({ grupoId: id, visivelNoCalendario: body.visivelNoCalendario });
  });
}

/** DELETE /api/v1/grupos/{id}/membros/{userId}: o dono remove alguém do grupo. */
export function DELETE(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { id, userId } = await params;
    await removeMember(getDb(), user.id, id, userId);
    return new Response(null, { status: 204 });
  });
}
