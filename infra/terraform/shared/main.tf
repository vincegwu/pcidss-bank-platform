# Shared resources used by every environment:
#   * Artifact Registry "bank" -- images are built ONCE and promoted dev -> staging -> prod
#     by digest (immutable tags, vulnerability scanning via Container Scanning API)
#   * Workload Identity Federation for GitHub Actions (no service-account keys)
#   * CI identity that may push images -- only from the main branch of this repository
#
# Applied once from a workstation during bootstrap (docs/runbooks/bootstrap.md),
# then from CI (.github/workflows/infra.yml, target "shared").

terraform {
  required_version = ">= 1.6.0, < 2.0.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "6.13.0"
    }
  }

  cloud {
    organization = "Berry-Excel"
    workspaces {
      name = "pcidss-bank-shared"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

variable "project_id" {
  description = "Shared/ops project hosting the registry and the GitHub identity pool"
  type        = string
}

variable "region" {
  type    = string
  default = "us-central1"
}

variable "github_repository" {
  description = "owner/name of this monorepo"
  type        = string
  default     = "vincegwu/pcidss-bank-platform"
}

variable "env_deployer_service_accounts" {
  description = "Terraform deployer SA of each environment (created by infra/bootstrap/bootstrap-env.sh)"
  type        = map(string)
  default     = {}
}

# ---------------------------------------------------------------- registry
resource "google_artifact_registry_repository" "bank" {
  repository_id = "bank"
  location      = var.region
  format        = "DOCKER"
  description   = "Signed, scanned images of the bank application"

  docker_config {
    immutable_tags = true
  }

  cleanup_policy_dry_run = false

  cleanup_policies {
    id     = "keep-recent-releases"
    action = "KEEP"
    most_recent_versions {
      keep_count = 50
    }
  }

  cleanup_policies {
    id     = "delete-old-untagged"
    action = "DELETE"
    condition {
      tag_state  = "UNTAGGED"
      older_than = "2592000s" # 30 days
    }
  }

  labels = {
    app        = "berry-bank"
    compliance = "pci-dss"
  }
}

# environment deployers grant their node / Kyverno identities read access
resource "google_artifact_registry_repository_iam_member" "env_deployers" {
  for_each   = var.env_deployer_service_accounts
  location   = google_artifact_registry_repository.bank.location
  repository = google_artifact_registry_repository.bank.repository_id
  role       = "roles/artifactregistry.admin"
  member     = "serviceAccount:${each.value}"
}

# ---------------------------------------------------------------- GitHub OIDC
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  display_name                       = "GitHub Actions OIDC"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
    # GitHub deployment environment (dev/staging/prod) -- each env deployer SA trusts
    # only its own environment, which has required reviewers for staging/prod
    "attribute.environment" = "assertion.environment"
    "attribute.repo_ref"    = "assertion.repository + '@' + assertion.ref"
  }

  attribute_condition = "assertion.repository == '${var.github_repository}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# ---------------------------------------------------------------- CI image publisher
resource "google_service_account" "ci_images" {
  account_id   = "ci-images"
  display_name = "CI: push signed images to Artifact Registry"
}

resource "google_artifact_registry_repository_iam_member" "ci_images_writer" {
  location   = google_artifact_registry_repository.bank.location
  repository = google_artifact_registry_repository.bank.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.ci_images.email}"
}

# only workflow runs on refs/heads/main of this repository may push images
resource "google_service_account_iam_member" "ci_images_wif" {
  service_account_id = google_service_account.ci_images.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repo_ref/${var.github_repository}@refs/heads/main"
}

output "registry" {
  description = "Image prefix, e.g. <registry>/bank-backend"
  value       = "${google_artifact_registry_repository.bank.location}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.bank.repository_id}"
}

output "wif_provider" {
  description = "GitHub variable GCP_WIF_PROVIDER"
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "wif_pool_name" {
  description = "Used by bootstrap-env.sh to trust GitHub environments"
  value       = google_iam_workload_identity_pool.github.name
}

output "ci_images_service_account" {
  description = "GitHub variable GCP_CI_IMAGES_SA"
  value       = google_service_account.ci_images.email
}
