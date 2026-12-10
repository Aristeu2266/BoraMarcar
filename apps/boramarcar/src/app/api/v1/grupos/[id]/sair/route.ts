import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { leaveGroup } from "@/domain/memberships";
import { apiJson, handleApi, requireApiMember } from "@/lib/api";

const OUTCOME = { left: "saiu", transferred: "transferido", deleted: "apagado" } as const;

/**
 * POST /api/v1/grupos/{id}/sair {"sucessorId"?, "confirmarApagar"?}: sai do grupo. O dono passa o grupo para
 * um sucessor (GET /grupos/{id}/sucessores) ou, sem ninguém para herdar, confirma que o grupo será apagado.
 */
export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    // Corpo opcional: quem não é dono pode chamar sem nada.
    const body = request.headers.get("content-type")?.toLowerCase().startsWith("application/json")
      ? ((await request.json().catch(() => ({}))) as Record<string, unknown>)
      : {};
    const result = await leaveGroup(getDb(), user.id, (await params).id, {
      successorId: typeof body.sucessorId === "string" ? body.sucessorId : undefined,
      confirmDelete: body.confirmarApagar === true,
    });
    return apiJson({
      resultado: OUTCOME[result.outcome],
      ...(result.outcome === "transferred" ? { sucessorId: result.successorId, nomeDoGrupo: result.name } : {}),
    });
  });
}
