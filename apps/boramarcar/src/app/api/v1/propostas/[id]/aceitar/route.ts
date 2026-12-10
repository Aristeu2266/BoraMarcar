import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { decideProposal } from "@/domain/proposals";
import { handleApi, requireApiMember } from "@/lib/api";

/** POST /api/v1/propostas/{id}/aceitar: o criador do rolê aceita uma proposta de local ou data. */
export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await decideProposal(getDb(), user.id, (await params).id, true);
    return new Response(null, { status: 204 });
  });
}
