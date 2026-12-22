#!/bin/bash
# Put the current page on GitHub Pages. Everything in that repository is public. The server: deploy.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./cloud.env; . ./site.env; set +a
[ -n "${TWICE_TOLD_PAGE:-}" ] || { echo "TWICE_TOLD_PAGE in site.env is empty"; exit 1; }
name=$(basename "$TWICE_TOLD_PAGE")
number=$(gcloud projects describe "$GOOGLE_CLOUD_PROJECT" --format "value(projectNumber)")
server=https://twice-told-$number.europe-west4.run.app

[ -d .page/.git ] || git clone "https://github.com/Kimzify/$name.git" .page
git -C .page pull --quiet --ff-only origin main 2>/dev/null || [ -z "$(git -C .page ls-remote origin)" ]
# Your own computer first (laptop.sh), when it has an address. Without quotes, because it can be empty.
uv run python -m twice_told.pages .page ${TWICE_TOLD_LAPTOP:-} "$server"
if grep -rqF "$TWICE_TOLD_INVITE" .page --exclude-dir .git; then echo "The invite is in the page. Stopped."; exit 1; fi
git -C .page add --all
git -C .page diff --cached --quiet && { echo "Nothing changed."; exit 0; }
git -C .page -c user.name="$(git config user.name)" -c user.email="$(git config user.email)" commit --quiet -m "${1:-Update the page}"
git -C .page push --quiet origin HEAD:main
echo "Sent. GitHub needs about a minute: $TWICE_TOLD_PAGE"
