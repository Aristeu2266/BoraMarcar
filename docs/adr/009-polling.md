# ADR-009: Chat e avisos por consulta periódica

**Status:** substituída pela [ADR-020](020-tempo-real-com-sse-e-listen-notify.md)

## Opções
1. A página pergunta ao servidor de tempos em tempos (polling).
2. WebSocket ou Server-Sent Events.

## Decisão
Opção 1. O chat consulta `/api/roles/:id/mensagens?depois=<último id>` a cada 5 s; o pop-up de avisos
consulta `/api/avisos` a cada 30 s. As duas param enquanto a aba está escondida.

## Consequências
- Código simples, que funciona atrás de qualquer proxy e sem estado no servidor.
- A consulta incremental por id devolve só o que é novo, então o custo é quase zero com poucos usuários.
- Tempo real de verdade fica para depois, se fizer falta.
