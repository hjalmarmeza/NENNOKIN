#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/neno-kin"
DATA_DIR="$APP_DIR/data"
BACKUP_DIR="$APP_DIR/backups"
DB_FILE="$DATA_DIR/neno.db"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
WORK_DIR="$(mktemp -d)"
ARCHIVE="$BACKUP_DIR/neno-backup-$STAMP.tar.gz"

cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

if [[ "${1:-}" == "--install-timer" ]]; then
  SERVICE_USER="${SUDO_USER:-$USER}"
  sudo mkdir -p "$BACKUP_DIR"
  sudo chown -R "$SERVICE_USER":"$SERVICE_USER" "$BACKUP_DIR"
  sudo tee /etc/systemd/system/neno-kin-backup.service >/dev/null <<EOF
[Unit]
Description=NENNO KIN Daily Atomic SQLite Backup

[Service]
Type=oneshot
User=$SERVICE_USER
ExecStart=$APP_DIR/backup_neno.sh
EOF

  sudo tee /etc/systemd/system/neno-kin-backup.timer >/dev/null <<EOF
[Unit]
Description=Run NENNO KIN backup daily at 03:30

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true

[Install]
WantedBy=timers.target
EOF

  sudo systemctl daemon-reload
  sudo systemctl enable --now neno-kin-backup.timer
  echo "Timer diario neno-kin-backup.timer instalado y activo (03:30)."
fi

mkdir -p "$BACKUP_DIR"

if [[ ! -f "$DB_FILE" ]]; then
  echo "ERROR: No se encuentra $DB_FILE" >&2
  exit 1
fi

# Atomic online SQLite backup via Python stdlib (no lock disruption to running service)
python3 - "$DB_FILE" "$WORK_DIR/neno.db" <<'PY'
import sqlite3, sys
src = sqlite3.connect(sys.argv[1], timeout=30)
dst = sqlite3.connect(sys.argv[2])
with dst:
    src.backup(dst)
dst.close()
src.close()
PY

for extra in vapid_private.pem vapid_public.pem; do
  if [[ -f "$DATA_DIR/$extra" ]]; then
    cp -p "$DATA_DIR/$extra" "$WORK_DIR/$extra"
  fi
done

tar -C "$WORK_DIR" -czf "$ARCHIVE" .
sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"

# Retain last 30 backups cleanly
ls -1t "$BACKUP_DIR"/neno-backup-*.tar.gz 2>/dev/null | tail -n +31 | xargs -r rm -f
ls -1t "$BACKUP_DIR"/neno-backup-*.tar.gz.sha256 2>/dev/null | tail -n +31 | xargs -r rm -f

echo "Backup OK: $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"
