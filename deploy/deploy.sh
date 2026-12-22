#!/bin/bash
# Put the current version of the server online (the page: page.sh). Qdrant must be running on this computer, because the library is packed first.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./cloud.env; . ./site.env; set +a
project=$GOOGLE_CLOUD_PROJECT
region=europe-west4
[ -n "$TWICE_TOLD_INVITE" ] || { echo "TWICE_TOLD_INVITE in site.env is empty"; exit 1; }
number=$(gcloud projects describe "$project" --format "value(projectNumber)")
host=twice-told-$number.$region.run.app

uv run python -m twice_told.pack
# One container at most, so the bill can't grow with a crowd. None when nobody visits.
gcloud --project "$project" --quiet run deploy twice-told --source .deploy --region "$region" \
  --service-account "twice-told-site@$project.iam.gserviceaccount.com" --allow-unauthenticated \
  --memory 2Gi --cpu 1 --cpu-boost --min-instances 0 --max-instances 1 --concurrency 20 --timeout 300 \
  --set-env-vars "^|^GOOGLE_GENAI_USE_ENTERPRISE=$GOOGLE_GENAI_USE_ENTERPRISE|GOOGLE_CLOUD_PROJECT=$project|GOOGLE_CLOUD_LOCATION=$GOOGLE_CLOUD_LOCATION|TWICE_TOLD_STORE=firestore|TWICE_TOLD_INVITE=$TWICE_TOLD_INVITE|TWICE_TOLD_HOSTS=$host|TWICE_TOLD_LIMIT=$TWICE_TOLD_LIMIT|TWICE_TOLD_OPEN=${TWICE_TOLD_OPEN:-}|TWICE_TOLD_CONTACT=${TWICE_TOLD_CONTACT:-}|TWICE_TOLD_PAGE=${TWICE_TOLD_PAGE:-}|UMAMI_WEBSITE_ID=$UMAMI_WEBSITE_ID"
if [ -n "${TWICE_TOLD_PAGE:-}" ]; then
  echo "Invite link: $TWICE_TOLD_PAGE#$TWICE_TOLD_INVITE"
else
  echo "Invite link: https://$host/join/$TWICE_TOLD_INVITE"
fi
