import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { setCalendarVisibility } from "@/domain/groups";
import { ApiError, apiJson, handleApi, readJson, requireApiMember } from "@/lib/api";

/** PATCH /api/v1/grupos/{id}/membros/eu: liga ou desliga o grupo no meu calendário (docs/adr/028). */
export function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { id } = await params;
    const body = await readJson(request);
    if (typeof body.visivelNoCalendario !== "boolean") throw new ApiError(422, "invalid", "Envie visivelNoCalendario (true ou false).");
    await setCalendarVisibility(getDb(), user.id, id, body.visivelNoCalendario);
    return apiJson({ grupoId: id, visivelNoCalendario: body.visivelNoCalendario });
  });
}
