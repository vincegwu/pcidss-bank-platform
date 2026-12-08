#!/usr/bin/env bash
# Commits the working-tree changes as github-actions[bot] and pushes to the current
# branch, rebasing on concurrent pushes. The repository ruleset must allow the
# GitHub Actions app to push to main (only for gitops/apps/*/overlays/dev).
#   git-push.sh "<commit message>"
set -euo pipefail

MESSAGE="${1:?commit message}"

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

if git diff --quiet; then
  echo "nothing to commit"
  exit 0
fi

git add -A gitops/apps
git commit -m "$MESSAGE"

for attempt in 1 2 3 4 5; do
  if git push origin "HEAD:${GITHUB_REF_NAME}"; then
    exit 0
  fi
  echo "push rejected (attempt ${attempt}), rebasing"
  git pull --rebase origin "${GITHUB_REF_NAME}"
done

echo "could not push after 5 attempts" >&2
exit 1
