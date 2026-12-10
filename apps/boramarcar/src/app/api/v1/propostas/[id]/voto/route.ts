import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { voteOnTimeProposal } from "@/domain/proposals";
import { ApiError, handleApi, readJson, requireApiMember, text } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

/** PUT /api/v1/propostas/{id}/voto {"voto": "a_favor" | "contra"}: vota numa proposta de horário (só quem vai). */
export function PUT(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const voto = text(await readJson(request), "voto");
    if (voto !== "a_favor" && voto !== "contra") throw new ApiError(422, "invalid", "voto deve ser a_favor ou contra.");
    await voteOnTimeProposal(getDb(), user.id, (await params).id, voto === "a_favor" ? "for" : "against");
    return new Response(null, { status: 204 });
  });
}

/** DELETE /api/v1/propostas/{id}/voto: tira o voto. */
export function DELETE(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await voteOnTimeProposal(getDb(), user.id, (await params).id, null);
    return new Response(null, { status: 204 });
  });
}
