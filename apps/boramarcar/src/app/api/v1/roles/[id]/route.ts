import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { changeEventDirectly, updateEventDetails } from "@/domain/events";
import { eventDetail } from "@/domain/queries";
import { ApiError, apiJson, handleApi, readJson, requireApiMember } from "@/lib/api";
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

const opt = (body: Record<string, unknown>, key: string) => (typeof body[key] === "string" ? (body[key] as string) : undefined);

/**
 * PATCH /api/v1/roles/{id} {nome?, descricao?, data?, horario?, local?}: só o criador. Nome e descrição
 * mudam sempre; data, horário e local só direto enquanto ele é o único presente (senão, 409 needs_vote:
 * abra uma proposta). Campos ausentes ficam como estão.
 */
export function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const id = (await params).id;
    const body = await readJson(request);
    const db = getDb();
    const current = await eventDetail(db, id, user.id);
    if (!current) throw new ApiError(404, "event_not_found", "Rolê não encontrado.");
    const nome = opt(body, "nome");
    const descricao = opt(body, "descricao");
    if (nome !== undefined || descricao !== undefined) {
      await updateEventDetails(db, user.id, id, { title: nome ?? current.title, description: descricao ?? current.description });
    }
    const direct = { date: opt(body, "data"), arrivalTime: opt(body, "horario"), place: opt(body, "local") };
    if (direct.date !== undefined || direct.arrivalTime !== undefined || direct.place !== undefined) {
      await changeEventDirectly(db, user.id, id, direct);
    }
    return apiJson({ role: apiEventDetail((await eventDetail(db, id, user.id))!) });
  });
}
