import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { supportProposal } from "@/domain/proposals";
import { handleApi, requireApiMember } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

/** PUT /api/v1/propostas/{id}/apoio: apoia uma proposta de local ou data (o criador do rolê decide). */
export function PUT(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await supportProposal(getDb(), user.id, (await params).id, true);
    return new Response(null, { status: 204 });
  });
}

/** DELETE /api/v1/propostas/{id}/apoio: tira o apoio. */
export function DELETE(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await supportProposal(getDb(), user.id, (await params).id, false);
    return new Response(null, { status: 204 });
  });
}
