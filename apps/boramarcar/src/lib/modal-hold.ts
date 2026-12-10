/**
 * Avisa o pop-up de avisos que outro modal está aberto (o "Entrar no grupo?" do convite), para os
 * dois não abrirem um em cima do outro. Os avisos esperam e aparecem quando esse modal fecha.
 */
let held = false;
const listeners = new Set<() => void>();

export function setModalHold(value: boolean) {
  held = value;
  listeners.forEach((l) => l());
}

export function subscribeModalHold(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getModalHold = () => held;
export const getServerModalHold = () => false;
