#!/usr/bin/env bash
# Triển khai một phiên bản image lên VPS, tự quay lui nếu API không lên.
# Pipeline gọi: /opt/clinic/deploy.sh <image_tag>      (tag = commit SHA)
# Quay lui tay: /opt/clinic/deploy.sh <tag_cũ>          (xem tag đã chạy: cat /opt/clinic/deploy-history.log)
set -euo pipefail
cd "$(dirname "$0")"

NEW_TAG=${1:?Thiếu image tag}
OLD_TAG=$(grep -E '^IMAGE_TAG=' .env | cut -d= -f2-)

set_tag() { sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$1/" .env; }

# API khởi động xong (đã chạy migration, kết nối được DB) thì /health trả 200. Gọi từ trong mạng Docker qua container edge.
wait_healthy() {
  for _ in $(seq 1 40); do
    if docker compose exec -T edge wget -qO /dev/null http://api:8080/health 2>/dev/null; then return 0; fi
    sleep 3
  done
  return 1
}

echo ">> Triển khai $NEW_TAG (đang chạy: $OLD_TAG)"
set_tag "$NEW_TAG"
docker compose pull api edge
docker compose up -d --no-build --remove-orphans

if wait_healthy; then
  echo "$(date '+%F %T') $NEW_TAG" >> deploy-history.log
  docker image prune -f >/dev/null
  echo ">> OK: $NEW_TAG đang chạy"
  exit 0
fi

echo "!! API không khỏe sau 120 giây — log gần nhất:"
docker compose logs --tail=60 api || true
if [ "$OLD_TAG" != "$NEW_TAG" ] && [ "$OLD_TAG" != "latest" ]; then
  echo "!! Quay lui về $OLD_TAG"
  set_tag "$OLD_TAG"
  docker compose up -d --no-build
  wait_healthy && echo ">> Đã quay lui về $OLD_TAG" || echo "!! Bản cũ cũng không lên — kiểm tra: docker compose logs db api"
fi
exit 1
