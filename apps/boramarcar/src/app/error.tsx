"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 px-5 text-center">
      <p className="text-5xl">😵</p>
      <h1 className="text-xl font-bold">Algo deu errado</h1>
      <p className="text-sm text-muted">Tente de novo. Se continuar, avise no grupo.</p>
      <button onClick={reset} className="btn-primary">Tentar de novo</button>
    </main>
  );
}
