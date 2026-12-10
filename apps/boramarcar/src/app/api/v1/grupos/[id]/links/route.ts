import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getOrCreateInviteLink, listInviteLinks } from "@/domain/invites";
import { ApiError, apiJson, handleApi, readJson, requireApiMember } from "@/lib/api";
import { apiInviteLink } from "@/lib/api-views";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/grupos/{id}/links: links de convite que ainda valem (o dono vê todos; os outros, os seus). */
export function GET(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const links = await listInviteLinks(getDb(), user.id, (await params).id);
    return apiJson({ links: links.map(apiInviteLink) });
  });
}

/**
 * POST /api/v1/grupos/{id}/links: sem corpo (ou {}), devolve o meu link ativo do grupo ou cria um com o
 * padrão (7 dias, ilimitado). Com expiraApos/maxUsos, reaproveita o meu link se a configuração for a mesma.
 */
export function POST(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { id } = await params;
    const hasBody = (request.headers.get("content-length") ?? "0") !== "0";
    const body = hasBody ? await readJson(request) : {};
    let settings: { expiry?: string; maxUses?: number | null } | undefined;
    if ("expiraApos" in body || "maxUsos" in body) {
      if (body.expiraApos !== undefined && typeof body.expiraApos !== "string") throw new ApiError(422, "invalid", "expiraApos inválido.");
      if (body.maxUsos !== undefined && body.maxUsos !== null && typeof body.maxUsos !== "number") throw new ApiError(422, "invalid", "maxUsos inválido.");
      settings = { expiry: body.expiraApos as string | undefined, maxUses: body.maxUsos as number | null | undefined };
    }
    const link = await getOrCreateInviteLink(getDb(), user.id, id, settings);
    return apiJson({ link: apiInviteLink(link) });
  });
}
