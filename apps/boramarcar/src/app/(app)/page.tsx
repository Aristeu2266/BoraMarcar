import Link from "next/link";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { availabilityBetween, countMembers, eventsBetween } from "@/domain/availability";
import { DomainError } from "@/domain/errors";
import { groupCreationStatus, myGroups } from "@/domain/groups";
import { previewInvite } from "@/domain/invites";
import { upcomingEvents } from "@/domain/queries";
import { Calendar } from "@/components/calendar";
import { EventCard } from "@/components/event-card";
import { GroupSidebar } from "@/components/group-sidebar";
import { InviteJoinModal, type InvitePreviewView } from "@/components/invite-join-modal";
import { LiveRefresh } from "@/components/live-refresh";
import { requireMember } from "@/lib/auth/current";
import { PENDING_INVITE_COOKIE } from "@/lib/invite-cookie";
import { isValidMonth, localNow, monthGrid, shiftMonth, toHHMM } from "@/lib/time";

/** Convite vindo de /convite/<código> (na URL) ou guardado antes do login (no cookie). */
async function pendingInvite(db: ReturnType<typeof getDb>, userId: string, fromUrl?: string): Promise<InvitePreviewView | null> {
  const code = fromUrl ?? (await cookies()).get(PENDING_INVITE_COOKIE)?.value;
  if (!code) return null;
  try {
    return { code, ...(await previewInvite(db, code, userId)) };
  } catch (error) {
    if (error instanceof DomainError) return { code, state: "error", message: error.message };
    throw error;
  }
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ mes?: string; convite?: string }> }) {
  const user = await requireMember();
  const db = getDb();
  const { mes, convite } = await searchParams;
  const invite = await pendingInvite(db, user.id, convite);
  const today = localNow().date;
  const month = mes && isValidMonth(mes) ? mes : today.slice(0, 7);
  const weeks = monthGrid(month);
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][6];

  const [availabilityMap, monthEvents, upcoming, memberCount, groups, creation] = await Promise.all([
    availabilityBetween(db, from, to, user.id),
    eventsBetween(db, from, to, user.id),
    upcomingEvents(db, user.id),
    countMembers(db, user.id),
    myGroups(db, user.id),
    groupCreationStatus(db, user.id),
  ]);
  const canCreateEvent = groups.some((g) => g.viewerCanCreateEvent);

  const availability = Object.fromEntries(availabilityMap);
  const events: Record<string, { id: string; title: string; arrivalTime: string }[]> = {};
  for (const e of monthEvents) {
    (events[e.date] ??= []).push({ id: e.id, title: e.title, arrivalTime: toHHMM(e.arrivalTime) });
  }

  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)_22rem] lg:items-start lg:gap-x-6 lg:gap-y-6 lg:space-y-0">
      <LiveRefresh />
      {invite && <InviteJoinModal key={invite.code} invite={invite} />}
      <div className="lg:col-span-3">
        <h1 className="text-2xl font-black tracking-tight">E aí, {user.displayName.split(" ")[0]}! 👋</h1>
        <p className="text-sm text-muted">Toque num dia para marcar que está livre e ver quem mais pode.</p>
      </div>

      <GroupSidebar
        groups={groups.map((g) => ({ id: g.id, name: g.name, memberCount: g.memberCount, visibleInCalendar: g.visibleInCalendar, photo: g.photo }))}
        creation={creation}
      />

      <div className="space-y-6">
        {groups.length === 0 && (
          <div className="card space-y-2 text-sm">
            <p className="text-3xl">👥</p>
            <h2 className="text-lg font-bold">Comece por um grupo</h2>
            <p className="text-muted">
              O BoraMarcar funciona em grupos: você vê quem está livre e combina rolês com a galera de cada grupo.{" "}
              {creation.hasGoogle
                ? "Crie o seu em “Meus grupos”."
                : "Para criar um grupo, ligue sua conta Google no perfil. Ou espere um amigo te chamar para o grupo dele."}
            </p>
          </div>
        )}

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
          groups={groups.map((g) => ({ id: g.id, name: g.name, visible: g.visibleInCalendar, photo: g.photo }))}
        />
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Próximos rolês</h2>
          {canCreateEvent && <Link href="/roles/novo" className="btn-ghost btn-sm text-accent">+ Criar</Link>}
        </div>
        {upcoming.length === 0 ? (
          <div className="card text-center text-sm text-muted">
            <p className="text-3xl">🦗</p>
            <p className="mt-2">Nenhum rolê marcado.{canCreateEvent && " Que tal puxar um?"}</p>
            {canCreateEvent && <Link href="/roles/novo" className="btn-primary mt-3">Criar rolê</Link>}
          </div>
        ) : (
          <ul className="space-y-3">
            {upcoming.map((event) => (
              <li key={event.id}>
                <EventCard event={event} showGroup={groups.length > 1} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
