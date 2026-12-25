#!/usr/bin/env bash
# Sets an admin's password on this machine, or creates an admin.  sudo bash server/admin-password.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
cd "$(dirname "$0")"
NODE="$(sed -n 's/^ExecStart=\([^ ]*\).*/\1/p' /etc/systemd/system/worldlink.service 2>/dev/null || true)"
[ -x "$NODE" ] || { echo "Run server/setup-kali.sh first."; exit 1; }
echo "Admins on this server now:"; "$NODE" --env-file=.env scripts/set-admin.js list
read -r -p "Email to use, one above or a new one: " ADMIN_EMAIL
while :; do read -r -s -p "New password, 12 characters or more: " ADMIN_PASSWORD; echo; read -r -s -p "Again: " A2; echo; [ "$ADMIN_PASSWORD" = "$A2" ] && [ "${#ADMIN_PASSWORD}" -ge 12 ] && break; echo "Too short, or not the same. Try again."; done
export ADMIN_EMAIL ADMIN_PASSWORD; "$NODE" --env-file=.env scripts/set-admin.js
