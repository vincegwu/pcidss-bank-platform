# PCI DSS v4.0.1: control mapping

This maps the technical controls implemented in this repository to PCI DSS requirements.
It supports an assessment but does not replace one. Several requirements are
organisational (policies, training, risk assessment, vendor management, physical
security). Those are listed under "Outside this repository", and the organisation must
own them.

**Scope.** The prod project and cluster form the cardholder data environment (CDE). dev
and staging must never hold real cardholder data: use synthetic data only (see 6.5.5).

| Req. | Requirement (short) | Implementation | Evidence |
|---|---|---|---|
| 1.2, 1.3 | Network security controls; restrict CDE traffic | Private nodes; deny-by-default NetworkPolicies (Dataplane V2); explicit allows per workload; Cloud SQL private IP only; IAP-only SSH | `gitops/platform/config/base/network-segmentation.yaml`, `gitops/apps/*/base/networkpolicy.yaml`, `infra/terraform/modules/network` |
| 1.4 | Controls between trusted and untrusted networks | Only the Gateway's global ALB is public; Cloud Armor in front; the control plane IP endpoint is allow-listed | `modules/edge`, `modules/gke` |
| 2.2 | Secure configuration standards | Pod Security "restricted", read-only root FS, non-root, dropped capabilities, Shielded GKE nodes, no legacy metadata | `platform/config/base/namespaces.yaml`, Kyverno baseline policy, `modules/gke` |
| 3.5, 3.6 | Protect stored account data; key management | Cloud SQL encrypted at rest; GKE Secrets encrypted with Cloud KMS (90-day rotation); secrets only in Secret Manager | `modules/gke` (`database_encryption`), `infra/bootstrap/bootstrap-env.sh` |
| 4.2.1 | Strong cryptography in transit | TLS 1.2+ RESTRICTED SSL policy at the edge; HSTS; Cloud SQL `ENCRYPTED_ONLY` + JDBC `sslMode=REQUIRED` | `modules/edge`, `gitops/apps/bank-edge`, `modules/cloudsql`, backend ExternalSecret |
| 5 | Anti-malware | Container images are immutable and scanned; read-only filesystems; no shell access path to nodes. *Evaluate GKE threat detection / Security Command Center for the CDE.* | CI Trivy, Artifact Registry scanning |
| 6.2.4, 6.3.2 | Secure development; software inventory | CodeQL, SBOMs attached to every image, Dependabot | `.github/workflows/security.yml`, `backend.yml` (`sbom: true`) |
| 6.3.3 | Patch known vulnerabilities | Trivy gate (HIGH/CRITICAL fixable) in CI; weekly scheduled rescans; Dependabot; supported runtimes (Spring Boot 4.1, Java 21, Node 22) | `security.yml`, `dependabot.yml` |
| 6.4.1, 6.4.2 | Protect public web apps | Cloud Armor WAF with OWASP CRS + rate limiting + adaptive protection | `modules/edge` |
| 6.5.1–6.5.6 | Change management; separate environments | All changes via PR + CODEOWNERS; prod/staging promotion PRs; Argo CD `selfHeal` reverts drift; separate projects per environment; no real data outside prod | `CODEOWNERS`, `promote.yml`, `gitops/clusters` |
| 7.2 | Least privilege | Per-environment deployer identities trusted only by their GitHub environment; per-secret IAM; Argo CD `bank` project limited to namespaced kinds in `bank`; pods without API tokens | `infra/bootstrap`, `modules/platform-secrets`, `gitops/hack/generate-cluster-apps.py` |
| 8.2, 8.3, 8.6 | Unique IDs, strong auth, system accounts | Argo CD via GitHub SSO (no shared admin in staging/prod); no service-account keys (WIF); app JWTs expire after 30 min; BCrypt password hashing | `gitops/argocd/values-*.yaml`, backend `SecurityConfig` |
| 10.2–10.4 | Audit logs | Cloud Audit Logs (GCP), GKE system + workload logs, VPC flow logs (prod: 5-s aggregation, 100 % sampling), LB logs (100 %), Cloud Armor verbose logs, structured app logs with trace IDs to Datadog | `modules/gke`, `modules/network`, backend `application.properties` |
| 10.5.1 | Retain logs 12 months (3 online) | *Configure a Cloud Logging bucket with ≥ 365-day retention (and/or Datadog log archives) — not created here* | — |
| 10.6 | Time synchronisation | GKE nodes use Google NTP | platform default |
| 11.3 | Vulnerability scans | Continuous image/dependency/IaC scanning in CI. *Quarterly external ASV scans and internal scans are organisational.* | `security.yml` |
| 11.4 | Penetration testing | *Annual + after significant change — organisational* | — |
| 11.5 | Change/tamper detection | Image signatures verified at admission (Kyverno); Argo CD drift detection; Shielded VM integrity monitoring | `policy-image-signatures.yaml` |
| 12.5.1 | Inventory of system components | Labels on all cloud resources; SBOMs; git is the source of truth | `modules/*` |
| 12.10 | Incident response | Runbook + Datadog monitors as detection | `docs/runbooks/incident-response.md` |

## Outside this repository (must be owned by the organisation)

* Cardholder data handling design. **The current application does not process payment
  card numbers.** If it ever does, add field-level encryption or tokenization (req. 3)
  and minimise logging of request bodies.
* Log retention ≥ 12 months (10.5.1), log review procedures (10.4), time-synced alerting
  on critical security events.
* ASV scans, internal scans and penetration tests (11.3, 11.4).
* Security policies, risk assessment, awareness training, third-party management (12.x).
* Access reviews every 6 months for GitHub, GCP and Datadog (7.2.4, 8.x).
* MFA for all GitHub, GCP and Datadog users (8.4), enforced through the identity provider.
