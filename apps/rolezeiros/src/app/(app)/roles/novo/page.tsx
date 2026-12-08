import type { Metadata } from "next";
import { requireMember } from "@/lib/auth/current";
import { isValidDate, localNow } from "@/lib/time";
import { NewEventForm } from "./new-event-form";

export const metadata: Metadata = { title: "Novo rolê" };

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  await requireMember();
  const { data } = await searchParams;
  const today = localNow().date;
  const defaultDate = data && isValidDate(data) && data >= today ? data : today;
  return (
    <div className="page-narrow space-y-4">
      <h1 className="text-2xl font-black tracking-tight">Novo rolê</h1>
      <NewEventForm defaultDate={defaultDate} today={today} />
    </div>
  );
}
