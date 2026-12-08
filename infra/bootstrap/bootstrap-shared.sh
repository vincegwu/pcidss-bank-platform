#!/usr/bin/env bash
# One-time bootstrap of the shared/ops project (run by a project owner from a workstation).
#
#   ./bootstrap-shared.sh <shared_project_id>
#
# Enables the APIs needed by infra/terraform/shared, then applies it with your own
# credentials (gcloud auth application-default login). After this, the shared root is
# managed by CI like everything else.
set -euo pipefail

PROJECT="${1:?shared project id}"

gcloud services enable --project "$PROJECT" \
  artifactregistry.googleapis.com containerscanning.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${here}/../terraform/shared"
terraform init -input=false
terraform apply -var "project_id=${PROJECT}"

cat <<EOF

Next:
  1. Repository variables (Settings -> Secrets and variables -> Actions -> Variables):
       SHARED_PROJECT_ID = ${PROJECT}
       GCP_WIF_PROVIDER  = $(terraform output -raw wif_provider)
       GCP_CI_IMAGES_SA  = $(terraform output -raw ci_images_service_account)
       REGISTRY          = $(terraform output -raw registry)
  2. For each environment:
       ../../bootstrap/bootstrap-env.sh <env> <env_project_id> $(terraform output -raw wif_pool_name)
EOF
