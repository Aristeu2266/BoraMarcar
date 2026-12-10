import { groupColor, initials } from "@/lib/avatar";

const SIZES = {
  xs: "h-5 w-5 text-[9px] rounded-md",
  sm: "h-8 w-8 text-xs rounded-lg", md: "h-10 w-10 text-sm rounded-xl", lg: "h-16 w-16 text-xl rounded-2xl",
};

/** Ícone do grupo: iniciais do nome sobre uma cor fixa do id (a foto vem depois, docs/adr/026). */
export function GroupIcon({ id, name, size = "md" }: { id: string; name: string; size?: keyof typeof SIZES }) {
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
