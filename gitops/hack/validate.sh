#!/usr/bin/env bash
# Validates gitops/ the way Argo CD will see it. Used by .github/workflows/gitops.yml and
# runnable locally. Needs: python3 (+pyyaml), helm, kustomize, kubeconform, kyverno.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
schemas="$work/schemas"
fail=0

step() { printf '\n== %s\n' "$*"; }

step "generated cluster apps are up to date"
python3 gitops/hack/generate-cluster-apps.py --check

retry() { local n; for n in 1 2 3 4 5; do "$@" && return 0; sleep $((n * 3)); done; return 1; }

step "CRD schemas of the pinned charts"
retry helm repo add argo https://argoproj.github.io/argo-helm --force-update >/dev/null
retry helm repo add external-secrets https://charts.external-secrets.io --force-update >/dev/null
retry helm repo add kyverno https://kyverno.github.io/kyverno/ --force-update >/dev/null
retry helm repo add elastic https://helm.elastic.co --force-update >/dev/null
retry helm repo add datadog https://helm.datadoghq.com --force-update >/dev/null
retry helm repo update >/dev/null
{
  helm template x argo/argo-cd --version 10.18.3 --include-crds
  helm template x external-secrets/external-secrets --version 2.15.0 --include-crds
  helm template x kyverno/kyverno --version 3.10.0 --include-crds
  helm template x elastic/eck-operator --version 3.5.0 --include-crds
  curl -sSfL https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.2.1/standard-install.yaml
} | python3 gitops/hack/crd-to-jsonschema.py "$schemas"

# shellcheck disable=SC2054  # the comma-separated -skip value is one argument, not array syntax
kconf=(kubeconform -strict -summary -output text
  -schema-location default
  -schema-location "$schemas/{{ .Group }}/{{ .ResourceKind }}_{{ .ResourceAPIVersion }}.json"
  # GKE-specific CRDs (networking.gke.io) are not published; validated by GKE on apply
  -skip GCPBackendPolicy,HealthCheckPolicy,GCPGatewayPolicy)

step "kustomize build + schema validation of every overlay"
mkdir -p "$work/rendered"
while read -r dir; do
  out="$work/rendered/$(echo "$dir" | tr '/' '_').yaml"
  if ! kustomize build "$dir" > "$out"; then
    echo "BUILD FAILED: $dir"; fail=1; continue
  fi
  printf '%-55s ' "$dir"
  "${kconf[@]}" "$out" | tail -1 || fail=1
done < <(find gitops -path '*/overlays/*' -name kustomization.yaml -exec dirname {} \; | sort)

step "Argo CD applications and projects"
"${kconf[@]}" gitops/clusters || fail=1

step "Helm values render against the pinned charts"
for env in dev staging prod; do
  helm template argocd argo/argo-cd --version 10.18.3 -f gitops/argocd/values.yaml -f "gitops/argocd/values-$env.yaml" >/dev/null || fail=1
  helm template eso external-secrets/external-secrets --version 2.15.0 -f gitops/platform/external-secrets/values.yaml -f "gitops/platform/external-secrets/values-$env.yaml" >/dev/null || fail=1
  helm template kyverno kyverno/kyverno --version 3.10.0 -f gitops/platform/kyverno/values.yaml -f "gitops/platform/kyverno/values-$env.yaml" >/dev/null || fail=1
  helm template datadog datadog/datadog --version 3.276.0 -f gitops/platform/datadog/values.yaml -f "gitops/platform/datadog/values-$env.yaml" >/dev/null || fail=1
  echo "$env: rendered"
done
helm template eck elastic/eck-operator --version 3.5.0 -f gitops/platform/eck-operator/values.yaml >/dev/null || fail=1

step "Kyverno: bank workloads pass the CDE baseline policy"
policy=gitops/platform/config/base/policy-workload-baseline.yaml
registry_prefix="$(grep -o "startsWith('[^']*')" "$policy" | head -1 | sed "s/startsWith('//; s/')//")"
for env in dev staging prod; do
  for app in bank-backend bank-frontend; do
    # simulate a released image (digest-pinned, from the bank registry)
    kustomize build "gitops/apps/$app/overlays/$env" \
      | sed -E "s#image: .*/${app}:not-built-yet#image: ${registry_prefix}${app}@sha256:$(printf 'a%.0s' {1..64})#" \
      > "$work/$app-$env.yaml"
    printf '%-28s ' "$app/$env"
    kyverno apply "$policy" --values-file gitops/hack/kyverno-values.yaml --resource "$work/$app-$env.yaml" --remove-color 2>&1 | grep -E "^pass:" || fail=1
  done
done

step "Kyverno: violations are rejected (negative tests)"
kustomize build gitops/apps/bank-backend/overlays/dev > "$work/neg-tag.yaml"    # tag, not digest
sed 's/automountServiceAccountToken: false/automountServiceAccountToken: true/' "$work/bank-backend-dev.yaml" > "$work/neg-token.yaml"
sed -E 's#image: .*bank-backend@#image: docker.io/library/bank-backend@#' "$work/bank-backend-dev.yaml" > "$work/neg-registry.yaml"
for case in neg-tag neg-token neg-registry; do
  printf '%-28s ' "$case"
  if kyverno apply "$policy" --values-file gitops/hack/kyverno-values.yaml --resource "$work/$case.yaml" --remove-color 2>&1 | grep -qE "fail: [1-9]"; then
    echo "rejected (expected)"
  else
    echo "NOT REJECTED"; fail=1
  fi
done

if [[ "$fail" -ne 0 ]]; then
  echo; echo "gitops validation FAILED"; exit 1
fi
echo; echo "gitops validation passed"
