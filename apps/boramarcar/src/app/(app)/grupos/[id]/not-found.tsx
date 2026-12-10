import Link from "next/link";

export default function GroupNotFound() {
  return (
    <div className="card page-narrow space-y-3 text-center">
      <p className="text-4xl">🤷</p>
      <h1 className="text-lg font-bold">Grupo não encontrado</h1>
      <p className="text-sm text-muted">Ele não existe ou você não faz parte dele.</p>
      <Link href="/" className="btn-primary">Voltar para o início</Link>
    </div>
  );
}
