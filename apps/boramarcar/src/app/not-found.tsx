import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 px-5 text-center">
      <p className="text-5xl">🧭</p>
      <h1 className="text-xl font-bold">Página não encontrada</h1>
      <Link href="/" className="btn-primary">Ir para o início</Link>
    </main>
  );
}
