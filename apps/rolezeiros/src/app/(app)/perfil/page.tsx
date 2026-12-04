import type { Metadata } from "next";
import { logoutAction } from "@/app/actions/auth";
import { PasswordForm } from "@/components/password-form";
import { requireMember } from "@/lib/auth/current";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Perfil" };

export default async function ProfilePage() {
  const user = await requireMember();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight">Seu perfil</h1>
        <p className="text-sm text-muted">@{user.username}</p>
      </div>
      <section className="card">
        <ProfileForm key={`${user.displayName}-${user.avatarColor}`} displayName={user.displayName} avatarColor={user.avatarColor} />
      </section>
      <section className="card space-y-3">
        <h2 className="font-bold">Senha</h2>
        <PasswordForm />
      </section>
      <form action={logoutAction}>
        <button className="btn-ghost w-full">Sair da conta</button>
      </form>
    </div>
  );
}
