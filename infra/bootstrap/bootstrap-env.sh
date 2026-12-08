#!/usr/bin/env bash
# One-time bootstrap of an environment project (run by a project owner, not by CI).
#
#   ./bootstrap-env.sh <env> <env_project_id> <wif_pool_name>
#     env            dev | staging | prod
#     wif_pool_name  output "wif_pool_name" of infra/terraform/shared
#                    (projects/<number>/locations/global/workloadIdentityPools/github)
#
# Creates:
#   * required APIs
#   * service account terraform-deployer@<project> used by CI for this environment,
#     trusted ONLY by GitHub Actions jobs that run in the GitHub environment <env>
#     (staging/prod environments have required reviewers -> two-person rule)
#   * Cloud KMS key ring "gke" + key "gke-secrets" (90-day rotation) for GKE Secrets
#     encryption. KMS keys can never be deleted, so they live outside Terraform.
# Idempotent: safe to re-run.
set -euo pipefail

ENV="${1:?env (dev|staging|prod)}"
PROJECT="${2:?environment project id}"
POOL="${3:?workload identity pool name (terraform output wif_pool_name)}"
REGION="${REGION:-us-central1}"
SA_NAME="terraform-deployer"
SA="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"

case "$ENV" in dev|staging|prod) ;; *) echo "env must be dev, staging or prod" >&2; exit 1 ;; esac

echo ">> enabling APIs in ${PROJECT}"
gcloud services enable --project "$PROJECT" \
  compute.googleapis.com container.googleapis.com iam.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com \
  logging.googleapis.com monitoring.googleapis.com sqladmin.googleapis.com \
  servicenetworking.googleapis.com secretmanager.googleapis.com cloudkms.googleapis.com \
  certificatemanager.googleapis.com containersecurity.googleapis.com

echo ">> deployer service account ${SA}"
gcloud iam service-accounts describe "$SA" --project "$PROJECT" >/dev/null 2>&1 ||
  gcloud iam service-accounts create "$SA_NAME" --project "$PROJECT" \
    --display-name "Terraform + GitOps bootstrap (${ENV}) - GitHub Actions only"

for role in \
  roles/container.admin \
  roles/compute.networkAdmin \
  roles/compute.securityAdmin \
  roles/compute.loadBalancerAdmin \
  roles/certificatemanager.owner \
  roles/cloudsql.admin \
  roles/servicenetworking.networksAdmin \
  roles/secretmanager.admin \
  roles/iam.serviceAccountAdmin \
  roles/iam.serviceAccountUser \
  roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:${SA}" \
    --role "$role" --condition=None --quiet >/dev/null
done

# Project IAM admin, restricted to granting the GKE node role only
gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:${SA}" \
  --role roles/resourcemanager.projectIamAdmin --quiet >/dev/null \
  --condition='title=only-gke-node-role,expression=api.getAttribute("iam.googleapis.com/modifiedGrantsByRole", []).hasOnly(["roles/container.defaultNodeServiceAccount"])'

echo ">> trust GitHub environment '${ENV}' (and nothing else) to impersonate ${SA}"
gcloud iam service-accounts add-iam-policy-binding "$SA" --project "$PROJECT" \
  --role roles/iam.workloadIdentityUser --quiet >/dev/null \
  --member "principalSet://iam.googleapis.com/${POOL}/attribute.environment/${ENV}"

echo ">> KMS key for GKE application-layer Secrets encryption"
gcloud kms keyrings describe gke --location "$REGION" --project "$PROJECT" >/dev/null 2>&1 ||
  gcloud kms keyrings create gke --location "$REGION" --project "$PROJECT"
gcloud kms keys describe gke-secrets --keyring gke --location "$REGION" --project "$PROJECT" >/dev/null 2>&1 ||
  gcloud kms keys create gke-secrets --keyring gke --location "$REGION" --project "$PROJECT" \
    --purpose encryption --rotation-period 90d \
    --next-rotation-time "$(date -u -d '+90 days' +%Y-%m-%dT%H:%M:%SZ)"
gcloud kms keys add-iam-policy-binding gke-secrets --keyring gke --location "$REGION" \
  --project "$PROJECT" --member "serviceAccount:${SA}" --role roles/cloudkms.admin --quiet >/dev/null

cat <<EOF

Done. Set these in GitHub -> Settings -> Environments -> ${ENV}:
  secret   GCP_PROJECT_ID   = ${PROJECT}
  variable GCP_DEPLOYER_SA  = ${SA}
  variable GKE_SECRETS_KMS_KEY = projects/${PROJECT}/locations/${REGION}/keyRings/gke/cryptoKeys/gke-secrets
and add "${SA}" to env_deployer_service_accounts in infra/terraform/shared, then apply shared.
EOF
