#!/usr/bin/env sh
# Backup diário do Postgres (RNF06): pg_dump comprimido em ./backups,
# mantém os 14 mais recentes e, se BACKUP_REMOTE estiver definido, envia uma
# cópia para fora do servidor com rclone (S3, Backblaze, Google Drive...).
#
# Agendar no servidor (crontab -e), todo dia às 4h:
#   0 4 * * * cd /opt/arist.eu && ./scripts/backup.sh >> backups/backup.log 2>&1
set -eu

cd "$(dirname "$0")/.."
. ./.env

mkdir -p backups
stamp="$(date +%Y%m%d-%H%M%S)"
tmp="backups/.rolezeiros-$stamp.sql"
file="backups/rolezeiros-$stamp.sql.gz"

# Sem pipe: se o pg_dump falhar, o script para aqui e nenhum backup antigo é apagado.
if ! docker compose exec -T db pg_dump -U "${POSTGRES_USER:-rolezeiros}" -d "${POSTGRES_DB:-rolezeiros}" --clean --if-exists > "$tmp"; then
  echo "ERRO: pg_dump falhou; backups antigos mantidos" >&2
  rm -f "$tmp"
  exit 1
fi
if ! grep -q "PostgreSQL database dump complete" "$tmp"; then
  echo "ERRO: dump incompleto; backups antigos mantidos" >&2
  rm -f "$tmp"
  exit 1
fi
gzip -c "$tmp" > "$file"
rm -f "$tmp"
echo "backup salvo em $file ($(du -h "$file" | cut -f1))"

# Apaga só os arquivos antigos deste padrão, do 15º em diante.
find backups -maxdepth 1 -name 'rolezeiros-*.sql.gz' -type f | sort -r | tail -n +15 | while read -r old; do
  rm -f "$old"
done

if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone copy "$file" "$BACKUP_REMOTE"
  echo "cópia enviada para $BACKUP_REMOTE"
fi
