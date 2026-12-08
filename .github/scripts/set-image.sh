#!/usr/bin/env bash
# Pins an app's image in an environment overlay to an immutable digest.
#   set-image.sh <app> <env> <image-without-tag> <sha256:digest>
set -euo pipefail

APP="${1:?app (bank-backend|bank-frontend)}"
ENV="${2:?env (dev|staging|prod)}"
IMAGE="${3:?image name}"
DIGEST="${4:?digest}"

case "$APP" in bank-backend|bank-frontend) ;; *) echo "unknown app $APP" >&2; exit 1 ;; esac
case "$ENV" in dev|staging|prod) ;; *) echo "unknown env $ENV" >&2; exit 1 ;; esac
[[ "$DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "invalid digest: $DIGEST" >&2; exit 1; }

file="gitops/apps/${APP}/overlays/${ENV}/kustomization.yaml"
APP="$APP" IMAGE="$IMAGE" DIGEST="$DIGEST" yq -i '
  (.images[] | select(.name == strenv(APP))) |= (
    .newName = strenv(IMAGE) | .digest = strenv(DIGEST) | del(.newTag)
  )' "$file"

echo "$file -> ${IMAGE}@${DIGEST}"
