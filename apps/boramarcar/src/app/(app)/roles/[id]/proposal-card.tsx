"use client";

import { useState, useTransition } from "react";
import { decideAction, supportAction, voteTimeAction } from "@/app/actions/events";
import { AvatarStack } from "@/components/avatar";
import { FormError } from "@/components/form-status";
import type { ProposalView } from "@/domain/queries";
import { formatLongDate, formatTime } from "@/lib/time";

const FIELD_LABEL = { time: "🕒 Horário", place: "📍 Local", date: "📅 Data" };

const STATUS = {
  open: { label: "Aberta", cls: "bg-accent-soft text-accent-strong" },
  accepted: { label: "Aprovada", cls: "bg-ok-soft text-ok" },
  rejected: { label: "Recusada", cls: "bg-danger-soft text-danger" },
  expired: { label: "Expirou", cls: "bg-surface-2 text-muted" },
};

export function ProposalCard({
  eventId,
  proposal,
  attendeeCount,
  canVote,
  isCreator,
}: {
  eventId: string;
  proposal: ProposalView;
  attendeeCount: number;
  canVote: boolean;
  isCreator: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const open = proposal.status === "open";
  const needed = Math.floor(attendeeCount / 2) + 1;
  const run = (fn: () => Promise<{ error?: string } | undefined>) =>
    startTransition(async () => setError((await fn())?.error));

  const label =
    proposal.field === "time"
      ? `Chegar às ${formatTime(proposal.value)}`
      : proposal.field === "date"
        ? `${formatLongDate(proposal.value)}${proposal.newTime ? `, às ${formatTime(proposal.newTime)}` : ""}`
        : proposal.value;
  const status = STATUS[proposal.status];

  return (
    <article className={`rounded-2xl border border-border p-4 ${open ? "bg-surface" : "bg-surface-2/50"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {FIELD_LABEL[proposal.field]} · por {proposal.proposedBy.displayName}
          </p>
          <p className="mt-0.5 break-words text-base font-bold">{label}</p>
        </div>
        <span className={`chip shrink-0 ${status.cls}`}>{status.label}</span>
      </div>

      {proposal.field === "time" ? (
        <div className="mt-3 space-y-2">
          <VoteBar label="A favor" people={proposal.votesFor} total={attendeeCount} tone="ok" />
          <VoteBar label="Contra" people={proposal.votesAgainst} total={attendeeCount} tone="danger" />
          {open && <p className="text-xs text-muted">Precisa de {needed} de {attendeeCount} para decidir.</p>}
          {open && canVote && (
            <div className="flex gap-2 pt-1">
              <button
                disabled={pending}
                onClick={() => run(() => voteTimeAction(eventId, proposal.id, proposal.viewerVote === "for" ? null : "for"))}
                className={`btn-sm flex-1 ${proposal.viewerVote === "for" ? "btn bg-ok text-white" : "btn-secondary"}`}
                aria-pressed={proposal.viewerVote === "for"}
              >
                👍 A favor
              </button>
              <button
                disabled={pending}
                onClick={() =>
                  run(() => voteTimeAction(eventId, proposal.id, proposal.viewerVote === "against" ? null : "against"))
                }
                className={`btn-sm flex-1 ${proposal.viewerVote === "against" ? "btn bg-danger text-white" : "btn-secondary"}`}
                aria-pressed={proposal.viewerVote === "against"}
              >
                👎 Contra
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <VoteBar label="Apoios" people={proposal.votesFor} total={attendeeCount} tone="ok" />
          {open && (
            <div className="flex flex-wrap gap-2 pt-1">
              {canVote && (
                <button
                  disabled={pending}
                  onClick={() => run(() => supportAction(eventId, proposal.id, proposal.viewerVote !== "for"))}
                  className={`btn-sm flex-1 ${proposal.viewerVote === "for" ? "btn bg-ok text-white" : "btn-secondary"}`}
                  aria-pressed={proposal.viewerVote === "for"}
                >
                  {proposal.viewerVote === "for" ? "✓ Apoiando" : "👍 Apoiar"}
                </button>
              )}
              {isCreator && (
                <>
                  <button disabled={pending} onClick={() => run(() => decideAction(eventId, proposal.id, true))} className="btn-primary btn-sm flex-1">
                    {proposal.field === "date" ? "Aceitar data" : "Aceitar local"}
                  </button>
                  <button disabled={pending} onClick={() => run(() => decideAction(eventId, proposal.id, false))} className="btn-danger btn-sm">
                    Recusar
                  </button>
                </>
              )}
            </div>
          )}
          {open && !isCreator && <p className="text-[11px] text-muted">Os apoios orientam; quem criou o rolê decide.</p>}
        </div>
      )}
      <div className="mt-2">
        <FormError message={error} />
      </div>
    </article>
  );
}

function VoteBar({
  label,
  people,
  total,
  tone,
}: {
  label: string;
  people: { id: string; displayName: string; avatarColor: string }[];
  total: number;
  tone: "ok" | "danger";
}) {
  const pct = total > 0 ? Math.min(100, (people.length / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold">{label}</span>
        <span className="text-muted">
          {people.length}/{total}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
        <div className={`h-full rounded-full ${tone === "ok" ? "bg-ok" : "bg-danger"}`} style={{ width: `${pct}%` }} />
      </div>
      {people.length > 0 && <AvatarStack people={people} max={8} />}
    </div>
  );
}
