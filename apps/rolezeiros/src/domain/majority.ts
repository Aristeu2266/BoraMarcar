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
