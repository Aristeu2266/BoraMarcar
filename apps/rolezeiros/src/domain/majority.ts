/**
 * Regra de maioria das propostas de horário (RF11), isolada para ser testada sem banco:
 * passa de 50% dos presentes a favor, aprova; passa de 50% contra, rejeita.
 */
export type TimeProposalOutcome = "accepted" | "rejected" | "open";

export function decideTimeProposal(votesFor: number, votesAgainst: number, attendees: number): TimeProposalOutcome {
  if (attendees <= 0) return "open";
  if (votesFor * 2 > attendees) return "accepted";
  if (votesAgainst * 2 > attendees) return "rejected";
  return "open";
}

/**
 * Entre propostas de horário que passaram de 50% ao mesmo tempo (acontece quando alguém sai e a
 * conta muda), vence a com mais votos a favor; no empate, o horário mais cedo.
 */
export function pickWinner<T extends { votesFor: number; newTime: string | null }>(candidates: T[]): T | undefined {
  return [...candidates].sort(
    (a, b) => b.votesFor - a.votesFor || (a.newTime ?? "").localeCompare(b.newTime ?? ""),
  )[0];
}
