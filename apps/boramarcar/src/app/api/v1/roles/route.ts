import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { createEvent } from "@/domain/events";
import { isUuid } from "@/domain/shared";
import { eventDetail, upcomingEvents } from "@/domain/queries";
import { apiJson, handleApi, readJson, requireApiMember, text } from "@/lib/api";
import { apiEventDetail, apiEventSummary } from "@/lib/api-views";

/** GET /api/v1/roles?grupo={id}: próximos rolês dos meus grupos (ou de um grupo). */
export function GET(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const groupId = request.nextUrl.searchParams.get("grupo") ?? undefined;
    if (groupId !== undefined && !isUuid(groupId)) return apiJson({ roles: [] });
    const events = await upcomingEvents(getDb(), user.id, new Date(), { groupId });
    return apiJson({ roles: events.map(apiEventSummary) });
  });
}

/** POST /api/v1/roles: cria um rolê num grupo; quem cria entra com presença marcada. */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const body = await readJson(request);
    const db = getDb();
    const event = await createEvent(db, user.id, {
      groupId: text(body, "grupoId"),
      title: text(body, "nome"),
      description: text(body, "descricao"),
      date: text(body, "data"),
      arrivalTime: text(body, "horario"),
      place: text(body, "local"),
    });
    return apiJson({ role: apiEventDetail((await eventDetail(db, event.id, user.id))!) }, 201);
  });
}
