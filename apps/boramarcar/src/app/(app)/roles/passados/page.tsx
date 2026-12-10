import type { Metadata } from "next";
import { getDb } from "@/db";
import { pastEvents } from "@/domain/queries";
import { EventCard } from "@/components/event-card";
import { requireMember } from "@/lib/auth/current";

export const metadata: Metadata = { title: "Rolês passados" };

export default async function PastEventsPage() {
  const user = await requireMember();
  const events = await pastEvents(getDb(), user.id);
  return (
    <div className="page-narrow space-y-4">
      <div>
        <h1 className="text-2xl font-black tracking-tight">Rolês passados</h1>
        <p className="text-sm text-muted">Só leitura, mas o chat continua aberto para as resenhas.</p>
      </div>
      {events.length === 0 ? (
        <p className="card text-center text-sm text-muted">Nenhum rolê aconteceu ainda.</p>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => (
            <li key={e.id}><EventCard event={e} showGroup /></li>
          ))}
        </ul>
      )}
    </div>
  );
}
