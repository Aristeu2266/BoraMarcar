import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { clearAvailability, setAvailability, type VisibleTo } from "@/domain/availability";
import { ApiError, apiJson, handleApi, readJson, requireApiMember } from "@/lib/api";

type Params = { params: Promise<{ dia: string }> };

function visibleTo(value: unknown): VisibleTo {
  if (value === undefined || value === "todos") return "all";
  if (Array.isArray(value) && value.every((v) => typeof v === "string")) return value;
  throw new ApiError(422, "invalid", 'visivelPara deve ser "todos" ou uma lista de ids de grupo.');
}

/**
 * PUT /api/v1/disponibilidade/{dia}: "Estou livre" nesse dia. aPartirDas "HH:MM" ou null (o dia
 * todo); visivelPara "todos" (padrão, inclui grupos futuros) ou a lista de grupos (docs/adr/028).
 */
export function PUT(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const { dia } = await params;
    const body = await readJson(request);
    const from = body.aPartirDas;
    if (from !== undefined && from !== null && typeof from !== "string") throw new ApiError(422, "invalid", "aPartirDas inválido.");
    const target = visibleTo(body.visivelPara);
    await setAvailability(getDb(), user.id, { day: dia, availableFrom: from || null, visibleTo: target });
    return apiJson({ data: dia, aPartirDas: from || null, visivelPara: target === "all" ? "todos" : [...new Set(target)] });
  });
}

/** DELETE /api/v1/disponibilidade/{dia}: desmarca o dia. */
export function DELETE(request: NextRequest, { params }: Params) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await clearAvailability(getDb(), user.id, (await params).dia);
    return new Response(null, { status: 204 });
  });
}
