import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { availabilityBetween, countMembers, eventsBetween } from "@/domain/availability";
import { ApiError, apiJson, handleApi, requireApiMember } from "@/lib/api";
import { addDays, isValidDate, toHHMM } from "@/lib/time";

/** Maior intervalo aceito: um mês com as semanas das pontas cabe com folga. */
const MAX_DAYS = 62;

/**
 * GET /api/v1/calendario?de=AAAA-MM-DD&ate=AAAA-MM-DD: quem está livre e os rolês de cada dia,
 * só dos grupos ligados no meu calendário (docs/adr/028). Dias sem nada ficam de fora.
 */
export function GET(request: NextRequest) {
  return handleApi(request, async () => {
    const { user } = await requireApiMember();
    const from = request.nextUrl.searchParams.get("de") ?? "";
    const to = request.nextUrl.searchParams.get("ate") ?? "";
    if (!isValidDate(from) || !isValidDate(to) || to < from) {
      throw new ApiError(422, "invalid", "Informe as datas de e ate (AAAA-MM-DD), com de antes de ate.");
    }
    if (addDays(from, MAX_DAYS) < to) throw new ApiError(422, "invalid", `Peça no máximo ${MAX_DAYS} dias por vez.`);

    const db = getDb();
    const [free, events, total] = await Promise.all([
      availabilityBetween(db, from, to, user.id),
      eventsBetween(db, from, to, user.id),
      countMembers(db, user.id),
    ]);
    const days = new Map<string, { data: string; livres: unknown[]; roles: unknown[] }>();
    const day = (date: string) => days.get(date) ?? days.set(date, { data: date, livres: [], roles: [] }).get(date)!;
    for (const [date, people] of free) {
      day(date).livres = people.map((p) => ({
        id: p.userId,
        nome: p.displayName,
        corAvatar: p.avatarColor,
        aPartirDas: p.availableFrom,
        // Para os outros: grupos em que vejo a pessoa. Para mim: "todos" ou os grupos que escolhi.
        grupos: p.groupIds ?? "todos",
        souEu: p.userId === user.id,
      }));
    }
    for (const e of events) {
      day(e.date).roles.push({ id: e.id, nome: e.title, horario: toHHMM(e.arrivalTime), grupoId: e.groupId });
    }
    return apiJson({
      de: from,
      ate: to,
      totalPessoas: total,
      dias: [...days.values()].sort((a, b) => (a.data < b.data ? -1 : 1)),
    });
  });
}
