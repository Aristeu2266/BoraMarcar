# ADR-007: Aprovação por status e admin separado

**Status:** aceita

## Decisão
Campo `status` na conta (`pending`, `approved`, `rejected`, `disabled`) e um único usuário `admin`
(papel `admin`), com senha compartilhada, criado no primeiro start a partir de `ADMIN_PASSWORD`.

## Consequências
- Qualquer pessoa com o link pede conta, mas nada é visível até a aprovação.
- O admin só vê a tela de contas: aprovar, rejeitar, desativar, reativar e gerar senha temporária.
  Ele não participa de rolês nem aparece no calendário; as telas de membro o mandam para `/admin`.
- Um índice único parcial garante no banco que só existe um admin.
- Como a senha do admin é compartilhada: limite de tentativas mais duro e troca de senha que encerra as outras sessões.
- Código de convite fica para depois, se aparecer spam.
