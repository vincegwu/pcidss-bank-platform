#!/usr/bin/env bash
# Fills in the environment-specific placeholders in gitops/ (run once after bootstrap,
# then commit the result). Values are not secret: project IDs and the GitHub org.
#
#   scripts/configure.sh \
#     --shared  my-bank-shared \
#     --dev     my-bank-dev  --staging my-bank-staging  --prod my-bank-prod \
#     --github-org my-org \
#     [--repo my-org/pcidss-bank-platform]
#
# Re-running with the same values is a no-op. Use --check to list unfilled placeholders.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

declare -A VALUES=()
REPO=""
CHECK=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --shared) VALUES[__SHARED_PROJECT_ID__]="$2"; shift 2 ;;
    --dev) VALUES[__DEV_PROJECT_ID__]="$2"; shift 2 ;;
    --staging) VALUES[__STAGING_PROJECT_ID__]="$2"; shift 2 ;;
    --prod) VALUES[__PROD_PROJECT_ID__]="$2"; shift 2 ;;
    --github-org) VALUES[__GITHUB_ORG__]="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --check) CHECK=true; shift ;;
    *) echo "unknown argument: $1" >&2; exit 1 ;;
  esac
done

if $CHECK; then
  if grep -rnoE "__(SHARED|DEV|STAGING|PROD)_PROJECT_ID__|__GITHUB_ORG__" gitops; then
    echo "placeholders remain (see above)"; exit 1
  fi
  echo "no placeholders left"; exit 0
fi

for token in "${!VALUES[@]}"; do
  value="${VALUES[$token]}"
  [[ "$value" =~ ^[a-z0-9][a-zA-Z0-9-]{2,}$ ]] || { echo "suspicious value for $token: $value" >&2; exit 1; }
  grep -rlF "$token" gitops | while read -r file; do
    sed -i "s/${token}/${value}/g" "$file"
    echo "$file: $token -> $value"
  done
done

if [[ -n "$REPO" && "$REPO" != "vincegwu/pcidss-bank-platform" ]]; then
  [[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "invalid --repo $REPO" >&2; exit 1; }
  grep -rlF "vincegwu/pcidss-bank-platform" gitops infra .github | while read -r file; do
    sed -i "s#vincegwu/pcidss-bank-platform#${REPO}#g" "$file"
    echo "$file: repository -> $REPO"
  done
fi

python3 gitops/hack/generate-cluster-apps.py
echo "Done. Review with 'git diff' and commit."
