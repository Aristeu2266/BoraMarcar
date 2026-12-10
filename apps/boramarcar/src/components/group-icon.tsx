import { groupColor, initials } from "@/lib/avatar";

const SIZES = {
  xs: "h-5 w-5 text-[9px] rounded-md",
  sm: "h-8 w-8 text-xs rounded-lg",
  md: "h-10 w-10 text-sm rounded-xl",
  lg: "h-16 w-16 text-xl rounded-2xl",
};

/**
 * Ícone do grupo: a foto, se o dono pôs uma (docs/adr/032), ou as iniciais do nome sobre uma cor fixa do id.
 * `photo` é o caminho sem o /boramarcar, como o domínio devolve.
 */
export function GroupIcon({ id, name, photo, size = "md" }: { id: string; name: string; photo?: string | null; size?: keyof typeof SIZES }) {
  if (photo) {
    return (
      // Foto já pronta em 256 px e com cache de um ano: o otimizador do Next não acrescenta nada.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/boramarcar${photo}`} alt="" aria-hidden className={`${SIZES[size]} shrink-0 bg-surface-2 object-cover`} loading="lazy" />
    );
  }
  return (
    <span
      className={`${SIZES[size]} inline-flex shrink-0 items-center justify-center font-bold text-white select-none`}
      style={{ backgroundColor: groupColor(id) }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
