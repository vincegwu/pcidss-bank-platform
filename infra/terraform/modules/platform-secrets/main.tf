# Secret Manager secrets for the platform and the bank app, plus the Google service
# accounts that in-cluster controllers use through Workload Identity.
#
#   bank-backend-jwt            generated here (512-bit key, base64)
#   datadog-cluster-agent-token generated here
#   datadog-api-key             container only -- add the value yourself (see runbook)
#   argocd-repo-ssh-key         container only -- deploy key, if the repo is private
#   argocd-dex-github           container only -- GitHub OAuth app secret for Argo CD SSO
#   bank-backend-db             created by the cloudsql module
#
# External Secrets (KSA external-secrets/external-secrets) may read exactly these.

terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
    random = {
      source = "hashicorp/random"
    }
  }
}

variable "env" {
  type = string
}

variable "project_id" {
  type = string
}

variable "extra_readable_secret_ids" {
  description = "Secrets created elsewhere (e.g. bank-backend-db) that External Secrets may read"
  type        = list(string)
  default     = []
}

variable "registry_project_id" {
  description = "Project of the shared Artifact Registry"
  type        = string
}

variable "registry_location" {
  type = string
}

variable "registry_repository" {
  type = string
}

locals {
  labels = {
    app         = "berry-bank"
    environment = var.env
  }
  generated_secrets = {
    "bank-backend-jwt"            = random_bytes.jwt.base64
    "datadog-cluster-agent-token" = random_password.dd_cluster_agent.result
  }
  manual_secrets = ["datadog-api-key", "argocd-repo-ssh-key", "argocd-dex-github"]
}

resource "random_bytes" "jwt" {
  length = 64
}

resource "random_password" "dd_cluster_agent" {
  length  = 48
  special = false
}

resource "google_secret_manager_secret" "generated" {
  for_each  = local.generated_secrets
  project   = var.project_id
  secret_id = each.key
  labels    = local.labels

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "generated" {
  for_each    = local.generated_secrets
  secret      = google_secret_manager_secret.generated[each.key].id
  secret_data = each.value
}

# values are added by an operator: gcloud secrets versions add <id> --data-file=-
resource "google_secret_manager_secret" "manual" {
  for_each  = toset(local.manual_secrets)
  project   = var.project_id
  secret_id = each.key
  labels    = local.labels

  replication {
    auto {}
  }
}

# ---------------------------------------------------------------- External Secrets identity
resource "google_service_account" "external_secrets" {
  project      = var.project_id
  account_id   = "external-secrets-${var.env}"
  display_name = "External Secrets Operator (${var.env})"
}

resource "google_service_account_iam_member" "external_secrets_wi" {
  service_account_id = google_service_account.external_secrets.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "serviceAccount:${var.project_id}.svc.id.goog[external-secrets/external-secrets]"
}

# least privilege: accessor on each individual secret, not project-wide
resource "google_secret_manager_secret_iam_member" "external_secrets" {
  for_each = toset(concat(
    keys(local.generated_secrets),
    local.manual_secrets,
    var.extra_readable_secret_ids,
  ))
  project   = var.project_id
  secret_id = each.value
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.external_secrets.email}"

  depends_on = [google_secret_manager_secret.generated, google_secret_manager_secret.manual]
}

# ---------------------------------------------------------------- Kyverno identity
# Kyverno reads image signatures (cosign) from the private Artifact Registry.
resource "google_service_account" "kyverno" {
  project      = var.project_id
  account_id   = "kyverno-${var.env}"
  display_name = "Kyverno image verification (${var.env})"
}

resource "google_service_account_iam_member" "kyverno_wi" {
  service_account_id = google_service_account.kyverno.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "serviceAccount:${var.project_id}.svc.id.goog[kyverno/kyverno-admission-controller]"
}

resource "google_artifact_registry_repository_iam_member" "kyverno_reader" {
  project    = var.registry_project_id
  location   = var.registry_location
  repository = var.registry_repository
  role       = "roles/artifactregistry.reader"
  member     = "serviceAccount:${google_service_account.kyverno.email}"
}

output "external_secrets_gsa" {
  value = google_service_account.external_secrets.email
}

output "kyverno_gsa" {
  value = google_service_account.kyverno.email
}
