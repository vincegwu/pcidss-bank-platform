# Deployment Guide

This guide takes the Berry Bank Platform from an empty Google Cloud organisation to a
running, PCI DSS-oriented deployment in **dev**, **staging** and **prod**. It then covers
day-to-day releases, verification, rollback, troubleshooting and teardown.

> **Status of this repository:** the Terraform, manifests and pipelines are validated
> offline. See [§13 Validation status](#13-validation-status). They have not yet run
> against GCP, Terraform Cloud or GitHub Actions. Expect to fix environment-specific
> details on the first run, and do the first deployment in **dev** with someone who can
> read Terraform plans.

---

## Contents

1. [How deployment works](#1-how-deployment-works)
2. [Prerequisites](#2-prerequisites)
3. [Bootstrap order at a glance](#3-bootstrap-order-at-a-glance)
4. [Step-by-step bootstrap](#4-step-by-step-bootstrap)
5. [Configuration reference](#5-configuration-reference)
6. [Day-to-day delivery](#6-day-to-day-delivery)
7. [Infrastructure changes](#7-infrastructure-changes)
8. [Verifying a deployment](#8-verifying-a-deployment)
9. [Rollback and recovery](#9-rollback-and-recovery)
10. [Operating the platform](#10-operating-the-platform)
11. [Troubleshooting](#11-troubleshooting)
12. [Teardown](#12-teardown)
13. [Validation status](#13-validation-status)

---

## 1. How deployment works

```
                ┌──────────────────────────── GitHub ────────────────────────────┐
  developer ──> │ pull request ─> CI checks ─> review (CODEOWNERS) ─> merge main │
                └───────┬───────────────────────┬───────────────────────┬────────┘
                        │ apps/**               │ infra/**              │ promote (manual)
                        ▼                       ▼                       ▼
          build once, scan, push,      terraform plan/apply      PR copies the same
          SBOM+provenance, cosign      dev: automatic            image digest to
          sign (keyless)               staging/prod: approval    staging or prod overlay
                        │                       │                       │
                        ▼                       ▼                       ▼
          bot pins digest in           GCP: VPC, GKE, Cloud SQL,   reviewed merge
          gitops/apps/*/overlays/dev   Secret Manager, LB/WAF      = release
                        │                       │                       │
                        └───────────┬───────────┴───────────┬───────────┘
                                    ▼                       ▼
                 ┌─ Argo CD in each cluster pulls gitops/clusters/<env> ─┐
                 │  platform add-ons ─> security baseline ─> bank apps    │
                 │  Kyverno verifies image signatures at admission        │
                 └────────────────────────────────────────────────────────┘
```

**Principles**

* **Git is the only way to change a cluster.** Argo CD applies `gitops/` and reverts
  manual drift (`selfHeal`). CI touches a cluster only once, to install Argo CD.
* **Build once, promote by digest.** The image that passed dev is the exact image that
  runs in prod. Kyverno only admits images signed by this repository's `main` pipeline.
* **No long-lived credentials.**
  * GitHub authenticates to GCP with OIDC (Workload Identity Federation).
  * Pods use Workload Identity.
  * Secrets live in Secret Manager and reach the cluster through External Secrets.
* **One environment = one GCP project = one cluster = one Argo CD.** prod is the
  cardholder data environment (CDE) and shares nothing with the other environments.
* **Same code for every environment.** Terraform uses one root with per-environment
  variable files; Kubernetes uses one base with per-environment overlays.

---

## 2. Prerequisites

### Accounts and permissions

| What | Needed for |
|---|---|
| A GCP organisation, or at least billing, where you can create **4 projects** | `shared`, `dev`, `staging`, `prod` |
| **Owner** on those projects, for the bootstrap only | creating deployer identities, APIs, the KMS key |
| A **Terraform Cloud** organisation (the code uses `Berry-Excel`) | encrypted remote state |
| **Admin** on the GitHub repository (`vincegwu/pcidss-bank-platform` by default) | environments, rulesets, secrets, variables |
| A **Datadog** account (site `us5.datadoghq.com`) and an API key | metrics, logs |
| Control of the DNS zone for `berryexcel.online` | A records + certificate validation CNAMEs |
| *(staging/prod)* A GitHub OAuth app for Argo CD SSO | individual operator accounts (PCI DSS 8) |

### Workstation tools

| Tool | Version | Used for |
|---|---|---|
| `gcloud` | recent | bootstrap scripts, cluster access |
| `terraform` | ≥ 1.6 (CI uses 1.9.8) | shared root apply |
| `kubectl` | within ±1 minor version of GKE | operations |
| `helm` | 3.16 | optional, for manual Argo CD installs |
| `python3` + `pyyaml` | 3.10+ | `gitops/hack/*` |
| `docker` + Compose v2 | recent | local development |
| `openssl`, `git`, `bash` | | |

On Windows, run the scripts from Git Bash or WSL.

---

## 3. Bootstrap order at a glance

The order matters because of dependencies: the GitHub identity pool must exist before
an environment can trust it, and the environment deployers must exist before the shared
registry can grant them access.

| # | Step | Who / where | Produces |
|---|---|---|---|
| 1 | Create GCP projects | owner, console/gcloud | 4 project IDs |
| 2 | Terraform Cloud workspaces + token | owner, TFC UI | `TF_API_TOKEN` |
| 3 | Shared root (`bootstrap-shared.sh`) | owner, workstation | registry, WIF pool, CI image identity |
| 4 | Fill in placeholders (`scripts/configure.sh`) | owner, workstation → commit | project IDs in `gitops/` |
| 5 | Environment bootstrap ×3 (`bootstrap-env.sh`) | owner, workstation | deployer SA per env, KMS key |
| 6 | Re-apply shared with the deployers | owner, workstation | deployers may grant registry read |
| 7 | GitHub: environments, secrets, variables, ruleset | repo admin, GitHub UI | protected pipelines |
| 8 | First infrastructure apply (dev → staging → prod) | CI (`infra`) | clusters, DB, edge, Argo CD |
| 9 | Values only you have (Datadog key, SSO, repo key) | owner, gcloud | complete Secret Manager |
| 10 | DNS records | DNS admin | reachable hostnames + certificates |
| 11 | First images, then promotion | CI (`backend`, `frontend`, `promote`) | running application |
| 12 | First admin user + verification | release manager | ready for use |

Allow about half a day for dev, plus the time it takes for approvals and DNS
propagation.

---

## 4. Step-by-step bootstrap

### Step 1: GCP projects

Create four projects, for example `berry-bank-shared`, `berry-bank-dev`,
`berry-bank-staging` and `berry-bank-prod`, and link billing. Restrict IAM on the prod
project to the smallest possible group; it is the CDE.

```bash
for p in berry-bank-shared berry-bank-dev berry-bank-staging berry-bank-prod; do
  gcloud projects create "$p"            # or use existing projects
  gcloud billing projects link "$p" --billing-account <BILLING_ACCOUNT_ID>
done
```

### Step 2: Terraform Cloud

1. In organisation `Berry-Excel` (or change `organization` in
   `infra/terraform/{shared,environments}/main.tf`), create the workspaces:
   * `pcidss-bank-shared`
   * `pcidss-bank-dev`, `pcidss-bank-staging`, `pcidss-bank-prod`, each **tagged**
     `pcidss-bank-env`
2. On all four: **Settings → General → Execution Mode = Local**. Terraform Cloud then
   only stores the encrypted state; the runs happen in GitHub Actions with keyless GCP
   credentials.
3. Create a **team API token** with access to these workspaces. In GitHub, add it as the
   repository secret `TF_API_TOKEN`.
4. Locally: `terraform login`.

### Step 3: Shared root (registry + GitHub OIDC)

```bash
gcloud auth login
gcloud auth application-default login
infra/bootstrap/bootstrap-shared.sh berry-bank-shared
```

The script enables the APIs (Artifact Registry, Container Scanning, IAM, STS) and
applies `infra/terraform/shared`. It creates:

* the Artifact Registry repository `bank`: Docker images, immutable tags, cleanup
  policies, vulnerability scanning;
* the Workload Identity pool `github` and its provider, which only accepts tokens from
  this repository;
* the service account `ci-images`, which only workflow runs on `refs/heads/main` can
  impersonate, and which may push images.

Record the printed values. You need them in step 7:

| Output | GitHub repository variable |
|---|---|
| project id | `SHARED_PROJECT_ID` |
| `wif_provider` | `GCP_WIF_PROVIDER` |
| `ci_images_service_account` | `GCP_CI_IMAGES_SA` |
| `registry` | `REGISTRY` (e.g. `us-central1-docker.pkg.dev/berry-bank-shared/bank`) |
| `wif_pool_name` | used by step 5 |

> If your repository is not `vincegwu/pcidss-bank-platform`, set
> `github_repository` before applying, or run step 4 with `--repo` first.

### Step 4: Fill in the placeholders

`gitops/` contains placeholders for values that aren't secret but differ per
installation: `__SHARED_PROJECT_ID__`, `__DEV_PROJECT_ID__`, `__STAGING_PROJECT_ID__`,
`__PROD_PROJECT_ID__` and `__GITHUB_ORG__`.

```bash
scripts/configure.sh \
  --shared berry-bank-shared \
  --dev berry-bank-dev --staging berry-bank-staging --prod berry-bank-prod \
  --github-org <your-github-org>      # [--repo <owner>/<repo>]
scripts/configure.sh --check          # must print "no placeholders left"
git add -A && git commit -m "chore: configure GCP projects and GitHub org"
```

### Step 5: Each environment (dev, then staging, then prod)

```bash
infra/bootstrap/bootstrap-env.sh dev     berry-bank-dev     <wif_pool_name>
infra/bootstrap/bootstrap-env.sh staging berry-bank-staging <wif_pool_name>
infra/bootstrap/bootstrap-env.sh prod    berry-bank-prod    <wif_pool_name>
```

Per project, the script:

* enables the required APIs (Compute, GKE, Cloud SQL, Service Networking, Secret
  Manager, Cloud KMS, Certificate Manager, ...);
* creates `terraform-deployer@<project>` with the roles Terraform needs. Project IAM
  admin is **restricted by an IAM condition**, so it can only grant the GKE node role;
* lets **only GitHub jobs running in the GitHub environment of the same name**
  impersonate that account (`attribute.environment/<env>`);
* creates the Cloud KMS key ring `gke` and key `gke-secrets` (90-day rotation) for GKE
  Secrets encryption. KMS keys can never be deleted, so they live outside Terraform.

Each run prints the values for that environment's GitHub settings (step 7).

### Step 6: Let the environments read the registry

Create `infra/terraform/shared/terraform.auto.tfvars` (not secret, commit it):

```hcl
project_id = "berry-bank-shared"
env_deployer_service_accounts = {
  dev     = "terraform-deployer@berry-bank-dev.iam.gserviceaccount.com"
  staging = "terraform-deployer@berry-bank-staging.iam.gserviceaccount.com"
  prod    = "terraform-deployer@berry-bank-prod.iam.gserviceaccount.com"
}
```

```bash
cd infra/terraform/shared && terraform apply
```

This grants each deployer `artifactregistry.admin` on the `bank` repository **only**.
The deployers need it to give their own nodes and Kyverno read access.

### Step 7: GitHub configuration

**Repository → Settings → Secrets and variables → Actions**

| Type | Name | Value |
|---|---|---|
| secret | `TF_API_TOKEN` | Terraform Cloud team token (step 2) |
| variable | `SHARED_PROJECT_ID` | shared project ID |
| variable | `GCP_WIF_PROVIDER` | `projects/<num>/locations/global/workloadIdentityPools/github/providers/github-actions` |
| variable | `GCP_CI_IMAGES_SA` | `ci-images@<shared>.iam.gserviceaccount.com` |
| variable | `REGISTRY` | `us-central1-docker.pkg.dev/<shared>/bank` |
| variable *(optional)* | `MASTER_AUTHORIZED_NETWORKS` | admin IPs for the control-plane IP endpoint, HCL list, e.g. `[{cidr_block="203.0.113.10/32",display_name="vpn"}]` |
| variable *(optional)* | `PRIVATE_REPO` | `true` if the repository is private (step 9) |

**Settings → Environments.** Create `dev`, `staging` and `prod`:

| Setting | dev | staging | prod |
|---|---|---|---|
| secret `GCP_PROJECT_ID` | dev project | staging project | prod project |
| variable `GCP_DEPLOYER_SA` | `terraform-deployer@<dev>...` | `terraform-deployer@<staging>...` | `terraform-deployer@<prod>...` |
| variable `GKE_SECRETS_KMS_KEY` | `projects/<dev>/locations/us-central1/keyRings/gke/cryptoKeys/gke-secrets` | same pattern | same pattern |
| Required reviewers | none | ≥ 1 | **≥ 2**, and "prevent self-review" |
| Deployment branches | `main` | `main` | `main` |

**Settings → Rules → Rulesets.** Target `main`:

* require a pull request with **1+ approval** (2 for prod overlays via CODEOWNERS), and
  **Require review from Code Owners**;
* require status checks: `backend`, `frontend`, `gitops`, `infra`, `security` (use the
  job names GitHub shows after their first run);
* block force pushes and deletions; require a linear history;
* **allow the dev-overlay bot commit.** `backend.yml`/`frontend.yml` push the new dev
  digest straight to `main` with `GITHUB_TOKEN`. Add GitHub Actions to the ruleset's
  bypass list, or (stricter) change the `deploy-dev` jobs to open an auto-merged PR.
  Staging and prod are never changed this way.

Replace `@vincegwu` in `.github/CODEOWNERS` with your teams (platform, security,
release managers).

### Step 8: First infrastructure apply

Merge the configuration commit (or any change under `infra/`). The **infra** workflow:

1. `checks`: `terraform fmt`/`validate`, Trivy IaC scan, ShellCheck;
2. **dev**: plan → apply → install Argo CD + root app (no approval);
3. **staging**: waits for an environment approval → plan → apply → Argo CD;
4. **prod**: waits for approval → plan → apply → Argo CD.

The first apply per environment takes about 20–35 minutes (GKE + Cloud SQL). Per
environment it creates:

| Area | Resources |
|---|---|
| Network | VPC `bank-<env>-vpc`, private subnet with flow logs, Cloud Router + NAT (static egress IP), IAP-only SSH rule, control-plane→node webhook rule (9443) |
| GKE | `bank-<env>` (prod: regional), private nodes, Dataplane V2, Workload Identity, Shielded nodes, KMS Secrets encryption, Gateway API, security posture, DNS endpoint, authorized networks; node pool `general` with autoscaling |
| Data | Cloud SQL MySQL 8 `bank-<env>-mysql`: private IP only, TLS required, backups + point-in-time recovery, database `online_banking_system`, user `bankapp` |
| Secrets | Secret Manager: `bank-backend-db`, `bank-backend-jwt`, `datadog-cluster-agent-token` (generated); `datadog-api-key`, `argocd-dex-github`, `argocd-repo-ssh-key` (empty containers) |
| Identities | `gke-nodes-<env>`, `external-secrets-<env>`, `kyverno-<env>`, with per-secret / per-repository IAM |
| Edge | global IP `bank-<env>-ip`, Certificate Manager cert + map, SSL policy `bank-<env>-ssl` (RESTRICTED, TLS ≥ 1.2), Cloud Armor `bank-<env>-waf` |

The job summary shows the **DNS records** to create and the **NAT egress IP**.

To review a plan before approving staging or prod, run **infra** → *Run workflow* with
`env=<env>`, `plan_only=true`.

### Step 9: Values only you have

Run this right after each environment's first apply, which creates the empty secret
containers:

```bash
P=berry-bank-dev   # repeat for staging and prod

# required: Datadog API key
printf '%s' '<DATADOG_API_KEY>' | gcloud secrets versions add datadog-api-key --data-file=- --project "$P"

# staging/prod: Argo CD GitHub SSO (OAuth app callback: https://localhost:8080/api/dex/callback)
printf '{"clientID":"<id>","clientSecret":"<secret>"}' \
  | gcloud secrets versions add argocd-dex-github --data-file=- --project "$P"

# private repository only: a read-only deploy key (+ repository variable PRIVATE_REPO=true)
ssh-keygen -t ed25519 -N '' -f deploy_key && gcloud secrets versions add argocd-repo-ssh-key --data-file=deploy_key --project "$P"
#   add deploy_key.pub to GitHub -> Settings -> Deploy keys (read-only), then shred deploy_key*
#   and add "../../optional/argocd-repo" to gitops/platform/config/overlays/<env>/kustomization.yaml
```

External Secrets refreshes hourly. To pick up a value immediately:
`kubectl -n <ns> annotate externalsecret <name> force-sync=$(date +%s) --overwrite`.

### Step 10: DNS

For each environment, create at your DNS provider:

| Record | Name | Value |
|---|---|---|
| `A` | `dev.bank.berryexcel.online` / `staging.bank...` / `bank.berryexcel.online` | `ingress_ip` from the job summary |
| `CNAME` | `_acme-challenge.<hostname>` (exact name in `dns_records.certificate_validation`) | value from the same output |

Google issues the managed certificate within about 15–60 minutes of the CNAME
resolving. Check:
`gcloud certificate-manager certificates describe bank-<env>-cert --project <p>`, which
should show `ACTIVE`.

### Step 11: First images and promotion

Until CI publishes signed images, the bank apps show `not-built-yet` and stay
*Degraded*. This is expected: Kyverno rejects unsigned, undigested images.

1. Push any change under `apps/backend` and `apps/frontend` to `main`, or re-run the
   latest `backend`/`frontend` workflows.
2. Each pipeline pins `gitops/apps/<app>/overlays/dev` to the new digest, and Argo CD
   deploys dev.
3. Verify dev ([§8](#8-verifying-a-deployment)), then promote:
   **Actions → promote** (`from=dev`, `to=staging`, `app=both`) → review and merge the
   PR. Repeat with `staging → prod`.

### Step 12: First admin and acceptance

* **Create the first admin immediately** at `https://<hostname>/user/admin/register`.
  The backend accepts anonymous admin registration only while no admin exists.
* Run the checks in [§8](#8-verifying-a-deployment) for each environment.
* Record the deployment (digests, approvers, date) in your change management system.

---

## 5. Configuration reference

### Where configuration lives

| Concern | File(s) |
|---|---|
| Environment sizing, CIDRs, hostnames, DB tier, WAF mode | `infra/terraform/environments/envs/<env>.tfvars` |
| Registry / GitHub OIDC | `infra/terraform/shared/main.tf` (+ `terraform.auto.tfvars`) |
| App replicas, CORS origin, trace sampling, DB egress range | `gitops/apps/<app>/overlays/<env>/kustomization.yaml` |
| Defaults shared by all environments | `gitops/apps/<app>/base/` |
| Platform add-on settings | `gitops/platform/<addon>/values.yaml` + `values-<env>.yaml` |
| Argo CD | `gitops/argocd/values.yaml` + `values-<env>.yaml` |
| Which apps each cluster runs, chart versions, sync order | `gitops/hack/generate-cluster-apps.py` → **regenerate**, don't edit `gitops/clusters/` |
| Security baseline (namespaces, NetworkPolicies, Kyverno, secret store) | `gitops/platform/config/` |

### Environment matrix

| | dev | staging | prod |
|---|---|---|---|
| Cluster | `bank-dev`, zonal `us-central1-a` | `bank-staging`, zonal `us-central1-a` | `bank-prod`, **regional** `us-central1` |
| Nodes | e2-standard-2 **Spot** · 1–3 · 1 zone · 30 GB disk | e2-standard-4 · 1–3/zone · 2 zones · 50 GB disk | e2-standard-4 · 1–4/zone · 3 zones · 50 GB disk |
| VPC flow logs | 5-min aggregation · 10 % sampling | 5-s aggregation · 50 % sampling | 5-s aggregation · 100 % sampling |
| Cloud SQL | `db-custom-1-3840`, zonal, 7 backups | `db-custom-2-7680`, zonal, 14 backups | `db-custom-2-7680`, **regional HA**, 30 backups |
| App replicas | 1 | 2–4 (HPA) | 3–10 (HPA) |
| Zipkin storage | memory | Elasticsearch ×1 | Elasticsearch ×3 |
| Trace sampling | 100 % | 50 % | 10 % |
| Cloud Armor | preview (log only) | enforce | enforce |
| Deletion protection | off | on | on |
| Argo CD login | local admin + SSO | SSO only | SSO only (HA) |
| Hostname | dev.bank.berryexcel.online | staging.bank.berryexcel.online | bank.berryexcel.online |

| Network | nodes | pods | services | Cloud SQL range | control plane |
|---|---|---|---|---|---|
| dev | 10.10.0.0/20 | 10.16.0.0/14 | 10.20.0.0/20 | 10.12.0.0/20 | 172.16.0.0/28 |
| staging | 10.30.0.0/20 | 10.36.0.0/14 | 10.40.0.0/20 | 10.32.0.0/20 | 172.16.0.16/28 |
| prod | 10.50.0.0/20 | 10.56.0.0/14 | 10.60.0.0/20 | 10.52.0.0/20 | 172.16.0.32/28 |

> If you change a **Cloud SQL range** in `envs/<env>.tfvars`, change the matching
> `ipBlock` patch in `gitops/apps/bank-backend/overlays/<env>/kustomization.yaml` too.
> The NetworkPolicy allows port 3306 only to that range.

### Backend runtime configuration (environment variables)

| Variable | Source | Purpose |
|---|---|---|
| `SPRING_DATASOURCE_URL/USERNAME/PASSWORD` | ExternalSecret `bank-backend` (from `bank-backend-db`) | Cloud SQL over TLS (`sslMode=REQUIRED`) |
| `JWT_SECRET` | ExternalSecret (from `bank-backend-jwt`) | JWT signing key |
| `APP_CORS_ALLOWED_ORIGINS` | overlay ConfigMap | the environment's own origin |
| `ZIPKIN_ENDPOINT` | base ConfigMap | `http://zipkin.observability.svc.cluster.local:9411/api/v2/spans` |
| `TRACING_SAMPLING_PROBABILITY` | overlay ConfigMap | 1.0 / 0.5 / 0.1 |
| `LOGGING_STRUCTURED_FORMAT_CONSOLE` | base ConfigMap | `ecs` (JSON logs with trace IDs) |

Ports: **8080** API (routed by the Gateway), **8081** actuator (probes + Prometheus,
never routed, reachable only by health checks and the Datadog agent).

### Pinned versions

| Component | Version | Where to change |
|---|---|---|
| Argo CD chart / app | 10.18.3 / v3.6.2 | generator + `gitops/bootstrap/install-argocd.sh` |
| External Secrets | 2.15.0 | generator |
| Kyverno | chart 3.10.0 (Kyverno 1.20) | generator |
| ECK operator / Elasticsearch | 3.5.0 / 8.19.27 | generator / `observability/components/elasticsearch` |
| Datadog chart | 3.276.0 | generator |
| Zipkin | 3.6.1 | `observability/base/zipkin.yaml` |
| Terraform / google / random | 1.9.8 / 6.13.0 / 3.6.3 | workflows / `*.tf` (+ lock files) |
| Spring Boot / Java | 4.1.3 / 21 | `apps/backend/pom.xml`, `Dockerfile` |
| Node (build) / nginx (runtime) | 22 / nginx-unprivileged 1.27 | `apps/frontend/Dockerfile` |

After changing a chart version in `gitops/hack/generate-cluster-apps.py`, run
`python3 gitops/hack/generate-cluster-apps.py`. CI fails if `gitops/clusters/` is stale.

---

## 6. Day-to-day delivery

### Application change

1. Branch → change under `apps/` → PR. CI runs tests, lint, the image build, the Trivy
   scan and CodeQL.
2. Merge. The image is built once, pushed, attested (SBOM + provenance) and signed, and
   **dev** updates automatically (about 5 minutes).
3. Verify dev.
4. **promote** `dev → staging`. A PR is opened; once approved and merged, it deploys.
5. Verify staging.
6. **promote** `staging → prod`. The PR needs the release approvers; merging deploys.

### Platform change (add-on values, policies, network rules)

Edit under `gitops/` → PR. The **gitops** workflow:

* checks that the generated apps are current;
* builds every overlay;
* validates every object against strict schemas, including the CRDs of the pinned
  charts;
* renders the Helm values;
* runs the Kyverno policy tests (compliant workloads pass, violations are rejected).

After merge, every cluster's Argo CD applies the change. A change that must reach dev
first belongs in `overlays/dev` or `values-dev.yaml`, not in a base.

### Adding an environment-specific setting

Add it to the overlay or values file for that environment. Put a setting in the base
only when it must be identical everywhere.

---

## 7. Infrastructure changes

* **PRs** show the dev plan in the `infra` run.
* **After merge**: dev applies automatically; staging and prod each wait for an
  environment approval and show their plan before applying.
* **Plan only**: run **infra** with `plan_only=true`.
* **Destructive changes**: `deletion_protection` (cluster + database) stops anything that
  would replace them. Some changes force replacement, such as moving the control plane
  between zone and region, or changing the network or the Dataplane. Plan these as a
  migration: create the new resource, move workloads, then remove the old one.
* **Shared root**: changes under `infra/terraform/shared` are applied by an owner from a
  workstation (`terraform apply`). CI only validates them.

---

## 8. Verifying a deployment

```bash
# cluster access (IAM-authenticated DNS endpoint; needs container.clusters.connect)
gcloud container clusters get-credentials bank-<env> --location <zone|region> \
  --project <project> --dns-endpoint
```

| Check | Command / expected result |
|---|---|
| Argo CD apps healthy | `kubectl -n argocd get applications` → all `Synced` / `Healthy` |
| Pods | `kubectl -n bank get pods` → backend and frontend `Running`, ready |
| Secrets synced | `kubectl get externalsecrets -A` → `SecretSynced` |
| Gateway programmed | `kubectl -n bank get gateway bank` → `PROGRAMMED=True`, address = `ingress_ip` |
| Certificate | `gcloud certificate-manager certificates describe bank-<env>-cert` → `ACTIVE` |
| Frontend | `curl -sI https://<hostname>/` → `200`, `strict-transport-security`, `content-security-policy` |
| API reachable | `curl -s -o /dev/null -w '%{http_code}' https://<hostname>/api/bank/fetch/all` → `401` |
| Actuator not public | `kubectl -n bank get svc bank-backend -o jsonpath='{.spec.ports[*].port}'` → `8080` only (8081 is never exposed through the Service or Gateway) |
| HTTP redirect | `curl -sI http://<hostname>/` → `301` to https |
| Old TLS refused | `openssl s_client -connect <hostname>:443 -tls1_1 </dev/null` → handshake failure |
| Unsigned images blocked | `kubectl -n bank run probe --image=nginx` → denied (Kyverno / Pod Security) |
| Segmentation | `kubectl -n default run np --rm -it --image=busybox:1.36 --restart=Never -- wget -T3 -qO- http://<backend-pod-ip>:8080/` → times out |
| Traces | `kubectl -n observability port-forward svc/zipkin 9411`, then http://localhost:9411 → `bank-backend` spans |
| Metrics / logs | Datadog → cluster `bank-<env>`, metrics `bank.http_server_requests_seconds.*`, logs `service:bank-backend` |
| Argo CD UI | `kubectl -n argocd port-forward svc/argocd-server 8080:443`, then https://localhost:8080 (dev admin password: `kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' \| base64 -d`) |

---

## 9. Rollback and recovery

| Situation | Action |
|---|---|
| Bad release in staging/prod | **Revert the promotion PR.** Argo CD restores the previous digest in about 3 minutes, with a full audit trail. |
| Bad release in dev | Revert the bot's `deploy(dev): ...` commit, or promote nothing further. |
| Seconds matter | `argocd app rollback bank-backend <id>`, then **revert in git at once** (self-heal will otherwise re-apply the bad version) |
| Bad platform change | Revert the PR; Argo CD re-syncs. |
| Data corruption | Cloud SQL point-in-time recovery: `gcloud sql instances clone bank-<env>-mysql bank-<env>-mysql-pitr --point-in-time <RFC3339>`, then switch the `bank-backend-db` secret's `host` |
| Lost cluster | `terraform apply` recreates it, the CI job reinstalls Argo CD, and Argo CD restores every workload from git. Data is in Cloud SQL (outside the cluster); Zipkin traces in ES are not business-critical. |

Hibernate runs with `ddl-auto=update`, which only *adds* schema objects. A code rollback
is safe as long as new columns are nullable. Adopt Flyway before making destructive
schema changes.

---

## 10. Operating the platform

* **Secrets rotation**: [docs/runbooks/secrets-rotation.md](docs/runbooks/secrets-rotation.md)
* **Observability and monitors**: [docs/runbooks/observability.md](docs/runbooks/observability.md)
* **Incident response**: [docs/runbooks/incident-response.md](docs/runbooks/incident-response.md)
* **Release details**: [docs/runbooks/release-and-rollback.md](docs/runbooks/release-and-rollback.md)
* **Dependency updates**: Dependabot opens weekly PRs (actions, Maven, npm, Docker,
  Terraform). They go through the normal pipeline and promotion.
* **Kubernetes upgrades**: GKE `REGULAR` channel, maintenance window on weekends
  02:00–06:00 UTC, surge upgrades with nothing taken down first, and PodDisruptionBudgets
  on every app.

---

## 11. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `google-github-actions/auth` fails: *permission denied / unauthorized_client* | Job isn't in the matching GitHub environment, or the WIF binding is missing | Make sure the job runs in environment `<env>`; re-run `bootstrap-env.sh`; check `GCP_WIF_PROVIDER` and `GCP_DEPLOYER_SA` |
| Image push denied | Not on `main` (by design), or `GCP_CI_IMAGES_SA` is wrong | Push from `main`; check the shared outputs |
| Terraform: *workspace not found* / wrong state | `TF_WORKSPACE` / tag mismatch | Workspace names `pcidss-bank-<env>`, tag `pcidss-bank-env`, Local execution |
| Terraform: 403 granting `roles/container.defaultNodeServiceAccount` | Conditional IAM admin binding missing | Re-run `bootstrap-env.sh` |
| Terraform: 403 on Artifact Registry IAM | Step 6 not done | Add the deployer to `env_deployer_service_accounts`, apply shared |
| `kubectl`: connection refused / timeout | Using the IP endpoint from a non-allow-listed IP | Use `--dns-endpoint`, or add your IP to `MASTER_AUTHORIZED_NETWORKS` |
| `kubectl`: 403 on the DNS endpoint | Missing `container.clusters.connect` | Grant a GKE role that includes it (`roles/container.developer` or a custom role) |
| App `bank-backend` Degraded, `CreateContainerConfigError` | ExternalSecret not synced | `kubectl -n bank describe externalsecret bank-backend`; check the `external-secrets-<env>` IAM / Workload Identity |
| `datadog` Degraded | `datadog-api-key` has no version yet | Step 9 |
| Pods rejected: *image must be signed* / *pinned by digest* | Image not built by `main` CI, or overlay still `not-built-yet` | Run the app pipeline on `main`; never hand-edit digests to unsigned images |
| Pods rejected by Pod Security | Container needs root or privileges | Fix the image; the `bank` namespace enforces `restricted` |
| Webhook timeouts (*context deadline exceeded*) | Control plane can't reach the webhook port | The rule `bank-<env>-master-to-node-webhooks` must include the port (9443 for Kyverno/ECK) |
| Gateway not `PROGRAMMED` / 404 at the edge | Certificate map, IP name or SSL policy name mismatch | Names must be `bank-<env>-certmap/-ip/-ssl`; `kubectl -n bank describe gateway bank` |
| 502 from the load balancer | Health checks failing or blocked | `kubectl -n bank describe healthcheckpolicy`; NetworkPolicies must allow `130.211.0.0/22`, `35.191.0.0/16` on 8080/8081 |
| Certificate stuck `PROVISIONING` | Validation CNAME missing or wrong | Compare with `terraform output dns_records` |
| Backend can't reach the DB | Cloud SQL range ≠ NetworkPolicy `ipBlock`; TLS settings | Align the overlay patch with `private_services_cidr`; the JDBC URL must keep `sslMode=REQUIRED` |
| No traces in Zipkin | Sampling 0, wrong endpoint, or the NetworkPolicy | Check `TRACING_SAMPLING_PROBABILITY`, `ZIPKIN_ENDPOINT`; the `zipkin-ingress` policy allows only `app=bank-backend` from `bank` |
| Zipkin can't start (staging/prod) | Elasticsearch not ready | `kubectl -n observability get elasticsearch zipkin-es`; check PVC / quota |
| Cloud Armor blocks legitimate traffic | False positive in the OWASP rules | Find the rule ID in the LB logs (`enforcedSecurityPolicy`); tune sensitivity, or add a narrow exception in `modules/edge`; test with `waf_preview` in dev |
| Bot push to `main` rejected | Ruleset blocks GitHub Actions | Step 7 bypass, or switch `deploy-dev` to a PR |

---

## 12. Teardown

There's deliberately **no destroy workflow**: removing an environment is a reviewed,
manual procedure.

1. Scale traffic away and announce it. For prod, follow change management.
2. Remove the environment from `gitops/hack/generate-cluster-apps.py` `ENVS` (optional).
3. In `envs/<env>.tfvars` set `deletion_protection = false`, PR → merge → apply.
4. From a workstation, impersonating the deployer:
   ```bash
   cd infra/terraform/environments
   export TF_WORKSPACE=pcidss-bank-<env>
   cp envs/<env>.tfvars env.auto.tfvars
   printf 'project_id = "%s"\nregistry_project_id = "%s"\n' <env-project> <shared-project> > ci.auto.tfvars
   gcloud auth application-default login --impersonate-service-account terraform-deployer@<env-project>.iam.gserviceaccount.com
   terraform destroy
   rm -f env.auto.tfvars ci.auto.tfvars
   ```
5. What remains, by design:
   * the KMS key ring and key (can't be deleted; key versions can be destroyed);
   * Cloud SQL backups, according to retention;
   * deleted Cloud SQL instance names, which can't be reused for about a week;
   * logs in Cloud Logging and Datadog (retention policy).

---

## 13. Validation status

| Verified offline | Not yet verified |
|---|---|
| Backend: 22/22 integration tests on Spring Boot 4.1.3 / Java 21 | `terraform plan/apply` against GCP |
| Terraform: `fmt`, `validate`, all env variable files load, lock files | GitHub Actions runs (OIDC, registry push, signing) |
| All overlays build; every object passes strict schemas incl. the pinned charts' CRDs | Argo CD sync on a real cluster |
| Helm values render for every chart × env | GKE Gateway / `networking.gke.io` policies (no public CRD schemas) |
| Kyverno: compliant workloads pass; unpinned, token-mounting, foreign-registry workloads are rejected | NetworkPolicy behaviour at runtime |
| actionlint, ShellCheck, gitleaks, Trivy IaC (two reviewed false positives in `.trivyignore`) | Local compose stack end-to-end, frontend build on Node 22 |

Close the right-hand column in **dev** before relying on staging or prod.
