# Architecture

## Environments

| | dev | staging | prod |
|---|---|---|---|
| GCP project | own project | own project | own project (the CDE) |
| GKE control plane | zonal | zonal | **regional** (3 zones) |
| Nodes | e2-standard-2 **Spot**, 1–3, 1 zone | e2-standard-4, 1–3 per zone, 2 zones | e2-standard-4, 1–4 per zone, 3 zones |
| VPC flow logs | 5-min aggregation, 10 % sampling | 5-s aggregation, 50 % sampling | 5-s aggregation, 100 % sampling |
| Cloud SQL (MySQL 8) | zonal, 7 backups | zonal, 14 backups | **regional HA**, 30 backups, PITR |
| Replicas (backend / frontend) | 1 / 1 | 2–4 (HPA) | 3–10 (HPA) |
| Trace storage | in memory | Elasticsearch, 1 node | Elasticsearch, 3 nodes |
| Trace sampling | 100 % | 50 % | 10 % |
| WAF | preview (log only) | enforcing | enforcing |
| Deletion protection | off | on | on |
| Argo CD | local admin allowed | GitHub SSO only | GitHub SSO only, HA (redis-ha) |
| Hostname | dev.bank.berryexcel.online | staging.bank.berryexcel.online | bank.berryexcel.online |

All three environments come from the same Terraform root and the same Kustomize bases.
Only `envs/<env>.tfvars` and `overlays/<env>` differ, so staging is a faithful rehearsal
of prod.

Dev is tuned for cost: one zone, Spot VMs (Google may preempt a node at any time, so dev
can be briefly unavailable), 30 GB node disks and coarser VPC flow logs. Dev is outside
the cardholder data environment; Spot VMs are never used in prod. The Terraform inputs
are `node_spot`, `node_disk_size_gb` and `flow_log_aggregation_interval`, all defaulting
to the staging/prod values.

Network ranges don't overlap, so the environments can be peered later:

| | nodes | pods | services | Cloud SQL | control plane |
|---|---|---|---|---|---|
| dev | 10.10.0.0/20 | 10.16.0.0/14 | 10.20.0.0/20 | 10.12.0.0/20 | 172.16.0.0/28 |
| staging | 10.30.0.0/20 | 10.36.0.0/14 | 10.40.0.0/20 | 10.32.0.0/20 | 172.16.0.16/28 |
| prod | 10.50.0.0/20 | 10.56.0.0/14 | 10.60.0.0/20 | 10.52.0.0/20 | 172.16.0.32/28 |

## Request path

```
client ──TLS1.2+──> Global external ALB (static IP, Google-managed cert, SSL policy RESTRICTED)
                     │  Cloud Armor: OWASP CRS, rate limit 600/min/IP, adaptive L7 DDoS
                     ▼
              GKE Gateway "bank" (namespace bank)
        /api/* ──> Service bank-backend:8080 ──> pods (NEG, container-native LB)
        /*     ──> Service bank-frontend:8080 ──> pods
                                 │
     bank-backend ──TLS──> Cloud SQL private IP:3306      (NetworkPolicy: only this range)
     bank-backend ──────> zipkin.observability:9411       (spans)
     datadog agent ─────> bank-backend:8081/actuator/prometheus  (metrics, internal port)
```

The load balancer talks to pod IPs directly. The NetworkPolicies therefore allow only
Google's front-end and health-check ranges (`130.211.0.0/22`, `35.191.0.0/16`) on 8080
and 8081. All other ingress to the bank namespace is denied.

## Argo CD sync order (per cluster)

| Wave | Applications |
|---|---|
| -10 | AppProjects `platform`, `bank` |
| -5 | `argocd` (self-managed) |
| -4 | `external-secrets`, `kyverno`, `eck-operator` (staging/prod) |
| -3 | `platform-config`: namespaces + Pod Security, deny-by-default NetworkPolicies, ClusterSecretStore, Kyverno policies, Datadog/Argo CD ExternalSecrets |
| -2 | `datadog`, `observability` (Zipkin, Elasticsearch) |
| 0 | `bank-edge` (Gateway, routes, TLS/WAF bindings), `bank-backend`, `bank-frontend` |

The `bank` AppProject can deploy only listed namespaced kinds into the `bank` namespace,
and only from this repository. It cannot create cluster-scoped resources, RBAC, or
anything in other namespaces.

## Identities (no long-lived keys)

| Who | Identity | Can do |
|---|---|---|
| GitHub job in environment `dev`/`staging`/`prod` | `terraform-deployer@<env-project>` via WIF (`attribute.environment`) | Terraform for that environment, Argo CD bootstrap |
| GitHub job on `refs/heads/main` | `ci-images@<shared>` via WIF (`attribute.repo_ref`) | push images to the `bank` registry |
| GKE nodes | `gke-nodes-<env>` | logs, metrics, pull images |
| External Secrets | `external-secrets-<env>` (Workload Identity) | read the individual bank/platform secrets |
| Kyverno | `kyverno-<env>` (Workload Identity) | read image signatures from Artifact Registry |
| Bank pods | none | no Google API access, no Kubernetes API token |
