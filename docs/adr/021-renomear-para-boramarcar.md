# ADR-021: Renomear o app de Rolezeiros para BoraMarcar, sem renomear o banco

**Status:** aceita (atualiza nomes e caminhos citados nas ADRs 001, 003, 016, 018 e 020)

## Contexto
O app nasceu como "Rolezeiros", nome do grupo de amigos. O nome novo, **BoraMarcar**, diz o que o app
faz (marcar rolê) e não prende o app a um grupo só. O nome aparecia em três camadas:

1. **Tela e documentação:** título da aba, textos, READMEs, ADRs.
2. **Endereço:** `arist.eu/rolezeiros`, que vira `basePath` no Next, prefixo nas chamadas `fetch` feitas à
   mão, `path` dos cookies, blocos do Caddy e o teste de fumaça do deploy.
3. **Nomes internos:** pasta `apps/rolezeiros`, serviço do Docker Compose, job do CI, nome do pacote,
   canal do `LISTEN/NOTIFY`, nome do cookie de sessão, prefixo dos arquivos de backup.

E existe uma quarta camada: o usuário e o banco do Postgres (`POSTGRES_USER`/`POSTGRES_DB`).

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| Só a tela (camada 1) | Mudança mínima | Endereço e código continuam com o nome velho; confunde quem lê |
| Camadas 1 a 3, banco mantém o nome | Tudo que se vê e se lê fica coerente; deploy é um `docker compose up` normal | O nome velho sobra nas credenciais do banco |
| Tudo, inclusive o banco | Nenhum resto do nome antigo | Exige migração em produção: dump, recriar o volume ou `ALTER DATABASE/ROLE ... RENAME` com o app parado, trocar o `.env` do servidor; risco e janela de manutenção sem ganho para o usuário |

## Decisão
Camadas 1 a 3. O banco continua `rolezeiros` (usuário, nome do banco, `rolezeiros_test` e os padrões do
Compose), em produção, no ambiente local e no CI, para os três ficarem iguais.

- **Endereço:** `basePath: "/boramarcar"`. O Caddy redireciona `/rolezeiros` e `/rolezeiros/*` para o mesmo
  caminho em `/boramarcar` (301, mantendo a query), para links e favoritos antigos funcionarem.
- **Serviço:** `boramarcar` no Compose e no `reverse_proxy` do Caddy, juntos. O `deploy.sh` já sobe com
  `--remove-orphans`, então o container `rolezeiros` antigo é removido no mesmo deploy, e reinicia o Caddy
  porque o Caddyfile mudou.
- **Cookies:** a sessão passa a ser `boramarcar_session` com `path=/boramarcar`; o tema (`tema`) mantém o
  nome e muda só o `path`.
- **Backups:** os novos se chamam `boramarcar-AAAAMMDD-HHMMSS.sql.gz`. A rotação ordena pela data no nome e
  conta os dois prefixos juntos, então os `rolezeiros-*` antigos saem sozinhos depois de 14 backups novos.
- **CI:** o job passa a se chamar `BoraMarcar (lint, tipos, testes, build, e2e)`.

## Consequências
- Todo mundo precisa entrar de novo uma vez: o cookie antigo está preso a `path=/rolezeiros` e com outro
  nome, então o navegador não o envia para `/boramarcar`. As sessões antigas expiram sozinhas no banco.
  A escolha de tema também volta ao padrão (escuro) uma vez.
- A regra de proteção da `main` exige o check pelo nome: precisa trocar
  `Rolezeiros (lint, tipos, testes, build, e2e)` por `BoraMarcar (lint, tipos, testes, build, e2e)` no
  ruleset, senão o pull request fica esperando um check que não roda mais.
- Quem tem o ambiente local precisa só de `docker compose up -d --build --remove-orphans`; o volume do
  banco é o mesmo.
- O nome `rolezeiros` continua nas credenciais do banco. Se um dia valer a pena trocar, é uma migração
  própria, com backup antes e o app parado.

## Depois: o repositório também mudou de nome
O repositório, que se chamava `arist.eu`, passou a se chamar `BoraMarcar`, porque nem todo projeto do
domínio vai morar nele. O GitHub redireciona o nome antigo, mas o remote do servidor e das máquinas
de desenvolvimento foi atualizado logo, porque o redirecionamento deixa de existir se um repositório
novo chamado `arist.eu` for criado.

A pasta no servidor continua `/opt/arist.eu`: a chave do deploy automático só pode rodar
`/opt/arist.eu/scripts/deploy.sh` (ADR-016), e o nome da pasta não muda nada para quem usa o app.

O plano é que, com um segundo projeto no domínio, a "infra" (Caddy, página da raiz e o Compose que sobe
tudo) saia daqui para um repositório `arist.eu` próprio, e cada app fique no seu repositório.
