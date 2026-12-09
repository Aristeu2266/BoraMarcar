import Link from "next/link";

export default function EventNotFound() {
  return (
    <div className="card page-narrow space-y-3 text-center">
      <p className="text-4xl">🤷</p>
      <h1 className="text-lg font-bold">Rolê não encontrado</h1>
      <p className="text-sm text-muted">Ele pode ter sido apagado porque ficou sem ninguém, ou é de um grupo do qual você não faz parte.</p>
      <Link href="/" className="btn-primary">Voltar para o início</Link>
    </div>
  );
}
