import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { searchUsers } from "@/domain/friends";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";
import { API_RELATION as RELATION } from "@/lib/api-views";


/** GET /api/v1/usuarios?busca=: pessoas pelo nome de usuário (exato ou começo, 2+ letras). */
export function GET(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const found = await searchUsers(getDb(), user.id, request.nextUrl.searchParams.get("busca") ?? "");
    return apiJson({
      usuarios: found.map((u) => ({ id: u.id, usuario: u.username, nome: u.displayName, corAvatar: u.avatarColor, relacao: RELATION[u.relation] })),
    });
  });
}
