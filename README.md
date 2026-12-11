# Berry Bank Platform

An online banking application designed as a PCI DSS cardholder data environment (CDE).
It runs on Google Kubernetes Engine in three environments (**dev**, **staging**,
**prod**) and is delivered with **GitOps (Argo CD)**. **Datadog** provides metrics, logs
and monitors; **Zipkin** provides distributed tracing.

> **New here?** Read this file. To deploy, read **[DEPLOYMENT.md](DEPLOYMENT.md)**. For
> the compliance view, see **[docs/pci-dss-controls.md](docs/pci-dss-controls.md)**.

---

## Contents

* [What it is](#what-it-is)
* [Architecture](#architecture)
* [Repository layout](#repository-layout)
* [Technology stack](#technology-stack)
* [Run it locally](#run-it-locally)
* [How changes are delivered](#how-changes-are-delivered)
* [Environments](#environments)
* [Security and compliance](#security-and-compliance)
* [Observability](#observability)
* [CI/CD workflows](#cicd-workflows)
* [Working in this repository](#working-in-this-repository)
* [Documentation index](#documentation-index)
* [Project status and known limitations](#project-status-and-known-limitations)
* [History](#history)

---

## What it is

| Part | Description |
|---|---|
| **Backend** (`apps/backend`) | Spring Boot 4.1 REST API on Java 21 |
| **Frontend** (`apps/frontend`) | React single-page app served by unprivileged nginx with a strict Content-Security-Policy |
| **Infrastructure** (`infra/`) | Terraform for GCP: private GKE, Cloud SQL, Secret Manager, the global load balancer with Cloud Armor, and keyless GitHub authentication |
| **Delivery** (`gitops/`, `.github/`) | Argo CD in each cluster syncs this repository. Images are built once, signed, and promoted by digest through reviewed pull requests. |

**Backend features.** Customers, bank staff and admins; accounts; deposits, withdrawals
and transfers (row-locked and transactional); PDF statements.

**Security in the app.** JWT auth (30-minute tokens, BCrypt passwords), and object-level
authorization on every endpoint (admin → all, bank staff → own bank, customer → self).

---

## Architecture

```
                         Internet
                            │  TLS 1.2+ (Google-managed certificate)
                            ▼
        ┌──────────────── Cloud Armor WAF ─────────────────┐
        │ OWASP CRS · rate limiting · adaptive L7 DDoS     │
        └────────────────────────┬─────────────────────────┘
                                 ▼
              Global external Application Load Balancer
                 (GKE Gateway "bank", static IP)
                    /api/*  │           │  /*
   ┌─────────────── GKE private cluster (one per environment) ───────────────┐
   │ namespace bank  (Pod Security "restricted", deny-by-default network)    │
   │   ┌──────────────────┐   ┌─────────────────┐                            │
   │   │ bank-backend     │   │ bank-frontend   │                            │
   │   │ :8080 API        │   │ :8080 nginx     │                            │
   │   │ :8081 actuator ◄─┼───┼─ Datadog agent (metrics, logs)                │
   │   └──────┬────┬──────┘   └─────────────────┘                            │
   │          │    └──── spans ────► namespace observability: Zipkin (+ ES)  │
   │          │                                                              │
   │ platform: Argo CD · External Secrets · Kyverno · ECK · Datadog          │
   └──────────┼──────────────────────────────────────────────────────────────┘
              │ TLS, private IP only
              ▼
     Cloud SQL for MySQL 8 (private services range, backups + PITR)

   Secret Manager ──(Workload Identity)──► External Secrets ──► Kubernetes Secrets
   Artifact Registry (signed images) ──► Kyverno verifies cosign signatures at admission
```

More detail, including identities, sync order and network ranges:
[docs/architecture.md](docs/architecture.md).

---

## Repository layout

```
.
├── apps/
│   ├── backend/            Spring Boot API (pom.xml, src/, Dockerfile: layered, non-root)
│   └── frontend/           React app (package.json, src/, nginx.conf, Dockerfile)
├── infra/
│   ├── bootstrap/          one-time owner scripts: shared project, per-environment deployer + KMS
│   └── terraform/
│       ├── modules/        network · gke · cloudsql · platform-secrets · edge
│       ├── shared/         Artifact Registry + GitHub OIDC (Workload Identity Federation)
│       └── environments/   ONE root for all envs; envs/{dev,staging,prod}.tfvars
├── gitops/                 everything Argo CD applies
│   ├── argocd/             Argo CD Helm values (self-managed after bootstrap)
│   ├── platform/           add-on values + config/ (security baseline) + observability/ (Zipkin, ES)
│   ├── apps/               bank-backend · bank-frontend · bank-edge: base/ + overlays/<env>/
│   ├── clusters/<env>/     root app + Applications (GENERATED -- see gitops/hack)
│   ├── bootstrap/          install-argocd.sh (used once per cluster by CI)
│   └── hack/               generate-cluster-apps.py · validate.sh · CRD schema tool
├── .github/
│   ├── workflows/          backend · frontend · promote · infra (+terraform-env) · gitops · security
│   ├── scripts/            image pinning + bot commit helpers
│   ├── CODEOWNERS          review requirements (prod overlays, infra, platform)
│   └── dependabot.yml      weekly dependency updates
├── docs/                   architecture · PCI DSS mapping · runbooks
├── local/ + docker-compose.yml   local development stack
├── scripts/configure.sh    fills project IDs / GitHub org into gitops/
├── DEPLOYMENT.md           full deployment guide
├── .gitleaks.toml · .trivyignore   scanner configuration (reviewed exceptions only)
└── README.md
```

---

## Technology stack

| Layer | Technology | Version |
|---|---|---|
| API | Spring Boot · Spring Security · Hibernate | 4.1.3 · 7.1.3 · 7.4 |
| Runtime | Eclipse Temurin JRE | 21 |
| Auth | jjwt (HS256) · BCrypt | 0.13.0 |
| Tracing | Micrometer Tracing + Brave → Zipkin (W3C + B3 propagation) | Brave 6.3 · reporter 3.5 |
| Metrics | Micrometer Prometheus registry (scraped by Datadog) | 1.17 |
| Frontend | React 18 (create-react-app 5) · nginx-unprivileged | Node 22 build · nginx 1.27 |
| Database | Cloud SQL for MySQL | 8.0 |
| Kubernetes | GKE Standard, Dataplane V2, Gateway API | REGULAR channel |
| GitOps | Argo CD | v3.6.2 (chart 10.18.3) |
| Secrets | External Secrets Operator → GCP Secret Manager | 2.15.0 |
| Policy | Kyverno (ValidatingPolicy, ImageValidatingPolicy) | 1.20 (chart 3.10.0) |
| Observability | Datadog agent + cluster agent · Zipkin · Elasticsearch (ECK) | chart 3.276.0 · 3.6.1 · 8.19.27 (ECK 3.5.0) |
| IaC | Terraform · google provider · Terraform Cloud (state) | 1.9.8 · 6.13.0 |
| Supply chain | Docker Buildx (SBOM, provenance) · cosign keyless · Trivy · CodeQL · gitleaks | cosign 2.4 · Trivy 0.57 |

---

## Run it locally

Requirements: Docker with Compose v2, about 4 GB of free RAM.

```bash
export JWT_SECRET="$(openssl rand -base64 64 | tr -d '\r\n')"
docker compose up --build
```

| URL | What |
|---|---|
| http://localhost:8080 | the app (an nginx edge routes `/api` → backend, `/` → frontend, like the Gateway) |
| http://localhost:9411 | Zipkin (every request is traced locally) |
| http://localhost:8081/actuator/health · `/actuator/prometheus` | backend health and metrics |

Create the first admin at http://localhost:8080/user/admin/register.

### Running the checks

```bash
# backend: unit + integration tests (H2 in MySQL mode)
cd apps/backend && ./mvnw verify

# frontend: lint (0 warnings), tests, production build
cd apps/frontend && npm ci && npx eslint --ext .js,.jsx --max-warnings 0 src && npm test -- --watchAll=false && npm run build

# gitops: generated apps, overlays, schemas, Helm values, Kyverno policy tests
#   needs python3+pyyaml, helm, kustomize, kubeconform, kyverno
bash gitops/hack/validate.sh

# terraform
terraform fmt -check -recursive infra/terraform
(cd infra/terraform/environments && terraform init -backend=false && terraform validate)
```

---

## How changes are delivered

```
feature branch ─► PR ─► CI (tests, scans, validation) ─► review ─► merge to main
                                                                     │
   apps/**  ─► build ONCE ─► scan ─► push + SBOM/provenance ─► cosign sign
                └─► bot pins the new digest in gitops/apps/<app>/overlays/dev ─► Argo CD deploys dev
   promote  ─► PR copying the SAME digest to staging (then prod) ─► approval ─► Argo CD deploys
   infra/** ─► terraform: dev automatic · staging/prod after environment approval
```

* **Git is the only path to production.** Argo CD reverts manual drift; there is no
  `kubectl apply` from laptops or CI.
* **Rollback = revert the promotion PR.** Argo CD restores the previous digest within
  minutes.
* Details: [docs/runbooks/release-and-rollback.md](docs/runbooks/release-and-rollback.md).

---

## Environments

| | dev | staging | prod (CDE) |
|---|---|---|---|
| URL | https://dev.bank.berryexcel.online | https://staging.bank.berryexcel.online | https://bank.berryexcel.online |
| Purpose | integration, fast feedback | production-like verification | live customers |
| GCP project / cluster | own / `bank-dev` (zonal, Spot nodes) | own / `bank-staging` (zonal) | own / `bank-prod` (**regional**) |
| Database | zonal | zonal | **regional HA**, 30 backups |
| Replicas | 1 | 2–4 | 3–10 |
| Trace sampling | 100 % | 50 % | 10 % |
| WAF | log only | enforce | enforce |
| Deploys | automatically from `main` | promotion PR | promotion PR + release approvers |

**Never put real cardholder data in dev or staging.**

---

## Security and compliance

| PCI DSS area | How it's addressed here |
|---|---|
| Network segmentation (1) | Private nodes; control plane reachable only from an allow-list or the IAM-authenticated DNS endpoint; deny-by-default NetworkPolicies; database on a private IP |
| Secure configuration (2) | Pod Security "restricted", read-only filesystems, non-root, dropped capabilities, Shielded nodes |
| Protecting data (3, 4) | Cloud SQL encryption at rest, KMS-encrypted Kubernetes Secrets, TLS 1.2+ at the edge (RESTRICTED policy), TLS to the database |
| Secure software (6) | CodeQL, Trivy gates, SBOMs, Dependabot, supported runtimes, Cloud Armor WAF, reviewed changes, drift reversion |
| Least privilege (7) | Per-environment deployers trusted only by their GitHub environment; per-secret IAM; the Argo CD `bank` project is confined to its namespace |
| Identity (8) | No service-account keys (Workload Identity Federation / Workload Identity); Argo CD SSO; no shared admin in staging/prod |
| Logging (10) | GKE system + workload logs, VPC flow logs, load balancer + WAF logs, structured app logs with trace IDs |
| Integrity (11.5) | Kyverno admits only images signed by this repository's `main` pipeline, pinned by digest |

The full requirement-by-requirement mapping is in
**[docs/pci-dss-controls.md](docs/pci-dss-controls.md)**. It also lists what the
organisation must own: log retention, ASV scans, penetration tests, policies, access
reviews and MFA.

> The application currently stores **no payment card numbers**. If it ever does, add
> tokenization or field-level encryption and revisit the scope first.

---

## Observability

| Signal | Where | Notes |
|---|---|---|
| Metrics | Datadog (`us5`) | Nodes, Kubernetes state, orchestrator explorer, backend `bank.http_server_requests_seconds.*`, `bank.jvm_*`, `bank.hikaricp_*` from the internal Prometheus endpoint |
| Logs | Datadog + Cloud Logging | ECS JSON with `trace.id`; only opted-in containers are shipped to Datadog |
| Traces | Zipkin (`kubectl -n observability port-forward svc/zipkin 9411`) | Micrometer Tracing/Brave; in memory in dev, Elasticsearch in staging/prod |
| Edge | Cloud Logging (load balancer + Cloud Armor) | 100 % request logging, WAF decisions |

Recommended monitors and queries: [docs/runbooks/observability.md](docs/runbooks/observability.md).

---

## CI/CD workflows

| Workflow | Trigger | What it does |
|---|---|---|
| `backend` / `frontend` | PR, push to `main` (path-filtered) | Tests/lint → image build → Trivy gate; on `main`: push with SBOM + provenance, cosign sign, pin the dev overlay |
| `promote` | manual | Opens a PR copying the image digest dev → staging or staging → prod |
| `infra` (+ `terraform-env`) | PR, push to `main` on `infra/**`, manual | fmt/validate/Trivy/ShellCheck; dev plan on PRs; apply dev → staging → prod with environment approvals; Argo CD bootstrap |
| `gitops` | PR, push on `gitops/**` | Generator check, kustomize builds, strict schema validation, Helm renders, Kyverno policy tests |
| `security` | PR, push, weekly | CodeQL (Java, JS), gitleaks (full history), Trivy filesystem (dependencies + IaC) |

---

## Working in this repository

* **Branching**: short-lived branches → PR → `main`. `main` is protected (reviews,
  CODEOWNERS, required checks).
* **Generated files**: `gitops/clusters/**` comes from `gitops/hack/generate-cluster-apps.py`.
  Edit the generator and re-run it; CI rejects hand edits.
* **Environment differences** belong in `overlays/<env>` or `values-<env>.yaml`; bases
  stay identical across environments.
* **Secrets never go in git.** Add them to Secret Manager and reference them through an
  `ExternalSecret`. gitleaks runs on every PR.
* **Placeholders** (`__*_PROJECT_ID__`, `__GITHUB_ORG__`) are filled once by
  `scripts/configure.sh`.
* **Scanner exceptions** (`.trivyignore`, `.gitleaks.toml`) need a written justification
  and a security review.
* **Commit messages**: imperative, scoped (e.g. `backend: validate transfer amount`).
  The bot uses `deploy(dev): ...`, and promotions use `promote(<env>): ...`.

---

## Documentation index

| Document | Contents |
|---|---|
| [DEPLOYMENT.md](DEPLOYMENT.md) | End-to-end deployment: prerequisites, bootstrap, configuration, delivery, verification, rollback, troubleshooting, teardown |
| [docs/architecture.md](docs/architecture.md) | Environments, request path, sync order, identities, network ranges |
| [docs/pci-dss-controls.md](docs/pci-dss-controls.md) | PCI DSS v4.0.1 control mapping and organisational responsibilities |
| [docs/runbooks/bootstrap.md](docs/runbooks/bootstrap.md) | Bootstrap checklist |
| [docs/runbooks/release-and-rollback.md](docs/runbooks/release-and-rollback.md) | Releasing, promoting, rolling back |
| [docs/runbooks/observability.md](docs/runbooks/observability.md) | Datadog, Zipkin, monitors |
| [docs/runbooks/secrets-rotation.md](docs/runbooks/secrets-rotation.md) | Rotating every secret |
| [docs/runbooks/incident-response.md](docs/runbooks/incident-response.md) | Technical incident steps |

---

## Project status and known limitations

* **Validated offline:**
  * backend tests (22/22);
  * Terraform validate;
  * all manifests against strict schemas;
  * Helm renders;
  * Kyverno policy tests;
  * workflow/script linting and secret scanning.
* **Not yet exercised against GCP / GitHub Actions / a live cluster.** The first dev
  deployment is the integration test. See [DEPLOYMENT.md §13](DEPLOYMENT.md#13-validation-status).
* **Known gaps / next steps:**
  * Flyway instead of Hibernate `ddl-auto=update`;
  * store `transaction_time` as a numeric/timestamp type;
  * ≥ 12-month log retention bucket or Datadog archive;
  * Datadog monitors as code;
  * migrate the frontend from create-react-app to Vite;
  * pin GitHub Actions by commit SHA;
  * Elasticsearch index lifecycle for Zipkin.

---

## History

This repository consolidates and supersedes:

| Former repository | Now |
|---|---|
| `berry-bankapp-backend-deployment` | `apps/backend` (+ `gitops/apps/bank-backend`) |
| `berry-bankapp-frontend-deployment` | `apps/frontend` (+ `gitops/apps/bank-frontend`, `bank-edge`) |
| `berry1-gcp-k8s` | `infra/` (+ `gitops/platform`) |

It starts from a **fresh git history** on purpose: the former histories contain
credentials that were committed and have since been rotated. Archive the old
repositories read-only, and restrict access to them.
