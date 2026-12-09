# ADR-025: API HTTP versionada com OpenAPI e sessão por cookie ou Bearer

**Status:** aceita

## Contexto
Até aqui o site usava quase só Server Actions do Next.js, que não são uma API: as URLs são internas e mudam a
cada build. O Aristeu quer, no futuro, passar o backend para Java e ter um app de celular que funcione igual ao
site. Para isso o contrato precisa existir fora do Next: rotas HTTP estáveis, documentadas, com o mesmo
comportamento do site.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| Só Server Actions | Menos código | Sem contrato para o app nem para um backend em Java |
| tRPC / GraphQL | Tipos de ponta a ponta | Amarra o cliente ao TypeScript (tRPC) ou traz um ecossistema inteiro (GraphQL); Java teria que reimplementar o protocolo |
| **REST em `/api/v1` + `openapi.yaml`** | Qualquer linguagem implementa e consome; o OpenAPI gera cliente e servidor (ex.: Spring) | O contrato é escrito à mão e precisa acompanhar o código |

## Decisão
- Rotas em `/boramarcar/api/v1`, contrato em [`docs/api/openapi.yaml`](../api/openapi.yaml). Começa com contas
  (cadastro, login, Google, sair, `/eu`); cada PR seguinte acrescenta as rotas da sua parte.
- As rotas são cascas finas: leem o JSON, chamam as mesmas funções de `src/domain` que as Server Actions e
  devolvem JSON. Limites de tentativas e abertura de sessão ficam em `lib/auth/login.ts`, usados pelos dois.
- **Sessão:** a mesma tabela `sessions` (só o hash do token). O site recebe o token em cookie httpOnly;
  o app pede `"sessao": "token"` no login e passa a mandar `Authorization: Bearer <token>`. O servidor aceita
  os dois em qualquer rota (`getCurrentSession`), e `POST /auth/sair` encerra qualquer um.
- **Erros:** sempre `{ "erro": "codigo_curto", "mensagem": "texto para a pessoa" }`, com status HTTP coerente
  (422 validação, 401 credencial, 403 conta desativada, 409 conflito, 429 limite).
- **CSRF:** pedidos que mudam algo e chegam com o cookie precisam ter `Origin` do próprio site e corpo
  `application/json` (um formulário de outro site não consegue mandar JSON sem CORS). Com Bearer não há cookie,
  então não há o risco. O cookie continua `SameSite=Lax`.
- Campos em português, como as telas (`usuario`, `nome`, `corAvatar`).

## Consequências
- O site já usa a API no login com Google e em "Ligar conta Google"; os formulários de senha seguem como
  Server Actions, chamando as mesmas regras.
- O teste e2e cobre a API com Bearer (cadastro, `/eu`, sair) e a recusa de pedido de outra origem.
- Quando o backend for para Java, o Next vira só front e as rotas passam a apontar para o novo servidor,
  sem mudar o contrato.
