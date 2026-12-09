import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/current";
import { googleClientId } from "@/lib/auth/google";
import { GoogleAuth } from "../google-auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage() {
  const current = await getCurrentSession();
  if (current) redirect(current.user.role === "admin" ? "/admin" : "/");
  return (
    <GoogleAuth clientId={googleClientId()}>
      <LoginForm />
    </GoogleAuth>
  );
}
