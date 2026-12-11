# Private GKE Standard cluster hardened for a PCI DSS cardholder-data environment.

terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
  }
}

variable "env" {
  type = string
}

variable "project_id" {
  type = string
}

variable "location" {
  description = "A zone (zonal control plane) or a region (regional, highly available)"
  type        = string
}

variable "node_locations" {
  description = "Node zones. Zonal cluster: zones in addition to location. Regional: all node zones."
  type        = list(string)
}

variable "network_self_link" {
  type = string
}

variable "subnet_self_link" {
  type = string
}

variable "pods_range_name" {
  type = string
}

variable "services_range_name" {
  type = string
}

variable "master_ipv4_cidr_block" {
  type = string
}

variable "master_authorized_networks" {
  description = "CIDRs allowed on the control-plane IP endpoint. CI uses the IAM DNS endpoint instead."
  type = list(object({
    cidr_block   = string
    display_name = string
  }))
  default = []

  validation {
    condition     = alltrue([for n in var.master_authorized_networks : n.cidr_block != "0.0.0.0/0"])
    error_message = "0.0.0.0/0 is not allowed on the control plane."
  }
}

variable "node_network_tag" {
  type = string
}

variable "machine_type" {
  type = string
}

variable "node_min_per_zone" {
  type    = number
  default = 1

  validation {
    condition     = var.node_min_per_zone >= 1
    error_message = "At least one node per zone."
  }
}

variable "node_max_per_zone" {
  type = number
}

variable "deletion_protection" {
  type    = bool
  default = true
}

variable "secrets_encryption_kms_key" {
  description = "Cloud KMS key ID for application-layer Secrets encryption (null = off)"
  type        = string
  default     = null
}

variable "release_channel" {
  type    = string
  default = "REGULAR"
}

variable "spot" {
  description = "Spot VMs for the node pool (60-91% cheaper, can be preempted). Non-CDE environments only."
  type        = bool
  default     = false
}

variable "disk_size_gb" {
  description = "Boot disk size of each node"
  type        = number
  default     = 50
}

data "google_project" "this" {
  project_id = var.project_id
}

locals {
  # A zonal cluster always places nodes in its own zone; node_locations only ADDS zones.
  # The pool's zones are pinned explicitly because node_locations is Optional+Computed:
  # removing a zone from the cluster-level list is not applied on its own.
  is_zonal       = length(split("-", var.location)) == 3
  pool_locations = local.is_zonal ? distinct(concat([var.location], var.node_locations)) : var.node_locations
}

# ---------------------------------------------------------------- node identity
resource "google_service_account" "nodes" {
  project      = var.project_id
  account_id   = "gke-nodes-${var.env}"
  display_name = "GKE nodes (${var.env})"
}

# exactly the permissions nodes need: logs, metrics, metadata (PCI DSS req. 7 and 10)
resource "google_project_iam_member" "nodes_default" {
  project = var.project_id
  role    = "roles/container.defaultNodeServiceAccount"
  member  = "serviceAccount:${google_service_account.nodes.email}"
}

# ---------------------------------------------------------------- KMS (optional)
resource "google_kms_crypto_key_iam_member" "gke_secrets" {
  count         = var.secrets_encryption_kms_key == null ? 0 : 1
  crypto_key_id = var.secrets_encryption_kms_key
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = "serviceAccount:service-${data.google_project.this.number}@container-engine-robot.iam.gserviceaccount.com"
}

