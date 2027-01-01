# Decisões de arquitetura (ADRs)

Cada decisão importante fica registrada no formato ADR: contexto, opções, decisão e consequências.
Status possíveis: **aceita**, **em aberto**, **substituída**.

| # | Decisão | Status |
| --- | --- | --- |
| [001](001-next-em-subcaminho.md) | App Next.js em `/boramarcar`, raiz em branco | aceita (raiz substituída pela 022) |
| [002](002-postgresql.md) | PostgreSQL como banco | aceita |
| [003](003-autenticacao-propria.md) | Autenticação própria com sessão no banco | aceita |
| [004](004-drizzle.md) | Drizzle como ORM | aceita |
| [005](005-hospedagem.md) | Hospedagem no AWS Lightsail (plano grátis) | aceita |
| [006](006-calendario-feito-a-mao.md) | Calendário feito à mão | aceita |
| [007](007-aprovacao-e-admin.md) | Aprovação por status e admin separado | aprovação substituída pela 024 |
| [008](008-regras-de-votacao.md) | Regras de votação no servidor, com trava e expiração na leitura | aceita (em parte substituída pela 017) |
| [009](009-polling.md) | Chat e avisos por consulta periódica | substituída pela 020 |
| [010](010-avatar-iniciais.md) | Avatar com iniciais, sem upload | aceita |
| [011](011-sem-cache-components.md) | Next.js 16 sem Cache Components | aceita |
| [012](012-datas-e-fuso.md) | Datas sem fuso e fuso fixo de São Paulo | aceita |
| [013](013-migracoes-no-start.md) | Migrações versionadas aplicadas no start | aceita |
| [014](014-estrategia-de-testes.md) | Testes de domínio contra Postgres real + e2e | aceita |
| [015](015-repositorio-unico.md) | Repositório único com pastas, sem workspaces | aceita |
| [016](016-deploy-automatico.md) | Main protegida e deploy automático por SSH depois do CI | aceita |
| [017](017-voto-de-quem-propoe-e-propostas-repetidas.md) | Voto a favor livre, voto automático de quem propõe e propostas repetidas | aceita |
| [018](018-tema-escuro-por-cookie.md) | Tema escuro por padrão, escolhido no perfil e guardado em cookie | aceita |
| [019](019-mudanca-de-data.md) | Data do rolê pode mudar, por proposta decidida pelo criador | aceita |
| [020](020-tempo-real-com-sse-e-listen-notify.md) | Tempo real com Server-Sent Events e LISTEN/NOTIFY do Postgres | aceita |
| [021](021-renomear-para-boramarcar.md) | Renomear o app de Rolezeiros para BoraMarcar, sem renomear o banco | aceita |
| [022](022-tudo-redireciona-para-boramarcar.md) | Qualquer caminho fora do app redireciona para `/boramarcar`, por enquanto | aceita |
| [023](023-apagar-conta-como-ex-membro.md) | Apagar conta anonimizando a linha, com o histórico como "Ex-membro" | aceita |
| [024](024-cadastro-livre-e-login-com-google.md) | Cadastro livre e login com Google por ID token verificado no servidor | aceita |
| [025](025-api-http-versionada.md) | API HTTP versionada com OpenAPI e sessão por cookie ou Bearer | aceita |
| [026](026-grupos.md) | Grupos com um dono, limite de grupos e permissões por política | aceita |
| [027](027-wipe-na-migracao-dos-grupos.md) | Apagar o banco na migração dos grupos | aceita |
| [028](028-calendario-com-varios-grupos.md) | Calendário com vários grupos e "Visível para" na disponibilidade | aceita |
| [029](029-convites-por-link-e-bloqueio.md) | Convites por link, permissões por membro e bloqueio por grupo | aceita |
| [030](030-amizades-sino-e-convite-pelo-app.md) | Amizades, sino de notificações e convite para grupo pelo app | aceita |
| [031](031-saida-do-dono.md) | Saída do dono com sucessor ou apagamento do grupo | aceita |
| [032](032-fotos-de-grupo.md) | Fotos de grupo no disco do servidor, atrás de uma interface | aceita |
| [033](033-api-do-role.md) | API v1 do rolê: edição, propostas, votos e chat | aceita |
| [034](034-painel-de-moderacao.md) | Painel de moderação do admin global | aceita |
| [035](035-contador-de-cervejas.md) | Contador de cervejas temporário em `/cerveja`, em app separado | aceita |
