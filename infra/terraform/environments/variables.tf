variable "env" {
  description = "dev, staging or prod"
  type        = string

  validation {
    condition     = contains(["dev", "staging", "prod"], var.env)
    error_message = "env must be dev, staging or prod."
  }
}

variable "project_id" {
  description = "GCP project of this environment (from the GitHub environment secret GCP_PROJECT_ID)"
  type        = string
}

variable "region" {
  type    = string
  default = "us-central1"
}

variable "cluster_location" {
  description = "Zone = zonal control plane; region = regional (HA) control plane"
  type        = string
}

variable "node_locations" {
  type = list(string)
}

variable "subnet_cidr" {
  type = string
}

variable "pods_cidr" {
  type = string
}

variable "services_cidr" {
  type = string
}

variable "private_services_cidr" {
  description = "Cloud SQL private-services range (also used by the backend NetworkPolicy)"
  type        = string
}

variable "master_ipv4_cidr_block" {
  type = string
}

variable "master_authorized_networks" {
  description = "Admin CIDRs for the control-plane IP endpoint (CI uses the DNS endpoint)"
  type = list(object({
    cidr_block   = string
    display_name = string
  }))
  default = []
}

variable "flow_log_sampling" {
  type    = number
  default = 0.5
}

variable "flow_log_aggregation_interval" {
  type    = string
  default = "INTERVAL_5_SEC"
}

variable "node_machine_type" {
  type = string
}

variable "node_spot" {
  description = "Spot VMs for the node pool -- never for prod (cardholder data environment)"
  type        = bool
  default     = false
}

variable "node_disk_size_gb" {
  type    = number
  default = 50
}

variable "node_min_per_zone" {
  type = number
}

variable "node_max_per_zone" {
  type = number
}

variable "deletion_protection" {
  type    = bool
  default = true
}

variable "secrets_encryption_kms_key" {
  description = "KMS key ID for GKE Secrets encryption, created by infra/bootstrap (null = off)"
  type        = string
  default     = null
}

variable "cloudsql_tier" {
  type = string
}

variable "cloudsql_availability_type" {
  type = string
}

variable "cloudsql_backup_retention_count" {
  type    = number
  default = 14
}

variable "hostname" {
  description = "Public hostname of the app in this environment"
  type        = string
}

variable "waf_preview" {
  type    = bool
  default = false
}

variable "rate_limit_requests_per_minute" {
  type    = number
  default = 600
}

variable "registry_project_id" {
  description = "Project of the shared Artifact Registry (GitHub variable SHARED_PROJECT_ID)"
  type        = string
}

variable "registry_location" {
  type    = string
  default = "us-central1"
}

variable "registry_repository" {
  type    = string
  default = "bank"
}
