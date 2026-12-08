# Runbook: release, promotion and rollback

## Release flow

1. **Merge to main** a change under `apps/backend` or `apps/frontend`.
   * CI tests, builds **one** image, scans it, pushes it with SBOM + provenance, and
     signs it with cosign (keyless).
   * The bot commits the new digest to `gitops/apps/<app>/overlays/dev`, and Argo CD
     deploys it to dev.
2. **Verify dev**: Argo CD healthy, Datadog monitors green, Zipkin latency normal.
3. **Promote to staging**: Actions → **promote** → `from=dev`, `to=staging`.
   * This opens a PR that copies the exact digest.
   * CODEOWNERS review it; merging deploys.
4. **Promote to prod**: the same, with `from=staging`, `to=prod`.
   * The prod PR needs approval from someone **other than its author** (separation of
     duties, PCI DSS 6.5).
   * Prefer a low-traffic window; Kyverno verifies the signature again at admission.

Nothing is rebuilt between environments. What runs in prod is byte-for-byte what was
tested in staging.

## Rollback

* **Preferred: revert the promotion PR** in GitHub. Argo CD rolls back within about 3
  minutes and the history stays auditable.
* **Emergency, minutes count:**
  ```bash
  argocd app rollback bank-backend <history-id>
  ```
  Argo CD's `selfHeal` re-applies git within minutes. **Revert in git immediately
  afterwards**, otherwise the bad version returns.
* **Database:** schema changes come from Hibernate `ddl-auto=update`, which only adds
  objects. A code rollback is safe as long as new columns are nullable. To restore data,
  use Cloud SQL point-in-time recovery (prod keeps 7 days of binary logs):
  `gcloud sql instances clone bank-prod-mysql bank-prod-mysql-pitr --point-in-time <RFC3339>`.

## Infrastructure changes

* PRs show the dev plan.
* After merge: dev applies automatically; staging and prod each need an environment
  approval, and their logs show the plan before the apply.
* For a plan-only run on staging/prod: **infra** → `workflow_dispatch`,
  `plan_only=true`.
* `deletion_protection` stops any change that would replace the cluster or the database.
  Such changes need a deliberate two-step change.
