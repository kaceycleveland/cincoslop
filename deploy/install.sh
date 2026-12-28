#!/usr/bin/env bash
# Check main every two minutes. Run as the user that owns this checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(id -u)" != 0 ] || { echo "Run without sudo, as the user that owns the checkout." >&2; exit 1; }
docker info >/dev/null
sudo tee /etc/systemd/system/cincoslop-update.service >/dev/null <<EOF
[Unit]
Description=Update Cinco from main
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=oneshot
User=$(id -un)
WorkingDirectory=$PWD
ExecStart=/usr/bin/env bash deploy/update.sh
TimeoutStartSec=45min
EOF
sudo tee /etc/systemd/system/cincoslop-update.timer >/dev/null <<'EOF'
[Unit]
Description=Check for Cinco updates

[Timer]
OnBootSec=2min
OnUnitInactiveSec=2min

[Install]
WantedBy=timers.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now cincoslop-update.timer
systemctl list-timers cincoslop-update.timer --no-pager
