#!/usr/bin/env bash
# Thiết lập VPS Ubuntu 22.04/24.04 một lần, chạy bằng root:
#   scp deploy/setup-vps.sh root@<IP>:/root/ && ssh root@<IP> bash /root/setup-vps.sh <DOMAIN>
# Làm: cập nhật hệ thống, múi giờ, swap, Docker, tường lửa, fail2ban, user deploy, /opt/clinic + .env bí mật ngẫu nhiên, cron backup.
# KHÔNG tắt đăng nhập root/mật khẩu — làm tay sau khi đã thử `ssh deploy@<IP>` thành công (in hướng dẫn ở cuối).
set -euo pipefail
DOMAIN=${1:?Dùng: setup-vps.sh <domain, vd 103-1-2-3.sslip.io>}
APP_DIR=/opt/clinic

[ "$(uname -m)" = "x86_64" ] || { echo "Cần CPU x86_64 (SQL Server không có bản ARM)"; exit 1; }

echo ">> Cập nhật hệ thống + gói cần thiết"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y && apt-get upgrade -y
apt-get install -y ca-certificates curl ufw fail2ban unattended-upgrades openssl

echo ">> Múi giờ Asia/Ho_Chi_Minh"
timedatectl set-timezone Asia/Ho_Chi_Minh

if ! swapon --show | grep -q /swapfile; then
  echo ">> Tạo swap 2 GB"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/99-swap.conf
fi

if ! command -v docker >/dev/null; then
  echo ">> Cài Docker Engine + compose plugin"
  curl -fsSL https://get.docker.com | sh
fi
# Giới hạn log container để không đầy ổ
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
JSON
systemctl restart docker

echo ">> Tường lửa: chỉ mở SSH, HTTP, HTTPS"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
systemctl enable --now fail2ban

if ! id deploy >/dev/null 2>&1; then
  echo ">> Tạo user deploy (đăng nhập bằng cùng SSH key với root)"
  adduser --disabled-password --gecos "" deploy
  mkdir -p /home/deploy/.ssh
  cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
  chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
fi
usermod -aG docker deploy

echo ">> Thư mục ứng dụng $APP_DIR"
mkdir -p $APP_DIR/secrets $APP_DIR/backups
if [ ! -f $APP_DIR/.env ]; then
  SA=$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 24)
  cat > $APP_DIR/.env <<ENV
DOMAIN=$DOMAIN
REGISTRY=ghcr.io/thanhlinhit
IMAGE_TAG=latest
SA_PASSWORD=Sa_${SA}9!
JWT_KEY=$(openssl rand -base64 48 | tr -d '\n')
INITIAL_ADMIN_PHONE=
INITIAL_ADMIN_PASSWORD=
SEED_DEMO_DATA=false
MSSQL_MEMORY_LIMIT_MB=$( [ "$(free -m | awk '/Mem:/{print $2}')" -ge 3500 ] && echo 2048 || echo 1024 )
DB_PORT=1433
ENV
  echo "   Đã sinh .env với SA_PASSWORD + JWT_KEY ngẫu nhiên"
fi
chmod 600 $APP_DIR/.env
chown -R deploy:deploy $APP_DIR
# Khoá Firebase đọc bởi user của container API (UID 1654 — APP_UID của image .NET)
[ -f $APP_DIR/secrets/firebase-service-account.json ] && chown 1654 $APP_DIR/secrets/firebase-service-account.json && chmod 400 $APP_DIR/secrets/firebase-service-account.json

echo ">> Cron backup CSDL 02:30 hằng ngày"
echo "30 2 * * * deploy $APP_DIR/backup.sh >> $APP_DIR/backups/backup.log 2>&1" > /etc/cron.d/clinic-backup

cat <<DONE

==== Xong. Việc còn lại ====
1. Từ máy bạn thử:  ssh deploy@<IP>  →  docker ps   (phải chạy được, không hỏi mật khẩu)
2. Khi (1) OK, khoá SSH lại (chạy bằng root):
     sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
     systemctl restart ssh
3. Đặt INITIAL_ADMIN_PHONE / INITIAL_ADMIN_PASSWORD trong $APP_DIR/.env cho lần chạy đầu
4. (Tuỳ chọn) chép khoá Firebase Admin vào $APP_DIR/secrets/firebase-service-account.json rồi chạy lại script này để đặt quyền
5. Push lên main → GitHub Actions build + triển khai. Web: https://quanly.$DOMAIN  App: https://benhnhan.$DOMAIN
DONE
