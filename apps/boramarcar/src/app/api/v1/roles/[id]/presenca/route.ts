import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { joinEvent, leaveEvent } from "@/domain/events";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

/** PUT /api/v1/roles/{id}/presenca: marca presença ("Eu vou!"). */
export function PUT(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await joinEvent(getDb(), user.id, (await params).id);
    return new Response(null, { status: 204 });
  });
}

/**
 * DELETE /api/v1/roles/{id}/presenca?confirmarApagar=true: desmarca presença.
 * Criador sozinho precisa confirmar, e o rolê é apagado (409 confirm_delete_required sem confirmação).
 */
export function DELETE(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const confirmDelete = request.nextUrl.searchParams.get("confirmarApagar") === "true";
    const result = await leaveEvent(getDb(), user.id, (await params).id, { confirmDelete });
    const resultado = { left: "saiu", transferred: "coroa_passada", deleted: "role_apagado" }[result.outcome];
    return apiJson({ resultado, ...(result.outcome === "transferred" ? { novoCriadorId: result.newCreatorId } : {}) });
  });
}
