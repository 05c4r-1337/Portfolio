#!/usr/bin/env bash
# Saves the Telegram bot token on the server and sends a test message.
# The token is typed in hidden and never ends up in git, the shell history or a process list.
set -euo pipefail

HOST=${PORTFOLIO_HOST:-root@89.126.251.176}
KEY=${PORTFOLIO_KEY:-$HOME/.ssh/portfolio_vps}

read -rsp 'Bot token from @BotFather (hidden): ' TOKEN
echo
[[ $TOKEN =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "That doesn't look like a bot token (123456:ABC...)."; exit 1; }

printf '%s\n' "$TOKEN" | ssh -i "$KEY" -o IdentitiesOnly=yes "$HOST" '
  set -eu
  umask 077
  read -r token
  chat=$(sed -n "s/^Telegram__ChatId=//p" /etc/portfolio.env)
  [ -n "$chat" ] || { echo "Telegram__ChatId is missing in /etc/portfolio.env"; exit 1; }
  # curl reads the address from stdin, so the token is not visible in ps.
  answer=$(printf "url = https://api.telegram.org/bot%s/sendMessage\n" "$token" |
    curl -sS -K - --data-urlencode "chat_id=$chat" --data-urlencode "text=Portföljen är kopplad. Nya meddelanden kommer hit.") || true
  case $answer in
    *"\"ok\":true"*) ;;
    *) echo "Telegram said no: $answer"; echo "Have you pressed Start in the chat with the new bot?"; exit 1 ;;
  esac
  { grep -v "^Telegram__BotToken=" /etc/portfolio.env || true; printf "Telegram__BotToken=%s\n" "$token"; } > /etc/portfolio.env.new
  mv /etc/portfolio.env.new /etc/portfolio.env
  systemctl restart portfolio
  sleep 3
  curl -fsS localhost:5080/api/health >/dev/null && echo "Done. Check Telegram for the test message."'
