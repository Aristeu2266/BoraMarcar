import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { inviteCandidates } from "@/domain/group-invites";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

/** GET /api/v1/grupos/{id}/convidaveis?busca=: quem dá para convidar (amigos primeiro, depois quem divide grupo). */
export function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const people = await inviteCandidates(getDb(), user.id, (await params).id, request.nextUrl.searchParams.get("busca") ?? "");
    return apiJson({
      pessoas: people.map((p) => ({
        id: p.id,
        usuario: p.username,
        nome: p.displayName,
        corAvatar: p.avatarColor,
        amigo: p.friend,
        grupoEmComum: p.sharedGroup,
        convidado: p.invited,
      })),
    });
  });
}
