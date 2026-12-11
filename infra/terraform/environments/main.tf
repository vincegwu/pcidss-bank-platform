# One root module for every environment. The environment is chosen by
#   * the Terraform Cloud workspace  (TF_WORKSPACE=pcidss-bank-<env>)
#   * the variable file              (envs/<env>.tfvars, copied to env.auto.tfvars by CI)
# Same code for dev, staging and prod = no configuration drift between environments.

terraform {
  required_version = ">= 1.6.0, < 2.0.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "6.13.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "3.6.3"
    }
  }

  cloud {
    organization = "Berry-Excel"
    workspaces {
      tags = ["pcidss-bank-env"]
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

locals {
  node_network_tag = "gke-bank-${var.env}-node"
}

module "network" {
  source = "../modules/network"

  env                    = var.env
  region                 = var.region
  subnet_cidr            = var.subnet_cidr
  pods_cidr              = var.pods_cidr
  services_cidr          = var.services_cidr
  master_ipv4_cidr_block = var.master_ipv4_cidr_block
  node_network_tag       = local.node_network_tag
  flow_log_sampling      = var.flow_log_sampling

  flow_log_aggregation_interval = var.flow_log_aggregation_interval
}

module "gke" {
  source = "../modules/gke"

  env                        = var.env
  project_id                 = var.project_id
  location                   = var.cluster_location
  node_locations             = var.node_locations
  network_self_link          = module.network.network_self_link
  subnet_self_link           = module.network.subnet_self_link
  pods_range_name            = module.network.pods_range_name
  services_range_name        = module.network.services_range_name
  master_ipv4_cidr_block     = var.master_ipv4_cidr_block
  master_authorized_networks = var.master_authorized_networks
  node_network_tag           = local.node_network_tag
  machine_type               = var.node_machine_type
  node_min_per_zone          = var.node_min_per_zone
  node_max_per_zone          = var.node_max_per_zone
  spot                       = var.node_spot
  disk_size_gb               = var.node_disk_size_gb
  deletion_protection        = var.deletion_protection
  secrets_encryption_kms_key = var.secrets_encryption_kms_key
}

module "cloudsql" {
  source = "../modules/cloudsql"

  env                    = var.env
  project_id             = var.project_id
  region                 = var.region
  network_id             = module.network.network_id
  private_services_cidr  = var.private_services_cidr
  tier                   = var.cloudsql_tier
  availability_type      = var.cloudsql_availability_type
  deletion_protection    = var.deletion_protection
  backup_retention_count = var.cloudsql_backup_retention_count
}

module "platform_secrets" {
  source = "../modules/platform-secrets"

  env                       = var.env
  project_id                = var.project_id
  extra_readable_secret_ids = [module.cloudsql.db_secret_id]
  registry_project_id       = var.registry_project_id
  registry_location         = var.registry_location
  registry_repository       = var.registry_repository
}

module "edge" {
  source = "../modules/edge"

  env                            = var.env
  project_id                     = var.project_id
  hostname                       = var.hostname
  waf_preview                    = var.waf_preview
  rate_limit_requests_per_minute = var.rate_limit_requests_per_minute
}

# nodes pull the bank images from the shared registry
resource "google_artifact_registry_repository_iam_member" "nodes_reader" {
  project    = var.registry_project_id
  location   = var.registry_location
  repository = var.registry_repository
  role       = "roles/artifactregistry.reader"
  member     = "serviceAccount:${module.gke.node_service_account_email}"
}
