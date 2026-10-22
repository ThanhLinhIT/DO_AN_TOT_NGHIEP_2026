# Image cổng vào (Caddy) chứa sẵn bản build web nhân viên + app bệnh nhân bản web.
# Build context: thư mục gốc repo
#   docker build -f deploy/edge.Dockerfile --build-arg API_BASE_URL=https://benhnhan.<domain> -t clinic-edge .

# ---------- Web nhân viên (React + Vite) ----------
FROM node:22-alpine AS web
WORKDIR /src
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ---------- App bệnh nhân bản web (Flutter) ----------
FROM ghcr.io/cirruslabs/flutter:3.29.3 AS pwa
# PWA gọi API cùng origin (benhnhan.<domain>/api) → không cần CORS
ARG API_BASE_URL
WORKDIR /src
COPY mobile_app/pubspec.yaml mobile_app/pubspec.lock ./
RUN flutter pub get
COPY mobile_app/ ./
# firebase.local.json + web/firebase-config.js (không commit, CI tạo từ Secrets) bật Web Push; thiếu thì app chỉ dùng SignalR
RUN if [ -f firebase.local.json ]; then FIREBASE="--dart-define-from-file=firebase.local.json"; fi; \
    flutter build web --release --dart-define=API_BASE_URL=${API_BASE_URL} $FIREBASE

# ---------- Caddy ----------
FROM caddy:2-alpine
ENV TZ=Asia/Ho_Chi_Minh
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web /src/dist /srv/quanly
COPY --from=pwa /src/build/web /srv/benhnhan
