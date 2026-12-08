# ADR-016: Main protegida e deploy automático por SSH depois do CI

**Status:** aceita (a proteção da main depende do plano do GitHub; veja "Proteção da main")

## Contexto
Até aqui o deploy era manual: entrar por SSH no Lightsail e rodar `git pull && docker compose up -d --build`.
O objetivo agora é que **tudo que entra na main vá para o ar sozinho**. Isso só é seguro se:
1. nada entrar na main sem passar pelo CI;
2. o deploy usar exatamente o commit que o CI aprovou;
3. a credencial que o GitHub guarda não der acesso amplo ao servidor.

## Opções consideradas
| Opção | Prós | Contras |
| --- | --- | --- |
| **Actions entra por SSH e roda um script** (escolhida) | Sem serviço novo; o build continua igual ao manual; fácil de explicar e depurar | O build do Next roda no servidor de 2 GB; o servidor precisa aceitar SSH da internet |
| Actions gera a imagem, envia ao GHCR e o servidor faz `docker compose pull` | Build fora do servidor, deploy mais rápido, rollback por tag | Registry, login no servidor e tags para gerenciar; mais peças para um app pequeno |
| Agente no servidor que consulta a main (cron/Watchtower) | Sem porta nem chave guardada no GitHub | Deploy atrasado; o servidor não sabe se o CI passou; sem log no GitHub |
| AWS CodeDeploy / SSM | Sem SSH aberto, "jeito AWS" | IAM, agente e configuração demais para uma VM só; mais fácil sair do plano grátis |

## Decisão
- `.github/workflows/deploy.yml` dispara com `workflow_run` quando o workflow **CI** termina num **push na main**,
  e só segue se o resultado for `success`. O SHA enviado é o `head_sha` do CI, não a ponta atual da main.
- Também tem `workflow_dispatch` (botão "Run workflow") para refazer o deploy da main na mão.
- O job entra por SSH no servidor com uma **chave dedicada só ao deploy**. No `authorized_keys` ela está presa a
  `restrict,command="/opt/arist.eu/scripts/deploy.sh"`: não abre shell, não faz túnel e só roda esse script.
  O SHA chega ao script em `SSH_ORIGINAL_COMMAND` e é validado (40 caracteres hexadecimais).
- A impressão digital do servidor fica no secret `DEPLOY_KNOWN_HOSTS` e o SSH roda com `StrictHostKeyChecking=yes`,
  então o runner não "confia na primeira conexão".
- `scripts/deploy.sh`: trava com `flock` (um deploy por vez), confere que o SHA está na `origin/main`, ignora SHAs
  mais velhos que o atual, avança só por fast-forward e roda `docker compose up -d --build --remove-orphans --wait`.
  O `--wait` usa o healthcheck do Dockerfile: se o app não ficar saudável, o deploy fica vermelho no GitHub.
- No fim, o workflow confere `https://arist.eu/rolezeiros/entrar` de fora.
- `concurrency` sem cancelamento: dois merges seguidos geram dois deploys em fila, nunca um cortado no meio.
- Nenhuma action de terceiros: só `ssh` e `curl`, que já vêm no runner. Menos código de fora com acesso aos secrets.

## Proteção da main
Regra (ruleset) planejada para a `main`:
- exigir pull request (0 aprovações: sou o único dev e o GitHub não deixa aprovar o próprio PR);
- exigir os checks do CI verdes: `Rolezeiros (lint, tipos, testes, build, e2e)` e `Imagem Docker e Compose`;
- bloquear force push e exclusão da branch.

Limitação: em repositório **privado** no plano grátis o GitHub não oferece rulesets nem branch protection
(exige repositório público ou GitHub Pro). Sem a regra, o deploy continua só acontecendo com CI verde,
mas nada impede um push direto na main.

## Consequências
- Merge na main = produção em poucos minutos, com o log do deploy no GitHub Actions.
- Se o CI falhar, não há deploy. Se o deploy falhar, o servidor fica no commit novo com os containers antigos
  ou parados; o log mostra o motivo e a correção é outro PR (ou `./scripts/deploy.sh <sha>` no servidor).
- Rollback = reverter o commit na main (PR de revert), que gera um deploy novo. Não há rollback por imagem.
- O `deploy.sh` que roda é o que já está no servidor; uma mudança nele vale a partir do deploy seguinte.
- A chave de deploy vazada permite, no máximo, redeployar commits que já estão na main.
- Mudanças no `.env` continuam manuais no servidor (e depois um "Run workflow" ou `docker compose up -d`).
- Se o build no servidor ficar pesado, o próximo passo é a opção do GHCR.
