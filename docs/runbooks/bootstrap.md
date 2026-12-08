# Runbook: first-time bootstrap (checklist)

The full procedure, with explanations, commands and troubleshooting, is in
**[DEPLOYMENT.md](../../DEPLOYMENT.md#4-step-by-step-bootstrap)**. Use this checklist to
track progress.

- [ ] 1. Four GCP projects created, billing linked (`shared`, `dev`, `staging`, `prod`)
- [ ] 2. Terraform Cloud workspaces `pcidss-bank-{shared,dev,staging,prod}` (env ones tagged `pcidss-bank-env`), **Local** execution, `TF_API_TOKEN` in GitHub
- [ ] 3. `infra/bootstrap/bootstrap-shared.sh <shared>`; outputs recorded
- [ ] 4. `scripts/configure.sh ...` → `--check` clean → committed
- [ ] 5. `infra/bootstrap/bootstrap-env.sh <env> <project> <pool>` for dev, staging, prod
- [ ] 6. `infra/terraform/shared/terraform.auto.tfvars` with the deployers → `terraform apply`
- [ ] 7. GitHub: repository variables, environments (secrets, variables, reviewers), ruleset, CODEOWNERS teams
- [ ] 8. `infra` workflow applied dev → staging → prod (approvals given)
- [ ] 9. Secret Manager values: `datadog-api-key` (all), `argocd-dex-github` (staging/prod), `argocd-repo-ssh-key` (private repo)
- [ ] 10. DNS: `A` records + certificate validation `CNAME`s; certificates `ACTIVE`
- [ ] 11. First signed images built on `main`; dev healthy; promoted to staging, then prod
- [ ] 12. First admin created immediately in each environment; [verification checks](../../DEPLOYMENT.md#8-verifying-a-deployment) passed; change record filed
