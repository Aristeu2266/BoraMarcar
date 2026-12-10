import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { createProposal, type ProposalInput } from "@/domain/proposals";
import { eventDetail } from "@/domain/queries";
import { ApiError, apiJson, handleApi, readJson, requireApiMember, text } from "@/lib/api";
import { apiProposal } from "@/lib/api-views";

/**
 * POST /api/v1/roles/{id}/propostas: propõe mudar o rolê (só quem vai, com mais alguém presente).
 * {"campo": "horario", "valor": "20:00"} | {"campo": "local", "valor": "Bar do Zé"} |
 * {"campo": "data", "data": "2026-12-20", "horario"?: "19:00"}. Quem propõe já vota a favor; uma proposta
 * aberta igual recebe o voto em vez de abrir outra (`juntou: true`).
 */
export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const id = (await params).id;
    const body = await readJson(request);
    const campo = text(body, "campo");
    let input: ProposalInput;
    if (campo === "horario") input = { field: "time", value: text(body, "valor") };
    else if (campo === "local") input = { field: "place", value: text(body, "valor") };
    else if (campo === "data") input = { field: "date", date: text(body, "data"), time: text(body, "horario") || null };
    else throw new ApiError(422, "invalid", "campo deve ser horario, local ou data.");
    const db = getDb();
    const created = await createProposal(db, user.id, id, input);
    const event = await eventDetail(db, id, user.id);
    const view = [...(event?.openProposals ?? []), ...(event?.closedProposals ?? [])].find((p) => p.id === created.id);
    return apiJson({ proposta: view ? apiProposal(view) : { id: created.id }, juntou: created.merged }, created.merged ? 200 : 201);
  });
}
