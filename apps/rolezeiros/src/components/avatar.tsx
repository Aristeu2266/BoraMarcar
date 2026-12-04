import { initials } from "@/lib/avatar";

const SIZES = { xs: "h-6 w-6 text-[10px]", sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-16 w-16 text-xl" };

export function Avatar({
  name,
  color,
  size = "sm",
  crown = false,
  className = "",
}: {
  name: string;
  color: string;
  size?: keyof typeof SIZES;
  crown?: boolean;
  className?: string;
}) {
  return (
    <span className={`relative inline-flex shrink-0 ${className}`} title={crown ? `${name} (criador)` : name}>
      <span
        className={`${SIZES[size]} inline-flex items-center justify-center rounded-full font-bold text-white ring-2 ring-surface select-none`}
        style={{ backgroundColor: color }}
        aria-hidden
      >
        {initials(name)}
      </span>
      {crown && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-sm leading-none drop-shadow" aria-label="criador">
          👑
        </span>
      )}
      <span className="sr-only">{name}</span>
    </span>
  );
}

export function AvatarStack({
  people,
  creatorId,
  max = 5,
}: {
  people: { id: string; displayName: string; avatarColor: string }[];
  creatorId?: string;
  max?: number;
}) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span className="flex items-center -space-x-2 pt-2">
      {shown.map((p) => (
        <Avatar key={p.id} name={p.displayName} color={p.avatarColor} size="xs" crown={p.id === creatorId} />
      ))}
      {extra > 0 && (
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-[10px] font-bold text-muted ring-2 ring-surface">
          +{extra}
        </span>
      )}
    </span>
  );
}
