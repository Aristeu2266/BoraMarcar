import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { groupDetail } from "@/domain/groups";
import { upcomingEvents } from "@/domain/queries";
import { Avatar } from "@/components/avatar";
import { EventCard } from "@/components/event-card";
import { GroupIcon } from "@/components/group-icon";
import { LiveRefresh } from "@/components/live-refresh";
import { requireMember } from "@/lib/auth/current";
import { InviteButton } from "@/components/invite-dialog";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const user = await requireMember();
  const group = await groupDetail(getDb(), (await params).id, user.id);
  return { title: group?.name ?? "Grupo" };
}

/** Tela do grupo (docs/adr/026): cabeçalho em cima; rolês à esquerda e membros à direita na tela grande. */
export default async function GroupPage({ params }: Params) {
  const user = await requireMember();
  const { id } = await params;
  const db = getDb();
  const group = await groupDetail(db, id, user.id);
  if (!group) notFound();
  const events = await upcomingEvents(db, user.id, new Date(), { groupId: group.id });
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit" });

  return (
    <div className="space-y-5">
      <LiveRefresh />
      <header className="card flex items-start gap-4">
        <GroupIcon id={group.id} name={group.name} photo={group.photo} size="lg" />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="break-words text-2xl font-black leading-tight tracking-tight">{group.name}</h1>
          {group.description && <p className="whitespace-pre-line text-sm text-muted">{group.description}</p>}
          <p className="text-xs text-muted">
            {group.memberCount} {group.memberCount === 1 ? "membro" : "membros"}
            {group.viewerIsOwner && " · você é o dono"}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
          {group.viewerCanInvite && <InviteButton groupId={group.id} groupName={group.name} />}
          <Link href={`/grupos/${group.id}/configuracoes`} className="btn-secondary btn-sm" aria-label="Configurações do grupo">
            ⚙<span className="hidden sm:inline"> Configurações</span>
          </Link>
        </div>
      </header>

      <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8 lg:space-y-0">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Próximos rolês</h2>
            {group.viewerCanCreateEvent && (
              <Link href={`/roles/novo?grupo=${group.id}`} className="btn-ghost btn-sm text-accent">+ Criar</Link>
            )}
          </div>
          {events.length === 0 ? (
            <div className="card text-center text-sm text-muted">
              <p className="text-3xl">🦗</p>
              <p className="mt-2">Nenhum rolê marcado neste grupo.</p>
              {group.viewerCanCreateEvent && (
                <Link href={`/roles/novo?grupo=${group.id}`} className="btn-primary mt-3">Criar rolê</Link>
              )}
            </div>
          ) : (
            <ul className="space-y-3">
              {events.map((event) => (
                <li key={event.id}>
                  <EventCard event={event} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card space-y-3" aria-labelledby="membros">
          <h2 id="membros" className="font-bold">Membros</h2>
          <ul className="space-y-3">
            {group.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3">
                <Avatar name={m.displayName} color={m.avatarColor} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {m.displayName}
                    {m.id === user.id && <span className="font-normal text-muted"> (você)</span>}
                  </p>
                  <p className="truncate text-xs text-muted">@{m.username} · desde {fmt.format(m.joinedAt)}</p>
                </div>
                {m.isOwner && <span className="chip shrink-0 bg-accent-soft text-accent-strong">Dono</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
