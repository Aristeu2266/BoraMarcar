import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { eventDetail } from "@/domain/queries";
import { ApiError, apiJson, handleApi, requireApiMember } from "@/lib/api";
import { apiEventDetail } from "@/lib/api-views";

/** GET /api/v1/roles/{id}: o rolê (só para membros do grupo dele). */
export function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const event = await eventDetail(getDb(), (await params).id, user.id);
    if (!event) throw new ApiError(404, "event_not_found", "Rolê não encontrado.");
    return apiJson({ role: apiEventDetail(event) });
  });
}
