import Link from "next/link";
import { getDb } from "@/db";
import { unseenCount } from "@/domain/notifications";
import { Avatar } from "@/components/avatar";
import { LiveUpdates } from "@/components/live-updates";
import { NotificationBell } from "@/components/notification-bell";
import { requireMember } from "@/lib/auth/current";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireMember();
  const unseen = await unseenCount(getDb(), user.id);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col lg:max-w-6xl">
      <header className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/" className="text-xl font-black tracking-tight">
            Bora<span className="text-accent">Marcar</span>
          </Link>
          <nav className="flex items-center gap-1">
            {/* No celular, ícones para caber o sino. */}
            <Link href="/roles/passados" className="btn-ghost btn-sm" aria-label="Passados">
              <span className="text-lg leading-none sm:hidden" aria-hidden>🕘</span>
              <span className="hidden sm:inline">Passados</span>
            </Link>
            <Link href="/amigos" className="btn-ghost btn-sm" aria-label="Amigos">
              <span className="text-lg leading-none sm:hidden" aria-hidden>👥</span>
              <span className="hidden sm:inline">Amigos</span>
            </Link>
            <Link href="/roles/novo" className="btn-primary btn-sm">+ Rolê</Link>
            <NotificationBell initialCount={unseen} />
            <Link href="/perfil" className="ml-1 rounded-full" aria-label="Meu perfil">
              <Avatar name={user.displayName} color={user.avatarColor} size="sm" />
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1 px-4 py-5">{children}</main>
      <LiveUpdates />
    </div>
  );
}
