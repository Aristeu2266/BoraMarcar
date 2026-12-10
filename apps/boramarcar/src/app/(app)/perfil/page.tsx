import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { logoutAction } from "@/app/actions/auth";
import { PasswordForm } from "@/components/password-form";
import { ThemePicker } from "@/components/theme-picker";
import { getDb } from "@/db";
import { getAccount } from "@/domain/accounts";
import { requireMember } from "@/lib/auth/current";
import { googleClientId } from "@/lib/auth/google";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import { GoogleLink } from "./google-link";
import { PrivacyToggle } from "./privacy-toggle";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Perfil" };

export default async function ProfilePage() {
  const user = await requireMember();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const account = await getAccount(getDb(), user.id);
  const clientId = googleClientId();
  return (
    <div className="page-narrow space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight">Seu perfil</h1>
        <p className="text-sm text-muted">@{user.username}</p>
      </div>
      <section className="card">
        <ProfileForm key={`${user.displayName}-${user.avatarColor}`} displayName={user.displayName} avatarColor={user.avatarColor} />
      </section>
      <section className="card space-y-3">
        <div>
          <h2 className="font-bold">Tema</h2>
          <p className="text-sm text-muted">Fica salvo só neste navegador.</p>
        </div>
        <ThemePicker initial={theme} />
      </section>
      <section className="card space-y-3">
        <h2 className="font-bold">Privacidade</h2>
        <PrivacyToggle initial={account.allowNonFriendInvites} />
      </section>
      {(account.hasGoogle || clientId) && (
        <section className="card space-y-3">
          <div>
            <h2 className="font-bold">Conta Google</h2>
            {account.hasGoogle ? (
              <p className="text-sm text-muted">
                Ligada a <strong className="text-text">{account.googleEmail}</strong>. Você entra com o Google
                {account.hasPassword ? " ou com usuário e senha." : "."}
              </p>
            ) : (
              <p className="text-sm text-muted">Ligue sua conta Google para entrar com ela também, sem digitar a senha.</p>
            )}
          </div>
          {!account.hasGoogle && clientId && <GoogleLink clientId={clientId} />}
        </section>
      )}
      {account.hasPassword && (
        <section className="card space-y-3">
          <h2 className="font-bold">Senha</h2>
          <PasswordForm />
        </section>
      )}
      <form action={logoutAction}>
        <button className="btn-ghost w-full">Sair da conta</button>
      </form>
      <p className="text-center text-xs text-muted">
        <Link href="/privacidade" className="hover:text-text hover:underline">Política de privacidade</Link>
      </p>
    </div>
  );
}
