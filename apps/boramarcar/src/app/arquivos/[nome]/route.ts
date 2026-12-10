import { getDb } from "@/db";
import { photoIsActive, photoKey } from "@/domain/group-photos";
import { getStorage } from "@/lib/storage";

/**
 * GET /boramarcar/arquivos/<id>.webp: foto de grupo (docs/adr/032). O id é aleatório (128 bits) e muda a
 * cada troca, então dá para guardar em cache por um ano. Foto de grupo apagado não sai mais.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ nome: string }> }) {
  const { nome } = await params;
  const photoId = nome.endsWith(".webp") ? nome.slice(0, -".webp".length) : "";
  if (!(await photoIsActive(getDb(), photoId))) return new Response("Não encontrado", { status: 404 });
  const data = await getStorage().get(photoKey(photoId));
  if (!data) return new Response("Não encontrado", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Length": String(data.length),
    },
  });
}
