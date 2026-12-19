#!/bin/bash
# Prepare the Google Cloud project for the website. Needed once; running it again changes nothing.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./cloud.env; set +a
project=$GOOGLE_CLOUD_PROJECT
region=europe-west4
site=twice-told-site@$project.iam.gserviceaccount.com
g() { gcloud --project "$project" --quiet "$@"; }

echo "1. Turn on the services"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com aiplatform.googleapis.com

echo "2. An account for the website, which may only use Gemini and the database"
g iam service-accounts describe "$site" >/dev/null 2>&1 ||
  g iam service-accounts create twice-told-site --display-name "Twice Told website"
for role in aiplatform.user datastore.user; do
  g projects add-iam-policy-binding "$project" --member "serviceAccount:$site" \
    --role "roles/$role" --condition None >/dev/null
done

# Google builds the site with the project's standard account, which starts without any rights.
number=$(gcloud projects describe "$project" --format "value(projectNumber)")
g projects add-iam-policy-binding "$project" --member "serviceAccount:$number-compute@developer.gserviceaccount.com" \
  --role roles/run.builder --condition None >/dev/null

echo "3. The database for stories and results. It deletes each one by itself on its date"
g firestore databases describe --database "(default)" >/dev/null 2>&1 ||
  g firestore databases create --database "(default)" --location "$region" --type firestore-native
g firestore fields ttls update expires --collection-group searches --enable-ttl --async

echo "4. Don't keep the list of visits: it has the internet addresses of visitors, and the invite link"
g logging sinks describe _Default --format "value(exclusions.name)" | grep -q no-visits ||
  g logging sinks update _Default \
    --add-exclusion 'name=no-visits,filter=resource.type="cloud_run_revision" AND logName:"run.googleapis.com%2Frequests"'

if [ ! -f site.env ]; then
  echo "5. A new secret for the invite link, in site.env (not in git)"
  (umask 077; sed "s/^TWICE_TOLD_INVITE=.*/TWICE_TOLD_INVITE=$(openssl rand -hex 12)/" deploy/site.env.example >site.env)
fi
echo "Ready. Next: deploy/deploy.sh"
