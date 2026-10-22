#!/usr/bin/env bash
# Sao lưu CSDL hằng đêm (cron do setup-vps.sh cài: 02:30). Giữ 7 bản trên VPS; nếu đã cấu hình rclone remote "gdrive" thì chép thêm ra ngoài.
# Khôi phục:
#   gunzip -k backups/ClinicQueue_<ngày>.bak.gz
#   docker compose cp backups/ClinicQueue_<ngày>.bak db:/var/opt/mssql/backup/restore.bak
#   docker compose stop api
#   docker compose exec db /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P "$SA_PASSWORD" -C \
#     -Q "RESTORE DATABASE ClinicQueue FROM DISK='/var/opt/mssql/backup/restore.bak' WITH REPLACE"
#   docker compose start api
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a

TS=$(date +%F_%H%M)
FILE=ClinicQueue_$TS.bak
mkdir -p backups

docker compose exec -T db mkdir -p /var/opt/mssql/backup
docker compose exec -T db /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P "$SA_PASSWORD" -C -b \
  -Q "BACKUP DATABASE ClinicQueue TO DISK='/var/opt/mssql/backup/$FILE' WITH INIT"
docker compose cp "db:/var/opt/mssql/backup/$FILE" "backups/$FILE"
docker compose exec -T db rm -f "/var/opt/mssql/backup/$FILE"
gzip -f "backups/$FILE"     # bản Express không hỗ trợ BACKUP ... WITH COMPRESSION
find backups -name 'ClinicQueue_*.bak.gz' -mtime +7 -delete

if command -v rclone >/dev/null && rclone listremotes | grep -q '^gdrive:'; then
  rclone copy backups gdrive:clinic-backup --max-age 25h
fi
echo "$(date '+%F %T') backup OK: backups/$FILE.gz"
