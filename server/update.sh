#!/usr/bin/env bash
# Gets the newest version from Git, after making a backup.  sudo bash server/update.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
cd "$(dirname "$0")"; SRV="$PWD"
NODE="$(sed -n 's/^ExecStart=\([^ ]*\).*/\1/p' /etc/systemd/system/worldlink.service 2>/dev/null || true)"
[ -x "$NODE" ] || { echo "Run server/setup-kali.sh first."; exit 1; }
export PATH="$(dirname "$NODE"):$PATH"
systemctl start worldlink; runuser -u worldlink -- npm run -s backup
git -C .. pull --ff-only
npm ci --omit=dev --no-fund --no-audit --silent
npm run -s migrate
systemctl restart worldlink
for _ in $(seq 1 20); do curl -fs http://127.0.0.1:8080/api/health/ready >/dev/null 2>&1 && { echo "Updated and running."; exit 0; }; sleep 1; done
echo "The server did not start. Look at: journalctl -u worldlink -n 50"; exit 1
