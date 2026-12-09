/** Pessoa livre num dia, como o modal do dia mostra. */
export interface FreePerson {
  userId: string;
  displayName: string;
  /** "HH:MM" ou null para o dia todo */
  availableFrom: string | null;
}

/**
 * Ordem da lista de livres no modal do dia: você primeiro (se marcou), depois quem está
 * livre o dia todo, depois por horário do mais cedo ao mais tarde; empate vai pelo nome.
 */
export function orderDayPeople<T extends FreePerson>(people: T[], viewerId: string): { mine?: T; others: T[] } {
  const mine = people.find((p) => p.userId === viewerId);
  const others = people
    .filter((p) => p.userId !== viewerId)
    .sort((a, b) => {
      if (a.availableFrom !== b.availableFrom) {
        if (a.availableFrom === null) return -1;
        if (b.availableFrom === null) return 1;
        return a.availableFrom < b.availableFrom ? -1 : 1;
      }
      return a.displayName.localeCompare(b.displayName, "pt-BR");
    });
  return { mine, others };
}
