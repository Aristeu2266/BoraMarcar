import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Política de privacidade" };

/*
 * Política de privacidade, pública e sem login: o Google exige o link para publicar o app
 * do login com Google (docs/adr/024). Mantenha em dia quando o app passar a guardar algo novo.
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10">
      <Link href="/entrar" className="text-2xl font-black tracking-tight">
        Bora<span className="text-accent">Marcar</span>
      </Link>
      <article className="card mt-6 space-y-5 text-sm leading-relaxed [&_h2]:text-base [&_h2]:font-bold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        <header>
          <h1 className="text-2xl font-black tracking-tight">Política de privacidade</h1>
          <p className="text-muted">Atualizada em 9 de dezembro de 2026.</p>
        </header>

        <p>
          O BoraMarcar é um app sem fins lucrativos para combinar rolês entre amigos. Esta página explica quais dados
          ele guarda, para quê e como pedir para apagar.
        </p>

        <section className="space-y-2">
          <h2>O que guardamos</h2>
          <ul>
            <li><strong>Conta:</strong> nome de usuário, nome de exibição e cor do avatar.</li>
            <li>
              <strong>Senha</strong>, se você criou conta com senha: só um resumo criptográfico (Argon2id), nunca a
              senha em si.
            </li>
            <li>
              <strong>Google</strong>, se você entra com o Google: o identificador da sua conta Google e o seu email.
              Na primeira vez, o seu nome no Google aparece só como sugestão de nome de exibição.
            </li>
            <li>
              <strong>O que você faz no app:</strong> dias em que marcou que está livre, rolês, presenças, propostas,
              votos, mensagens do chat e avisos.
            </li>
            <li>
              <strong>Dados técnicos:</strong> um cookie de sessão para manter você logado, um cookie com o tema
              escolhido e o endereço IP, usado na hora para limitar tentativas de login e cadastro, sem ser guardado
              no banco.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2>Para que usamos</h2>
          <p>
            Só para o app funcionar: identificar você, mostrar aos outros membros quem está livre e quem vai em cada
            rolê, e proteger as contas contra abuso. Não há anúncios, rastreadores nem venda ou compartilhamento de
            dados com terceiros.
          </p>
        </section>

        <section className="space-y-2">
          <h2>Dados do Google</h2>
          <p>
            O login com Google pede apenas o básico (identificador, email e nome) e serve só para você entrar. O
            BoraMarcar não acessa seus contatos, sua agenda, seus arquivos nem nenhuma outra informação da sua conta
            Google. O uso desses dados segue a{" "}
            <a
              className="font-semibold text-accent"
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noreferrer"
            >
              Política de Dados do Usuário dos Serviços de API do Google
            </a>
            , incluindo os requisitos de uso limitado.
          </p>
        </section>

        <section className="space-y-2">
          <h2>Quem vê</h2>
          <p>
            Os outros membros veem seu nome, usuário, avatar, disponibilidade, presenças, votos e mensagens. O email
            do Google aparece só para você, no seu perfil.
          </p>
        </section>

        <section className="space-y-2">
          <h2>Onde fica e por quanto tempo</h2>
          <p>
            Os dados ficam num servidor da Amazon Web Services nos Estados Unidos, com cópia de segurança diária
            guardada por 14 dias. Ficam enquanto sua conta existir.
          </p>
        </section>

        <section className="space-y-2">
          <h2>Apagar sua conta</h2>
          <p>
            Peça ao administrador do BoraMarcar para apagar sua conta. Seu nome, usuário, senha, vínculo com o Google,
            disponibilidades e avisos são apagados na hora. Mensagens e votos em rolês continuam, mas passam a aparecer
            como &ldquo;Ex-membro&rdquo;, sem nada que identifique você. As cópias de segurança antigas somem em até 14
            dias.
          </p>
        </section>

        <section className="space-y-2">
          <h2>Mudanças</h2>
          <p>Quando esta política mudar, a data no topo da página muda junto.</p>
        </section>
      </article>
    </main>
  );
}
