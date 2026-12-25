#!/usr/bin/env bash
# Makes a new backup passphrase. Backups made earlier still need the old one.  sudo bash server/new-passphrase.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
cd "$(dirname "$0")"; grep -q '^BACKUP_PASSPHRASE=' .env || { echo "Run server/setup-kali.sh first."; exit 1; }
sed -i "s#^BACKUP_PASSPHRASE=.*#BACKUP_PASSPHRASE=$(openssl rand -hex 16)#" .env
chown root:worldlink .env; chmod 640 .env; systemctl restart worldlink
echo "New backup passphrase saved. To see it and write it down:"
echo "  sudo grep PASSPHRASE $PWD/.env"
