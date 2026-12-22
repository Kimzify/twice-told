#!/bin/bash
# Let friends search on this computer. Only while this runs:
# Ctrl+C, or closing the window, cuts it off at once. Needs: brew install tailscale
#
# Tailscale gives this computer an address on the internet that leads to one program only, the server on
# $port. It runs here without administrator rights, and does not change the network of the computer.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./cloud.env; . ./site.env; set +a
[ -n "${TWICE_TOLD_INVITE:-}" ] && [ -n "${TWICE_TOLD_PAGE:-}" ] || { echo "site.env needs TWICE_TOLD_INVITE and TWICE_TOLD_PAGE"; exit 1; }
command -v tailscaled >/dev/null || { echo "First: brew install tailscale"; exit 1; }
port=8020
folder=$PWD/.laptop  # the sign-in of Tailscale: private, and not in git
mkdir -p "$folder"; chmod 700 "$folder"
tunnel() { tailscale --socket "$folder/socket" "$@"; }
answers() { curl -s -o /dev/null -m 2 "$1"; }
until_ready() { for _ in $(seq 100); do "$@" && return; sleep 0.3; done; echo "Not ready: $*. See $folder"; exit 1; }

if answers "http://127.0.0.1:$port"; then echo "Something already runs on port $port"; exit 1; fi
started=()
stop() {
  trap - EXIT INT TERM HUP
  [ ${#started[@]} -eq 0 ] || kill "${started[@]}" 2>/dev/null || true
  wait 2>/dev/null || true
  echo; echo "Cut off. Nobody can reach this computer any more."
}
trap stop EXIT
trap 'exit 0' INT TERM HUP

if ! answers http://127.0.0.1:6333/readyz; then
  ./start_qdrant.sh >"$folder/qdrant.log" 2>&1 & started+=($!)
  until_ready answers http://127.0.0.1:6333/readyz
fi
tailscaled --tun=userspace-networking --statedir "$folder" --socket "$folder/socket" >"$folder/tailscale.log" 2>&1 & started+=($!)
until_ready test -S "$folder/socket"
tunnel up --hostname twice-told --accept-dns=false  # the first time, this shows a link to sign in
name=$(tunnel status --json | python3 -c 'import json, sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')

# Never open to everybody: strangers are answered by Google's server, not by this computer.
TWICE_TOLD_OPEN= TWICE_TOLD_HOSTS=$name PORT=$port .venv/bin/python -u -m twice_told.web >"$folder/server.log" 2>&1 & started+=($!)
until_ready answers "http://127.0.0.1:$port"
caffeinate -i -w $$ & started+=($!)  # no sleep while this runs. Closing the lid still stops everything

if [ "https://$name" != "${TWICE_TOLD_LAPTOP:-}" ]; then
  echo "The page does not know this computer yet. Put this in site.env, then run deploy/page.sh:"
  echo "TWICE_TOLD_LAPTOP=https://$name"
fi
echo "Friends can search on this computer now. Ctrl+C cuts it off."
# Not through tunnel(): then $! would be a shell around it, and the real program would stay after Ctrl+C.
tailscale --socket "$folder/socket" funnel "$port" & started+=($!)  # the first time, this shows a link to allow it
# When one part stops, all stop, so that the page goes to the other server.
all_run() { local one; for one in "${started[@]}"; do kill -0 "$one" 2>/dev/null || return 1; done; }
# Qdrant may have been on already, and then it is not one of ours. Without it no search works.
missing=0
while all_run && [ $missing -lt 5 ]; do
  if answers http://127.0.0.1:6333/readyz; then missing=0; else missing=$((missing + 1)); fi
  sleep 1
done
echo "One part stopped by itself, or Qdrant is off. See $folder"
exit 1
