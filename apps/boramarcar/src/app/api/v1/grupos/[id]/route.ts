import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { groupDetail, updateGroup } from "@/domain/groups";
import { ApiError, apiJson, handleApi, readJson, requireApiMember } from "@/lib/api";
import { apiGroupDetail } from "@/lib/api-views";

type Params = { params: Promise<{ id: string }> };

async function detailOr404(groupId: string, userId: string) {
  const group = await groupDetail(getDb(), groupId, userId);
  if (!group) throw new ApiError(404, "group_not_found", "Grupo não encontrado.");
  return apiGroupDetail(group);
}

/** GET /api/v1/grupos/{id}: o grupo com os membros (só para membros). */
export function GET(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    return apiJson({ grupo: await detailOr404((await params).id, user.id) });
  });
}

/** PATCH /api/v1/grupos/{id}: muda nome e descrição (só o dono). */
export function PATCH(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { id } = await params;
    const body = await readJson(request);
    await updateGroup(getDb(), user.id, id, {
      name: typeof body.nome === "string" ? body.nome : undefined,
      description: typeof body.descricao === "string" ? body.descricao : undefined,
    });
    return apiJson({ grupo: await detailOr404(id, user.id) });
  });
}
