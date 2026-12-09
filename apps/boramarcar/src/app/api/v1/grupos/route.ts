import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { createGroup, groupDetail, myGroups } from "@/domain/groups";
import { apiJson, handleApi, readJson, requireApiMember, text } from "@/lib/api";
import { apiGroup, apiGroupDetail } from "@/lib/api-views";

/** GET /api/v1/grupos: meus grupos. */
export function GET(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    return apiJson({ grupos: (await myGroups(getDb(), user.id)).map(apiGroup) });
  });
}

/** POST /api/v1/grupos: cria um grupo (só contas com Google, até 3 como dono). */
export function POST(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const body = await readJson(request);
    const db = getDb();
    const group = await createGroup(db, user.id, { name: text(body, "nome"), description: text(body, "descricao") });
    return apiJson({ grupo: apiGroupDetail((await groupDetail(db, group.id, user.id))!) }, 201);
  });
}
