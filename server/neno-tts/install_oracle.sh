#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/neno-kin"
MODEL_DIR="$APP_DIR/models"
SERVICE_USER="${SUDO_USER:-$USER}"
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== Instalando NENNO KIN Backend Unificado en Oracle Ampere (sin tocar otros servicios) ==="
if ! python3 -m venv --help >/dev/null 2>&1; then
  sudo apt-get update && sudo apt-get install -y python3-venv
fi

sudo mkdir -p "$APP_DIR" "$MODEL_DIR" "$APP_DIR/cache" "$APP_DIR/data"
sudo chown -R "$SERVICE_USER":"$SERVICE_USER" "$APP_DIR"

cp -f "$SRC_DIR/app.py" "$APP_DIR/app.py"
cp -f "$SRC_DIR/requirements.txt" "$APP_DIR/requirements.txt"
cp -f "$SRC_DIR/verses_365_rvc.json" "$APP_DIR/verses_365_rvc.json"

python3 -m venv "$APP_DIR/venv"
"$APP_DIR/venv/bin/pip" install --upgrade pip
"$APP_DIR/venv/bin/pip" install -r "$APP_DIR/requirements.txt"

if [ ! -f "$MODEL_DIR/es_ES-sharvard-medium.onnx" ]; then
  echo "Descargando Voz de NENNO (es_ES-sharvard-medium)..."
  curl -fL -o "$MODEL_DIR/es_ES-sharvard-medium.onnx" \
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx"
  curl -fL -o "$MODEL_DIR/es_ES-sharvard-medium.onnx.json" \
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx.json"
fi

sudo tee /etc/systemd/system/neno-kin.service >/dev/null <<EOF
[Unit]
Description=NENNO KIN Unified Backend (SQLite + Web Push + Voz de NENNO)
After=network.target

[Service]
User=$SERVICE_USER
WorkingDirectory=$APP_DIR
Environment=OMP_NUM_THREADS=2
ExecStartPre=+/bin/sh -c 'iptables -C INPUT -s 172.16.0.0/12 -p tcp --dport 8787 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -s 172.16.0.0/12 -p tcp --dport 8787 -j ACCEPT'
ExecStart=$APP_DIR/venv/bin/uvicorn app:app --host 0.0.0.0 --port 8787
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

# Permitir acceso solo desde la red interna Docker (AzuraCast Nginx) y localhost; bloqueado al exterior
if command -v ufw >/dev/null 2>&1; then
  sudo ufw allow from 172.16.0.0/12 to any port 8787 proto tcp >/dev/null 2>&1 || true
fi

sudo systemctl daemon-reload
sudo systemctl enable neno-kin
sudo systemctl restart neno-kin

sleep 2
curl -fsS http://127.0.0.1:8787/health
echo ""
echo "✅ NENNO KIN backend activo en puerto interno 8787"
