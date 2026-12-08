import Link from "next/link";
import { getDb } from "@/db";
import { availabilityBetween, countMembers, eventsBetween } from "@/domain/availability";
import { upcomingEvents } from "@/domain/queries";
import { Calendar } from "@/components/calendar";
import { EventCard } from "@/components/event-card";
import { LiveRefresh } from "@/components/live-refresh";
import { requireMember } from "@/lib/auth/current";
import { isValidMonth, localNow, monthGrid, shiftMonth, toHHMM } from "@/lib/time";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const user = await requireMember();
  const db = getDb();
  const { mes } = await searchParams;
  const today = localNow().date;
  const month = mes && isValidMonth(mes) ? mes : today.slice(0, 7);
  const weeks = monthGrid(month);
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][6];

  const [availabilityMap, monthEvents, upcoming, memberCount] = await Promise.all([
    availabilityBetween(db, from, to),
    eventsBetween(db, from, to),
    upcomingEvents(db, user.id),
    countMembers(db),
  ]);

  const availability = Object.fromEntries(availabilityMap);
  const events: Record<string, { id: string; title: string; arrivalTime: string }[]> = {};
  for (const e of monthEvents) {
    (events[e.date] ??= []).push({ id: e.id, title: e.title, arrivalTime: toHHMM(e.arrivalTime) });
  }

  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-x-8 lg:gap-y-6 lg:space-y-0">
      <LiveRefresh />
      <div className="lg:col-span-2">
        <h1 className="text-2xl font-black tracking-tight">E aí, {user.displayName.split(" ")[0]}! 👋</h1>
        <p className="text-sm text-muted">Toque num dia para marcar que está livre e ver quem mais pode.</p>
      </div>

      <Calendar
        month={month}
        prevMonth={shiftMonth(month, -1)}
        nextMonth={shiftMonth(month, 1)}
        today={today}
        weeks={weeks}
        viewerId={user.id}
        availability={availability}
        events={events}
        memberCount={memberCount}
      />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Próximos rolês</h2>
          <Link href="/roles/novo" className="btn-ghost btn-sm text-accent">+ Criar</Link>
        </div>
        {upcoming.length === 0 ? (
          <div className="card text-center text-sm text-muted">
            <p className="text-3xl">🦗</p>
            <p className="mt-2">Nenhum rolê marcado. Que tal puxar um?</p>
            <Link href="/roles/novo" className="btn-primary mt-3">Criar rolê</Link>
          </div>
        ) : (
          <ul className="space-y-3">
            {upcoming.map((event) => (
              <li key={event.id}>
                <EventCard event={event} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
