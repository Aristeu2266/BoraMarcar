# ADR-006: Calendário feito à mão

**Status:** aceita

## Decisão
Uma grade mensal em CSS Grid (`src/components/calendar.tsx`), sem biblioteca de calendário.

## Consequências
- Controle total do visual no celular e do "mapa de calor": a cor do dia é a fração dos membros
  aprovados que está livre (até 25%, 50%, 75%, mais de 75%).
- A interação é só tocar num dia; o painel do dia mostra os nomes, os horários, os rolês e o
  formulário "o dia todo / a partir das HH:MM".
- A grade é calculada no servidor (`monthGrid`) com datas puras, sem `Date` local (ver ADR-012).
