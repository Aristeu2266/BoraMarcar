import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <p className="text-4xl">🍻</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">
          Bora<span className="text-accent">Marcar</span>
        </h1>
        <p className="mt-1 text-sm text-muted">Quem vai, quando e onde. Sem enquete perdida no grupo.</p>
      </div>
      {children}
      <p className="mt-8 text-center text-xs text-muted">
        <Link href="/privacidade" className="hover:text-text hover:underline">Política de privacidade</Link>
      </p>
    </main>
  );
}
