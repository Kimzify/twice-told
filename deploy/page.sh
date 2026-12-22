#!/bin/bash
# Put the current page on GitHub Pages: in the branch gh-pages of the repository that the address names. The server: deploy.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./cloud.env; . ./site.env; set +a
[ -n "${TWICE_TOLD_PAGE:-}" ] || { echo "TWICE_TOLD_PAGE in site.env is empty"; exit 1; }
name=$(basename "$TWICE_TOLD_PAGE")
number=$(gcloud projects describe "$GOOGLE_CLOUD_PROJECT" --format "value(projectNumber)")
server=https://twice-told-$number.europe-west4.run.app

# A copy of that branch only. It shares no history with the code in main, and is only ever sent to gh-pages.
if [ ! -d .page/.git ]; then
  git init --quiet --initial-branch gh-pages .page
  git -C .page remote add origin "https://github.com/Kimzify/$name.git"
fi
git -C .page pull --quiet --ff-only origin gh-pages 2>/dev/null || [ -z "$(git -C .page ls-remote origin gh-pages)" ]
# Your own computer first (laptop.sh), when it has an address. Without quotes, because it can be empty.
uv run python -m twice_told.pages .page ${TWICE_TOLD_LAPTOP:-} "$server"
if grep -rqF "$TWICE_TOLD_INVITE" .page --exclude-dir .git; then echo "The invite is in the page. Stopped."; exit 1; fi
git -C .page add --all
git -C .page diff --cached --quiet && { echo "Nothing changed."; exit 0; }
git -C .page -c user.name="$(git config user.name)" -c user.email="$(git config user.email)" commit --quiet -m "${1:-Update the page}"
git -C .page push --quiet origin HEAD:gh-pages
echo "Sent. GitHub needs about a minute: $TWICE_TOLD_PAGE"
