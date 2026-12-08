#!/usr/bin/env sh
# Restaura um backup: ./scripts/restore.sh backups/boramarcar-AAAAMMDD-HHMMSS.sql.gz
# ATENÇÃO: substitui os dados atuais do banco.
set -eu
[ $# -eq 1 ] || { echo "uso: $0 <arquivo.sql.gz>"; exit 1; }
cd "$(dirname "$0")/.."
. ./.env
gunzip -c "$1" | docker compose exec -T db psql -U "${POSTGRES_USER:-rolezeiros}" -d "${POSTGRES_DB:-rolezeiros}" -v ON_ERROR_STOP=1
echo "restaurado de $1"
