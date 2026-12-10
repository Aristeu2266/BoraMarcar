# ADR-033: API v1 do rolê: edição, propostas, votos e chat

**Status:** aceita

## Contexto
A API v1 (ADR-024) já cobria contas, grupos, convites, calendário e presença, mas a página do rolê ainda
dependia só de server actions para editar o rolê, propor mudanças, votar e conversar. O app de celular
futuro (e o backend em Java) precisa fazer tudo isso pela API, com as mesmas regras.

## Decisão
- **Mesmas regras, mesma camada.** As rotas chamam as funções de `src/domain` que as server actions já usam
  (`updateEventDetails`, `changeEventDirectly`, `createProposal`, `voteOnTimeProposal`, `supportProposal`,
  `decideProposal`, `postComment`, `listComments`). Nenhuma regra nova mora na rota.
- **Recursos:**
  - `PATCH /roles/{id}`: só o criador. Nome e descrição mudam sempre; data, horário e local só direto
    enquanto ele é o único presente. Com mais gente, 409 `needs_vote`, e o caminho é uma proposta.
  - `POST /roles/{id}/propostas`: `campo` é `horario`, `local` ou `data`. Quem propõe já vota a favor. Uma
    proposta aberta igual recebe o voto em vez de abrir outra (200 com `juntou: true`; senão 201).
  - `PUT|DELETE /propostas/{id}/voto`: votos a favor ou contra, só em proposta de horário.
  - `PUT|DELETE /propostas/{id}/apoio`: apoio em proposta de local ou data (quem decide é o criador).
  - `POST /propostas/{id}/aceitar|recusar`: decisão do criador em local ou data.
  - `GET|POST /roles/{id}/mensagens`: o chat. `GET ?depois=<id>` traz só as mensagens novas, para o app
    chamar de novo quando o SSE avisar.
- **Propostas dentro do rolê.** `GET /roles/{id}` passa a trazer `propostasAbertas` e `propostasFechadas`,
  com contagem de votos e `meuVoto`, para a tela montar tudo numa chamada.
- **Nomes em português na API** (`campo`, `situacao`, `a_favor`), como o resto da v1; os códigos de erro
  continuam os do domínio (`proposal_closed`, `wrong_field`, `not_creator`...), com status HTTP em
  `STATUS_BY_CODE`.

## Consequências
- A web e o app usam as mesmas regras; o teste e2e "API v1: rolê com propostas, votos e chat" cobre o fluxo.
- Em uma reescrita em Java, `docs/api/openapi.yaml` é o contrato a manter.
