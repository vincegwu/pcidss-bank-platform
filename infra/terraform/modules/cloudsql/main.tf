# Cloud SQL for MySQL on a private IP for the bank backend.
# PCI DSS req. 1.3/1.4 (no internet exposure), 3.5 (encryption at rest, Google-managed),
# 4 (TLS required in transit), 10 (audit via Cloud Logging), 12.10 (backups + PITR).
#
# The application user's password is generated here and written straight into Secret
# Manager (secret "bank-backend-db"); External Secrets syncs it into the cluster.
# It never appears in git or in CI logs (Terraform state is encrypted in Terraform Cloud).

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

variable "region" {
  type = string
}

variable "network_id" {
  type = string
}

variable "private_services_cidr" {
  description = "Range reserved for Cloud SQL private IPs; the backend NetworkPolicy allows 3306 to it"
  type        = string
}

variable "tier" {
  type = string
}

variable "availability_type" {
  description = "ZONAL or REGIONAL (automatic failover)"
  type        = string

  validation {
    condition     = contains(["ZONAL", "REGIONAL"], var.availability_type)
    error_message = "availability_type must be ZONAL or REGIONAL."
  }
}

variable "disk_size_gb" {
  type    = number
  default = 20
}

variable "deletion_protection" {
  type    = bool
  default = true
}

variable "backup_retention_count" {
  type    = number
  default = 14
}

variable "database_name" {
  type    = string
  default = "online_banking_system"
}

variable "app_user" {
  type    = string
  default = "bankapp"
}

# ---------------------------------------------------------------- private services access
resource "google_compute_global_address" "private_services" {
  project       = var.project_id
  name          = "bank-${var.env}-private-services"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  address       = split("/", var.private_services_cidr)[0]
  prefix_length = tonumber(split("/", var.private_services_cidr)[1])
  network       = var.network_id
}

resource "google_service_networking_connection" "private_services" {
  network                 = var.network_id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_services.name]
  deletion_policy         = "ABANDON"
}

# ---------------------------------------------------------------- instance
resource "google_sql_database_instance" "this" {
  project             = var.project_id
  name                = "bank-${var.env}-mysql"
  region              = var.region
  database_version    = "MYSQL_8_0"
  deletion_protection = var.deletion_protection

  settings {
    tier                        = var.tier
    edition                     = "ENTERPRISE"
    availability_type           = var.availability_type
    disk_type                   = "PD_SSD"
    disk_size                   = var.disk_size_gb
    disk_autoresize             = true
    deletion_protection_enabled = var.deletion_protection

    ip_configuration {
      ipv4_enabled                                  = false
      private_network                               = var.network_id
      ssl_mode                                      = "ENCRYPTED_ONLY"
      enable_private_path_for_google_cloud_services = true
    }

    backup_configuration {
      enabled                        = true
      binary_log_enabled             = true
      start_time                     = "02:00"
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = var.backup_retention_count
      }
    }

    maintenance_window {
      day          = 7
      hour         = 3
      update_track = "stable"
    }

    database_flags {
      name  = "local_infile"
      value = "off"
    }

    insights_config {
      query_insights_enabled  = true
      record_application_tags = false
      record_client_address   = false
    }

    user_labels = {
      app         = "berry-bank"
      environment = var.env
      compliance  = "pci-dss"
    }
  }

  depends_on = [google_service_networking_connection.private_services]
}

resource "google_sql_database" "bank" {
  project   = var.project_id
  name      = var.database_name
  instance  = google_sql_database_instance.this.name
  charset   = "utf8mb4"
  collation = "utf8mb4_0900_ai_ci"
}

# ---------------------------------------------------------------- application user
resource "random_password" "app" {
  length           = 32
  special          = true
  override_special = "-_.~"
}

resource "google_sql_user" "app" {
  project  = var.project_id
  instance = google_sql_database_instance.this.name
  name     = var.app_user
  host     = "%"
  password = random_password.app.result
}

resource "google_secret_manager_secret" "db" {
  project   = var.project_id
  secret_id = "bank-backend-db"

  replication {
    auto {}
  }

  labels = {
    app         = "berry-bank"
    environment = var.env
  }
}

resource "google_secret_manager_secret_version" "db" {
  secret = google_secret_manager_secret.db.id
  secret_data = jsonencode({
    username = google_sql_user.app.name
    password = random_password.app.result
    host     = google_sql_database_instance.this.private_ip_address
    port     = "3306"
    database = google_sql_database.bank.name
  })
}

output "private_ip" {
  value = google_sql_database_instance.this.private_ip_address
}

output "connection_name" {
  value = google_sql_database_instance.this.connection_name
}

output "db_secret_id" {
  value = google_secret_manager_secret.db.secret_id
}
