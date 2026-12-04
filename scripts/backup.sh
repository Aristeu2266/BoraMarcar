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
file="backups/rolezeiros-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-rolezeiros}" -d "${POSTGRES_DB:-rolezeiros}" --clean --if-exists | gzip > "$file"
echo "backup salvo em $file ($(du -h "$file" | cut -f1))"

# Apaga só os arquivos antigos deste padrão, do 15º em diante.
find backups -maxdepth 1 -name 'rolezeiros-*.sql.gz' -type f | sort -r | tail -n +15 | while read -r old; do
  rm -f "$old"
done

if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone copy "$file" "$BACKUP_REMOTE"
  echo "cópia enviada para $BACKUP_REMOTE"
fi
