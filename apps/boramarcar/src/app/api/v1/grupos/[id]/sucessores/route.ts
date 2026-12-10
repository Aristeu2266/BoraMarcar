import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { successorCandidates } from "@/domain/memberships";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

/** GET /api/v1/grupos/{id}/sucessores: quem pode herdar o grupo quando o dono sai (só o dono). */
export function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const people = await successorCandidates(getDb(), user.id, (await params).id);
    return apiJson({ sucessores: people.map((p) => ({ id: p.id, usuario: p.username, nome: p.displayName, corAvatar: p.avatarColor })) });
  });
}
