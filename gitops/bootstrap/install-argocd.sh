#!/usr/bin/env bash
# Installs Argo CD into a freshly created cluster and hands control to GitOps.
# Runs from .github/workflows/infra.yml after the environment's terraform apply, or by
# hand with kubectl pointed at the cluster (DNS endpoint). Idempotent.
#
#   ENV=dev ./gitops/bootstrap/install-argocd.sh
#
# After this, Argo CD manages everything -- including its own upgrades -- from git:
#   gitops/clusters/$ENV/root.yaml -> gitops/clusters/$ENV/apps/*
set -euo pipefail

ENV="${ENV:?ENV (dev|staging|prod) is required}"
ARGOCD_CHART_VERSION="10.18.3"   # keep in sync with gitops/hack/generate-cluster-apps.py

case "$ENV" in dev|staging|prod) ;; *) echo "ENV must be dev, staging or prod" >&2; exit 1 ;; esac

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

helm repo add argo https://argoproj.github.io/argo-helm --force-update >/dev/null
helm repo update argo >/dev/null

if kubectl -n argocd get deployment argocd-server >/dev/null 2>&1 && [[ "${FORCE_ARGOCD_INSTALL:-false}" != "true" ]]; then
  echo "Argo CD already installed and self-managed -- skipping Helm (FORCE_ARGOCD_INSTALL=true to override)"
else
echo "::group::Argo CD ${ARGOCD_CHART_VERSION} (${ENV})"
helm upgrade --install argocd argo/argo-cd \
  --version "${ARGOCD_CHART_VERSION}" \
  --namespace argocd --create-namespace \
  -f "${repo_root}/gitops/argocd/values.yaml" \
  -f "${repo_root}/gitops/argocd/values-${ENV}.yaml" \
  --wait --timeout 10m
kubectl label namespace argocd --overwrite \
  pod-security.kubernetes.io/enforce=baseline pod-security.kubernetes.io/warn=restricted >/dev/null
echo "::endgroup::"
fi

# Private repository: seed read-only repo credentials once from Secret Manager. Later
# the ExternalSecret in gitops/platform/config/optional/argocd-repo keeps them updated.
if [[ "${PRIVATE_REPO:-false}" == "true" ]]; then
  : "${GCP_PROJECT_ID:?GCP_PROJECT_ID is required for PRIVATE_REPO=true}"
  key="$(gcloud secrets versions access latest --secret argocd-repo-ssh-key --project "$GCP_PROJECT_ID")"
  kubectl -n argocd create secret generic repo-bootstrap \
    --from-literal=type=git \
    --from-literal=url="git@github.com:vincegwu/pcidss-bank-platform.git" \
    --from-literal=sshPrivateKey="$key" \
    --dry-run=client -o yaml | kubectl apply -f -
  kubectl -n argocd label secret repo-bootstrap argocd.argoproj.io/secret-type=repository --overwrite >/dev/null
  unset key
fi

echo "::group::root application"
kubectl apply -f "${repo_root}/gitops/clusters/${ENV}/root.yaml"
echo "::endgroup::"

echo "Argo CD is syncing gitops/clusters/${ENV}. Watch: kubectl -n argocd get applications -w"
