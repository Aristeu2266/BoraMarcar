import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { listComments } from "@/domain/comments";
import { DomainError } from "@/domain/errors";
import { getCurrentSession } from "@/lib/auth/current";

/** Mensagens novas do chat desde um id (consulta periódica, docs/adr/009). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const current = await getCurrentSession();
  if (!current || current.user.role !== "member" || current.user.status !== "approved") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const after = Number(request.nextUrl.searchParams.get("depois") ?? 0);
  const messages = await listComments(getDb(), id, current.user.id, Number.isSafeInteger(after) && after > 0 ? after : 0).catch(
    (error) => {
      if (error instanceof DomainError) return null;
      throw error;
    },
  );
  if (!messages) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ messages }, { headers: { "Cache-Control": "no-store" } });
}
