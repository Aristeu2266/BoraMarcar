/*
 * Busca por nome como a do Discord: quem tem um nome que começa com o texto vem primeiro (a%), depois quem
 * só contém o texto no meio (%a%). A ordem de cada parte é a da lista original. Sem diferença entre
 * maiúsculas e minúsculas; um "@" no começo é ignorado (busca pelo usuário).
 */
export function searchByName<T>(items: T[], query: string, names: (item: T) => string[]): T[] {
  const term = query.trim().toLowerCase().replace(/^@/, "");
  if (!term) return items;
  const starts: T[] = [];
  const contains: T[] = [];
  for (const item of items) {
    const values = names(item).map((n) => n.toLowerCase());
    if (values.some((v) => v.startsWith(term))) starts.push(item);
    else if (values.some((v) => v.includes(term))) contains.push(item);
  }
  return [...starts, ...contains];
}
