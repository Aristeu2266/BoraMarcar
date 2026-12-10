import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { MAX_PHOTO_BYTES, removeGroupPhoto, setGroupPhoto } from "@/domain/group-photos";
import { groupPhotoPath } from "@/domain/groups";
import { ApiError, apiJson, handleApi, requireApiMember } from "@/lib/api";
import { apiPhoto } from "@/lib/api-views";
import { getStorage } from "@/lib/storage";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * PUT /api/v1/grupos/{id}/foto: troca a foto (só o dono, docs/adr/032). O corpo é a imagem crua, com
 * Content-Type image/jpeg, image/png ou image/webp, até 5 MB.
 */
export function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
    if (!IMAGE_TYPES.has(type)) throw new ApiError(415, "photo_invalid", "Envie a foto como image/jpeg, image/png ou image/webp.");
    if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES) {
      throw new ApiError(413, "photo_too_large", "A foto pode ter até 5 MB.");
    }
    const data = Buffer.from(await request.arrayBuffer());
    const photoId = await setGroupPhoto(getDb(), getStorage(), user.id, (await params).id, data);
    return apiJson({ foto: apiPhoto(groupPhotoPath(photoId)) });
  });
}

/** DELETE /api/v1/grupos/{id}/foto: volta para as iniciais (só o dono). */
export function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    await removeGroupPhoto(getDb(), getStorage(), user.id, (await params).id);
    return new Response(null, { status: 204 });
  });
}