# ---------------------------------------------------------------- cluster
resource "google_container_cluster" "this" {
  project        = var.project_id
  name           = "bank-${var.env}"
  location       = var.location
  node_locations = var.node_locations

  remove_default_node_pool = true
  initial_node_count       = 1
  network                  = var.network_self_link
  subnetwork               = var.subnet_self_link
  networking_mode          = "VPC_NATIVE"
  deletion_protection      = var.deletion_protection

  # Dataplane V2 enforces NetworkPolicy (segmentation, PCI DSS req. 1)
  datapath_provider = "ADVANCED_DATAPATH"

  workload_identity_config {
    workload_pool = "${var.project_id}.svc.id.goog"
  }

  enable_shielded_nodes = true

  dynamic "database_encryption" {
    for_each = var.secrets_encryption_kms_key == null ? [] : [var.secrets_encryption_kms_key]
    content {
      state    = "ENCRYPTED"
      key_name = database_encryption.value
    }
  }

  # GKE Gateway API: global external Application Load Balancer + Cloud Armor
  gateway_api_config {
    channel = "CHANNEL_STANDARD"
  }

  addons_config {
    http_load_balancing {
      disabled = false # required by the GKE Gateway controller
    }
    horizontal_pod_autoscaling {
      disabled = false
    }
  }

  logging_config {
    enable_components = ["SYSTEM_COMPONENTS", "WORKLOADS"]
  }

  monitoring_config {
    enable_components = ["SYSTEM_COMPONENTS"]
    managed_prometheus {
      enabled = false
    }
  }

  # workload vulnerability and configuration auditing (GKE security posture)
  security_posture_config {
    mode               = "BASIC"
    vulnerability_mode = "VULNERABILITY_BASIC"
  }

  release_channel {
    channel = var.release_channel
  }

  maintenance_policy {
    recurring_window {
      start_time = "2026-01-03T02:00:00Z"
      end_time   = "2026-01-03T06:00:00Z"
      recurrence = "FREQ=WEEKLY;BYDAY=SA,SU"
    }
  }

  ip_allocation_policy {
    cluster_secondary_range_name  = var.pods_range_name
    services_secondary_range_name = var.services_range_name
  }

  private_cluster_config {
    enable_private_nodes    = true
    enable_private_endpoint = false
    master_ipv4_cidr_block  = var.master_ipv4_cidr_block
  }

  master_authorized_networks_config {
    gcp_public_cidrs_access_enabled = false
    dynamic "cidr_blocks" {
      for_each = var.master_authorized_networks
      content {
        cidr_block   = cidr_blocks.value.cidr_block
        display_name = cidr_blocks.value.display_name
      }
    }
  }

  # IAM-authenticated DNS endpoint for CI and operators (independent of caller IP)
  control_plane_endpoints_config {
    dns_endpoint_config {
      allow_external_traffic = true
    }
  }

  resource_labels = {
    app         = "berry-bank"
    environment = var.env
    compliance  = "pci-dss"
    managed-by  = "terraform"
  }

  depends_on = [google_kms_crypto_key_iam_member.gke_secrets]
}

# ---------------------------------------------------------------- node pool
resource "google_container_node_pool" "general" {
  project            = var.project_id
  name               = "general"
  location           = var.location
  cluster            = google_container_cluster.this.name
  node_locations     = local.pool_locations
  initial_node_count = var.node_min_per_zone

  autoscaling {
    min_node_count = var.node_min_per_zone
    max_node_count = var.node_max_per_zone
  }

  management {
    auto_repair  = true
    auto_upgrade = true
  }

  upgrade_settings {
    max_surge       = 1
    max_unavailable = 0
  }

  node_config {
    machine_type    = var.machine_type
    spot            = var.spot
    disk_size_gb    = var.disk_size_gb
    disk_type       = "pd-balanced"
    image_type      = "COS_CONTAINERD"
    service_account = google_service_account.nodes.email
    oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
    tags            = [var.node_network_tag]

    labels = {
      role        = "general"
      environment = var.env
    }

    workload_metadata_config {
      mode = "GKE_METADATA"
    }

    metadata = {
      disable-legacy-endpoints = "true"
    }

    shielded_instance_config {
      enable_secure_boot          = true
      enable_integrity_monitoring = true
    }
  }

  lifecycle {
    ignore_changes = [initial_node_count]
  }

  depends_on = [google_project_iam_member.nodes_default]
}

output "cluster_name" {
  value = google_container_cluster.this.name
}

output "cluster_location" {
  value = google_container_cluster.this.location
}

output "dns_endpoint" {
  value = google_container_cluster.this.control_plane_endpoints_config[0].dns_endpoint_config[0].endpoint
}

output "node_service_account_email" {
  value = google_service_account.nodes.email
}
