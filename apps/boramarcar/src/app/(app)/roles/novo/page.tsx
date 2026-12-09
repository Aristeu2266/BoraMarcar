import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { myGroups } from "@/domain/groups";
import { requireMember } from "@/lib/auth/current";
import { isValidDate, localNow } from "@/lib/time";
import { NewEventForm } from "./new-event-form";

export const metadata: Metadata = { title: "Novo rolê" };

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ data?: string; grupo?: string }> }) {
  const user = await requireMember();
  const { data, grupo } = await searchParams;
  const today = localNow().date;
  const defaultDate = data && isValidDate(data) && data >= today ? data : today;
  // Só os grupos em que a pessoa pode criar rolê (docs/adr/026).
  const groups = (await myGroups(getDb(), user.id)).filter((g) => g.viewerCanCreateEvent);
  const defaultGroup = groups.find((g) => g.id === grupo)?.id ?? (groups.length === 1 ? groups[0].id : "");
  return (
    <div className="page-narrow space-y-4">
      <h1 className="text-2xl font-black tracking-tight">Novo rolê</h1>
      {groups.length === 0 ? (
        <div className="card space-y-3 text-center text-sm text-muted">
          <p className="text-3xl">👥</p>
          <p>Todo rolê é de um grupo, e você ainda não está em nenhum grupo onde possa criar rolês.</p>
          <Link href="/" className="btn-primary">Ver meus grupos</Link>
        </div>
      ) : (
        <NewEventForm
          defaultDate={defaultDate}
          today={today}
          groups={groups.map((g) => ({ id: g.id, name: g.name }))}
          defaultGroup={defaultGroup}
        />
      )}
    </div>
  );
}
