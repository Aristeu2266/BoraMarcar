# ADR-007: Aprovação por status e admin separado

**Status:** aprovação de contas substituída pela ADR-024 (cadastro livre); o admin separado continua. Status `deleted` e exclusão de contas na ADR-023

## Decisão
Campo `status` na conta (`pending`, `approved`, `rejected`, `disabled`) e um único usuário `admin`
(papel `admin`), com senha compartilhada, criado no primeiro start a partir de `ADMIN_PASSWORD`.

## Consequências
- Qualquer pessoa com o link pede conta, mas nada é visível até a aprovação.
- O admin só vê a tela de contas: aprovar, rejeitar, desativar, reativar, gerar senha temporária e,
  desde a ADR-023, apagar contas desativadas ou rejeitadas.
  Ele não participa de rolês nem aparece no calendário; as telas de membro o mandam para `/admin`.
- Um índice único parcial garante no banco que só existe um admin.
- Como a senha do admin é compartilhada: limite de tentativas mais duro e troca de senha que encerra as outras sessões.
- Código de convite fica para depois, se aparecer spam.
