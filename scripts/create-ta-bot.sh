#!/usr/bin/env bash
# Creates the account ta-bot.leksis.eu on our PDS and publishes the Tamil language record from it.
#
#   bash scripts/create-ta-bot.sh [ssh host, "leksis" by default]
#
# Run it from a computer that reaches the server over SSH. The password is made on the server and stays
# there, in ~/.ta-bot-password, readable by its owner only; it is never printed. It can be run again: the
# account is then only logged in, and the record written again.
set -euo pipefail
cd "$(dirname "$0")/.."

{
  printf 'const record = '
  cat docs/plan/tamil/language-record.json
  printf ';\n'
  cat scripts/create-ta-bot.mjs
} | ssh "${1:-leksis}" '
  set -eu
  for d in ~/opt/leksis.eu /opt/leksis.eu ~/leksis.eu; do [ -f "$d/docker-compose.yml" ] && cd "$d" && break; done
  file=~/.ta-bot-password
  [ -s "$file" ] || (umask 077; openssl rand -hex 24 > "$file")
  { printf "const password = \"%s\";\n" "$(cat "$file")"; cat; } |
    docker compose exec -T api node --input-type=module -
'
