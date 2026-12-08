# Runbook: secret rotation

All runtime secrets live in GCP Secret Manager in each environment project. External
Secrets refreshes them hourly. Pods read secrets only at start, so restart the
deployment after a rotation.

| Secret | Owner | Rotate | How |
|---|---|---|---|
| `bank-backend-db` (DB password) | Terraform | 90 days or on suspicion | `terraform apply -replace='module.cloudsql.random_password.app'` (via the infra workflow), then `kubectl -n bank rollout restart deploy/bank-backend` |
| `bank-backend-jwt` | Terraform | 90 days or on suspicion (logs everyone out) | `-replace='module.platform_secrets.random_bytes.jwt'`, then restart the backend |
| `datadog-cluster-agent-token` | Terraform | yearly | `-replace='module.platform_secrets.random_password.dd_cluster_agent'`, then restart the Datadog agents |
| `datadog-api-key` | you | yearly / on leak | new key in Datadog → `gcloud secrets versions add datadog-api-key ...` → revoke the old key |
| `argocd-dex-github` | you | yearly | regenerate the OAuth app secret → add a new version |
| `argocd-repo-ssh-key` | you | yearly | new deploy key → add a version → remove the old key in GitHub |
| GKE Secrets KMS key | Cloud KMS | automatic every 90 days | nothing to do |

For the Terraform-owned secrets, run the `-replace` as a **workflow_dispatch** of `infra`
with a temporary code change, or locally with the deployer's permissions. Never paste
secret values into PRs, issues or chat.

## After a suspected leak

1. Rotate the secret (table above).
2. Check Cloud Audit Logs for `AccessSecretVersion` by unexpected principals.
3. Follow [incident-response.md](incident-response.md).
