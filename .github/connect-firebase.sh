#!/usr/bin/env bash
# One-time setup, run by the Firebase project's owner in Cloud Shell. Lets the
# "Publish to Firebase" workflow, on this repository's main branch only, publish
# the website. It can't touch accounts, quotes or database rules, and no key is made.
set -euo pipefail

project=quill-230f3
number=711102883084
repo_id=1341236900   # zacharyreid53-byte/quill-preview
account=github-hosting@$project.iam.gserviceaccount.com

gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com --project=$project

gcloud iam service-accounts create github-hosting --project=$project \
  --display-name="Publishes the website from GitHub"

gcloud iam workload-identity-pools create github --project=$project --location=global \
  --display-name="GitHub"

gcloud iam workload-identity-pools providers create-oidc quill-preview --project=$project \
  --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
  --attribute-condition="assertion.repository_id == '$repo_id' && assertion.ref == 'refs/heads/main'"

# A new service account can take a few seconds to be usable.
sleep 15

gcloud projects add-iam-policy-binding $project --condition=None --format=none \
  --member="serviceAccount:$account" --role=roles/firebasehosting.admin

gcloud iam service-accounts add-iam-policy-binding $account --project=$project --format=none \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/github/attribute.repository_id/$repo_id"

echo "Connected."
