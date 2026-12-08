# ADR-003: Autenticação própria com sessão no banco

**Status:** aceita

## Contexto
Login só com usuário e senha, sem e-mail, com aprovação manual das contas.

## Opções
1. Implementação própria: Argon2id + tabela `sessions` + cookie HttpOnly.
2. Auth.js com provider Credentials.
3. Serviço externo (Cognito, Clerk).

## Decisão
Opção 1, seguindo o guia do Lucia (que virou material de referência em 2025).

- Senha com **Argon2id** (`@node-rs/argon2`, parâmetros mínimos da OWASP: 19 MiB, 2 iterações).
- Token de sessão aleatório (160 bits) no cookie; o banco guarda só o **SHA-256** do token.
  Vazar o banco não vaza sessões.
- Sessão de 30 dias, renovada quando passa da metade. O `proxy.ts` renova a validade do cookie a cada navegação.
- Cookie `HttpOnly`, `SameSite=Lax`, `Path=/boramarcar` e `Secure` quando o app roda em HTTPS.
- Sessões apagadas no logout, na troca de senha (exceto a atual), no reset pelo admin e ao desativar a conta.
- Limite de tentativas em memória: 10 erros em 15 min por usuário e por IP; 5 para o admin.
- Login de usuário inexistente gasta o tempo de um hash, para não revelar quem existe.
- CSRF: Server Actions do Next já conferem `Origin` contra `Host`; as rotas de API são só `GET`.

## Consequências
- Umas 200 linhas que dá para entender por inteiro, e um bom assunto de entrevista.
- O limite de tentativas em memória vale para um container só. Se o app ganhar réplicas, vai para o banco ou Redis.
- O risco de errar detalhes de segurança é mitigado pelos testes de sessão e pela lista acima.
