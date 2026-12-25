#!/usr/bin/env bash
# Sets up the WorldLink server on Kali, Debian or Ubuntu. Safe to run again: it keeps the
# database, the .env file and the certificate it finds.
#   sudo bash server/setup-kali.sh
set -euo pipefail
say(){ printf '\n\033[1m%s\033[0m\n' "$*"; }
die(){ printf '\n%s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run it with sudo: sudo bash server/setup-kali.sh"
command -v apt-get >/dev/null || die "This script needs Kali, Debian or Ubuntu."
APP="$(cd "$(dirname "$0")/.." && pwd)"; SRV="$APP/server"; ENVF="$SRV/.env"; DATA=/var/lib/worldlink; RUNAS=worldlink
[ -f "$APP/aop-dashboard.html" ] || die "Run it from the WorldLink folder."
case "$APP" in /root/*|/home/*) die "Put the folder in /opt first, so the service can read it:
  sudo mv '$APP' /opt/worldlink && cd /opt/worldlink && sudo bash server/setup-kali.sh";; esac

say "1 of 6  Programs"
echo "  Downloading and installing. This can take several minutes on a slow connection."
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
APT=(apt-get -y -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)
"${APT[@]}" update
"${APT[@]}" install postgresql postgresql-client openssl ca-certificates curl git
node_ok(){ command -v node >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=9)?0:1)'; }
if ! node_ok; then "${APT[@]}" install nodejs npm || true; fi
node_ok || die "Node.js 22.9 or newer is needed and this system offers $(node -v 2>/dev/null || echo none).
Install it from https://nodejs.org/en/download and run this again."
command -v npm >/dev/null || "${APT[@]}" install npm

say "2 of 6  Service account and folders"
id "$RUNAS" >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin "$RUNAS"
install -d -m 700 -o "$RUNAS" -g "$RUNAS" "$DATA" "$DATA/backups" "$DATA/tls"

say "3 of 6  Database"
systemctl enable --now postgresql >/dev/null 2>&1 || service postgresql start
for _ in $(seq 1 30); do runuser -u postgres -- psql -qtAc 'select 1' >/dev/null 2>&1 && break; sleep 1; done
PORT_PG="$(runuser -u postgres -- psql -qtAc 'show port')" || die "PostgreSQL did not start. Look at: journalctl -u postgresql"
if [ ! -f "$ENVF" ]; then
  DBPW="$(openssl rand -hex 24)"; PASS="$(openssl rand -hex 16)"
  if [ "$(runuser -u postgres -- psql -qtAc "select 1 from pg_roles where rolname='worldlink_app'")" = 1 ]; then runuser -u postgres -- psql -q -c "alter role worldlink_app login password '$DBPW'"; else runuser -u postgres -- psql -q -c "create role worldlink_app login password '$DBPW'"; fi
  [ "$(runuser -u postgres -- psql -qtAc "select 1 from pg_database where datname='worldlink_local'")" = 1 ] || runuser -u postgres -- createdb -O worldlink_app worldlink_local
  KEY="$(grep -oE "sb_publishable_[A-Za-z0-9_-]+" "$APP/aop-dashboard.html" | head -1 || true)"
  umask 077
  sed -e "s#^DATABASE_URL=.*#DATABASE_URL=postgresql://worldlink_app:$DBPW@127.0.0.1:$PORT_PG/worldlink_local#" -e "s#^BACKUP_DIR=.*#BACKUP_DIR=$DATA/backups#" -e "s#^BACKUP_PASSPHRASE=.*#BACKUP_PASSPHRASE=$PASS#" -e "s#^SUPABASE_KEY=.*#SUPABASE_KEY=$KEY#" -e "s#^TLS_CERT=.*#TLS_CERT=$DATA/tls/cert.pem#" -e "s#^TLS_KEY=.*#TLS_KEY=$DATA/tls/key.pem#" "$SRV/.env.example" > "$ENVF"
  umask 022
fi
chown root:"$RUNAS" "$ENVF"; chmod 640 "$ENVF"

say "4 of 6  Certificate for the office network"
IP="$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^(10|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.' | head -1 || true)"; NAME="$(hostname)"
if [ ! -f "$DATA/tls/cert.pem" ] || { [ -n "$IP" ] && ! openssl x509 -in "$DATA/tls/cert.pem" -noout -ext subjectAltName | grep -qw "$IP"; }; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 825 -subj "/CN=WorldLink $NAME" -addext "subjectAltName=DNS:$NAME,DNS:$NAME.local,DNS:localhost,IP:127.0.0.1${IP:+,IP:$IP}" -keyout "$DATA/tls/key.pem" -out "$DATA/tls/cert.pem" 2>/dev/null
fi
chown "$RUNAS:$RUNAS" "$DATA"/tls/*; chmod 600 "$DATA/tls/key.pem"

say "5 of 6  Application"
cd "$SRV"; npm ci --omit=dev --no-fund --no-audit --silent
npm run -s migrate
if [ "$(runuser -u postgres -- psql -d worldlink_local -qtAc 'select count(*) from worldlink_admins')" = 0 ]; then
  echo; echo "Create the first admin account for this server."
  read -r -p "  Your email: " ADMIN_EMAIL; read -r -p "  Your name: " ADMIN_NAME
  while :; do read -r -s -p "  Password, 12 characters or more: " ADMIN_PASSWORD; echo; read -r -s -p "  Again: " A2; echo; [ "$ADMIN_PASSWORD" = "$A2" ] && [ "${#ADMIN_PASSWORD}" -ge 12 ] && break; echo "  Too short, or not the same. Try again."; done
  export ADMIN_EMAIL ADMIN_NAME ADMIN_PASSWORD; npm run -s create-admin; unset ADMIN_PASSWORD A2
else
  echo "  This database already has an admin, so your earlier accounts and data are kept."
fi

say "6 of 6  Start, and start again after every restart"
EXTRA="$(grep -E "^BACKUP_(COPY|GIT)_DIR=." "$ENVF" | cut -d= -f2- | sed "s/^/-/" | tr "\n" " " || true)"
cat > /etc/systemd/system/worldlink.service <<UNIT
[Unit]
Description=WorldLink NBU-6 server
After=network-online.target postgresql.service
Wants=network-online.target
Requires=postgresql.service

[Service]
User=$RUNAS
WorkingDirectory=$SRV
ExecStart=$(command -v node) --env-file=.env src/server.js
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA $EXTRA

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload; systemctl enable worldlink >/dev/null 2>&1; systemctl restart worldlink; sleep 3
for _ in $(seq 1 20); do [ "$(systemctl is-active worldlink)" = active ] && curl -fs http://127.0.0.1:8080/api/health/ready >/dev/null 2>&1 && OK=1 && break; sleep 1; done
[ "${OK:-}" = 1 ] || die "The server did not start. Look at: journalctl -u worldlink -n 50
If it says EADDRINUSE, an older copy is still running. See which:  sudo ss -ltnp | grep 8080"

say "Ready"
echo "  On this machine and the office network:  https://${IP:-$NAME}:$(sed -n "s/^LAN_PORT=//p" "$ENVF")/server"
echo "  The browser warns about the certificate the first time, because this machine made it itself."
echo "  For mobile data, follow 'Open it from outside' in server/README.md."
echo; echo "  Write down the backup passphrase and keep it away from this machine. Without it, no backup can be opened."
echo "  Don't share it or paste it in a chat. To see it:  sudo grep PASSPHRASE $ENVF"
echo; echo "  Forgot the admin password?  sudo bash $SRV/admin-password.sh"
