import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { banMember, listBans } from "@/domain/memberships";
import { apiJson, handleApi, readJson, requireApiMember, text } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/grupos/{id}/bloqueios: quem está bloqueado (só o dono). */
export function GET(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const bans = await listBans(getDb(), user.id, (await params).id);
    return apiJson({
      bloqueados: bans.map((b) => ({ id: b.id, nome: b.displayName, corAvatar: b.avatarColor, usuario: b.username, bloqueadoEm: b.bannedAt.toISOString() })),
    });
  });
}

/** POST /api/v1/grupos/{id}/bloqueios {"usuarioId"}: bloqueia (e remove do grupo). */
export function POST(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const body = await readJson(request);
    await banMember(getDb(), user.id, (await params).id, text(body, "usuarioId"));
    return new Response(null, { status: 204 });
  });
}
