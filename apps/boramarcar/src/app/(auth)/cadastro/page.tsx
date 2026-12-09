import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/current";
import { googleClientId } from "@/lib/auth/google";
import { GoogleAuth } from "../google-auth";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage() {
  const current = await getCurrentSession();
  if (current) redirect(current.user.role === "admin" ? "/admin" : "/");
  return (
    <GoogleAuth clientId={googleClientId()}>
      <SignUpForm />
    </GoogleAuth>
  );
}
