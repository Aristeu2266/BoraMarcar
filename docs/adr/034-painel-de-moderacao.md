# ADR-034: Painel de moderação do admin global

**Status:** aceita

## Contexto
Com o cadastro livre (ADR-024) e vários grupos (ADR-026), o admin global deixou de aprovar contas, mas
continua sendo quem age quando algo dá errado: uma conta abusiva, um grupo ou uma foto que não deveriam
existir. A tela do admin listava todas as contas numa página só e não mostrava grupos. O plano aprovado
deixou como passo opcional "um painel de moderação simples, com busca de contas e grupos, desativar conta e
apagar grupo".

## Decisão
- **Uma tela, duas abas** (`/admin?aba=contas|grupos`), com busca e filtro na URL, para dar para voltar e
  compartilhar o link. No topo, quatro números: contas ativas, desativadas, grupos e rolês por vir.
- **Contas:** busca por nome ou usuário (ILIKE, com `%` e `_` tratados como letras), filtro Ativas ou
  Desativadas, as 50 mais novas por vez (o painel avisa quando há mais e pede para refinar). Cada conta
  mostra se tem Google, em quantos grupos está e de quantos é dona. As ações continuam as de antes:
  senha temporária, desativar, reativar e apagar (ADR-023).
- **Grupos:** busca pelo nome do grupo ou pelo usuário do dono, filtro Ativos ou Apagados, com dono,
  membros (o dono primeiro), rolês por vir e datas. O admin pode:
  - **Apagar o grupo**, com o mesmo apagamento lógico de quando o dono sai sem sucessor (ADR-031). Todos
    os membros, o dono incluído, recebem no sino "O grupo X foi apagado pela moderação do BoraMarcar". O
    aviso não mostra o admin como pessoa.
  - **Tirar a foto**, que volta às iniciais e apaga o arquivo; o dono pode pôr outra.
- **Só pelo site.** O admin não usa a API v1 (o login pela API já recusa a conta admin), então o painel
  não ganha rotas `/api/v1`. As regras ficam em `src/domain/moderation.ts`, como as de membro, e as telas
  chamam server actions finas.
- **Fora do escopo:** restaurar grupo apagado, editar nome ou descrição de grupo alheio e um registro de
  ações do admin. Ficam para quando houver necessidade real.

## Consequências
- O admin encontra qualquer conta ou grupo sem rolar uma lista longa, e o painel aguenta o crescimento.
- Apagar um grupo pela moderação é tão definitivo quanto o apagamento pelo dono: pelo site, não volta.
