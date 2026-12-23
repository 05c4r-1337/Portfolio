#!/usr/bin/env bash
# Builds the client and the API and puts them on the server.
#   deploy/deploy.sh            deploy the site
#   deploy/deploy.sh --config   also install portfolio.service and the Caddyfile
set -euo pipefail

HOST=${PORTFOLIO_HOST:-root@89.126.251.176}
KEY=${PORTFOLIO_KEY:-$HOME/.ssh/portfolio_vps}
SSH="ssh -i $KEY -o IdentitiesOnly=yes"

cd "$(dirname "$0")/.."
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH

(cd client && npm ci --silent && npm run typecheck && npm run build)
rm -rf publish
# Self-contained: the server needs no .NET installation.
dotnet publish src/Portfolio.Api -c Release -r linux-x64 --self-contained -o publish

if [[ ${1:-} == --config ]]; then
  rsync -e "$SSH" --chown=root:root --chmod=F644 deploy/portfolio.service "$HOST:/etc/systemd/system/portfolio.service"
  rsync -e "$SSH" --chown=root:root --chmod=F644 deploy/Caddyfile "$HOST:/etc/caddy/Caddyfile"
  $SSH "$HOST" 'systemctl daemon-reload && systemctl enable portfolio && systemctl reload-or-restart caddy'
fi

rsync -az --delete --chown=root:root -e "$SSH" publish/ "$HOST:/opt/portfolio/"
$SSH "$HOST" 'systemctl restart portfolio
  for _ in $(seq 20); do curl -fsS localhost:5080/api/health && echo && exit 0; sleep 1; done 2>/dev/null
  journalctl -u portfolio -n 30 --no-pager; exit 1'
