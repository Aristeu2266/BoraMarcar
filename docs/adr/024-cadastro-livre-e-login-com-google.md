# ADR-024: Cadastro livre e login com Google por ID token verificado no servidor

**Status:** aceita (substitui a parte de aprovação da ADR-007)

## Contexto
O BoraMarcar vai deixar de ser um app de um grupo só e passar a ter vários grupos, cada um com seu dono
(plano "BoraMarcar com grupos"). Com isso, a aprovação de toda conta nova pelo admin global perde o sentido:
quem decide quem entra num grupo é o dono do grupo, por convite. Ao mesmo tempo, o Aristeu quis login com
Google, sem SMS e sem confirmação de email, mantendo usuário e senha para quem não quer usar o Google.
Só contas com Google vão poder ser donas de grupo, o que já dificulta robôs criando grupos.

O backend talvez vire Java um dia, com um app de celular usando a mesma API (ADR-025), então o login com
Google precisa funcionar igual no navegador e no SDK do Google no celular.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| Fluxo OAuth com código (redirect + client secret), ex.: Auth.js | Padrão conhecido; acesso a APIs do Google | Precisa de segredo e de URL de retorno; o app de celular usaria outro fluxo; biblioteca grande para só identificar a pessoa |
| **ID token do Google Identity Services, verificado no servidor** | Só o Client ID (público); o mesmo `POST /auth/google { idToken }` serve ao site e ao celular; nenhuma dependência além do `jose` para conferir o JWT | Não dá acesso a APIs do Google (não precisamos) |
| Firebase Auth / Cognito | Tudo pronto | Mais um serviço e mais uma conta; dados de login fora do nosso banco |

## Decisão
- **Cadastro livre:** a conta nasce `approved`. Os status `pending` e `rejected` não são mais usados; a migração
  0003 aprova quem estava na fila e eles saem do enum na migração dos grupos. O admin continua podendo
  desativar, reativar, gerar senha temporária e apagar contas.
- **Login com Google:** o botão oficial (Google Identity Services, modo popup) entrega um ID token (JWT) ao
  navegador, que o manda para `POST /api/v1/auth/google`. O servidor confere com o `jose` a assinatura
  (chaves públicas do Google, em cache), `aud` = `GOOGLE_CLIENT_ID`, `iss` do Google, expiração e
  `email_verified`. A conta é identificada pelo `sub` do Google (o email pode mudar), em `users.google_sub`
  com índice único: uma conta Google liga a uma conta só. O email fica guardado só para mostrar no perfil.
- **Primeiro acesso:** se o `sub` ainda não existe, a API devolve `primeiro_acesso` com sugestões (usuário tirado do
  email, nome do Google). A própria tela de entrar vira o formulário "Falta pouco!", onde a pessoa escolhe nome
  de usuário e nome; o mesmo endpoint, agora com `usuario` e `nome`, cria a conta sem senha. O ID token fica só
  na memória da página (vale 1 hora), sem ir para `sessionStorage` nem para uma rota `/bem-vindo`.
- **Ligar o Google depois:** em Perfil, "Conta Google" chama `POST /api/v1/eu/google`. A partir daí a pessoa
  entra pelos dois caminhos.
- **No banco:** `password_hash` passa a aceitar vazio, com o check `users_has_login` garantindo senha ou Google.
- **Contra robôs:** no máximo 5 cadastros por hora por IP (senha ou Google) e 30 chamadas ao login com Google
  em 15 minutos por IP, além dos limites de login que já existiam.
- **Cabeçalho:** `Referrer-Policy` passa de `same-origin` para `strict-origin-when-cross-origin` (o padrão dos
  navegadores), porque o botão do Google confere a origem da página pelo Referer.
- Sem `GOOGLE_CLIENT_ID` no ambiente o botão não aparece e a API responde `google_disabled`, então dev, CI
  e e2e funcionam sem Google.

## Consequências
- Qualquer pessoa com o link cria conta. Até os grupos entrarem (PR seguinte), uma conta nova vê os rolês do
  grupo único; os dados atuais são só de teste e serão apagados na migração dos grupos.
- Conta só com Google não tem senha: a tela de perfil esconde a troca de senha e `authenticate` recusa
  como "usuário ou senha incorretos". Se ela perder o Google, o admin pode gerar uma senha temporária.
- Apagar uma conta (ADR-023) também limpa `google_sub`, então a conta Google pode criar outro cadastro.
- O Client ID precisa ser criado no Google Cloud Console, com as origens autorizadas (docs/deploy.md).
- Os limites ficam em memória, como os de login (ADR-003): bastam para um container só.
