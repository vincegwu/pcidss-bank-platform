# VPC, private subnet with flow logs, Cloud NAT (fixed egress IP) and firewall rules.
# PCI DSS req. 1 (network security controls) and req. 10 (flow logs).

terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
  }
}

variable "env" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "region" {
  description = "Region for the subnet, router and NAT"
  type        = string
}

variable "subnet_cidr" {
  description = "Primary range of the node subnet"
  type        = string
}

variable "pods_cidr" {
  description = "Secondary range for pods"
  type        = string
}

variable "services_cidr" {
  description = "Secondary range for services"
  type        = string
}

variable "master_ipv4_cidr_block" {
  description = "The /28 of the GKE control plane (source of admission-webhook calls)"
  type        = string
}

variable "node_network_tag" {
  description = "Network tag carried by every GKE node"
  type        = string
}

variable "webhook_ports" {
  description = "Ports the control plane must reach on the nodes for admission webhooks"
  type        = list(string)
  # 9443 = Kyverno and ECK operator webhooks (External Secrets uses 10250, already open)
  default = ["9443"]
}

variable "flow_log_sampling" {
  description = "VPC flow log sampling rate (0-1)"
  type        = number
  default     = 0.5
}

variable "flow_log_aggregation_interval" {
  description = "VPC flow log aggregation interval; longer intervals mean far fewer log entries"
  type        = string
  default     = "INTERVAL_5_SEC"

  validation {
    condition = contains([
      "INTERVAL_5_SEC", "INTERVAL_30_SEC", "INTERVAL_1_MIN",
      "INTERVAL_5_MIN", "INTERVAL_10_MIN", "INTERVAL_15_MIN",
    ], var.flow_log_aggregation_interval)
    error_message = "Invalid flow log aggregation interval."
  }
}

resource "google_compute_network" "main" {
  name                            = "bank-${var.env}-vpc"
  routing_mode                    = "REGIONAL"
  auto_create_subnetworks         = false
  mtu                             = 1460
  delete_default_routes_on_create = false
}

resource "google_compute_subnetwork" "nodes" {
  name                     = "bank-${var.env}-nodes"
  ip_cidr_range            = var.subnet_cidr
  region                   = var.region
  network                  = google_compute_network.main.id
  private_ip_google_access = true

  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = var.pods_cidr
  }
  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = var.services_cidr
  }

  log_config {
    aggregation_interval = var.flow_log_aggregation_interval
    flow_sampling        = var.flow_log_sampling
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

resource "google_compute_router" "router" {
  name    = "bank-${var.env}-router"
  region  = var.region
  network = google_compute_network.main.id
}

resource "google_compute_address" "nat" {
  name         = "bank-${var.env}-nat"
  region       = var.region
  address_type = "EXTERNAL"
  network_tier = "PREMIUM"
}

resource "google_compute_router_nat" "nat" {
  name                               = "bank-${var.env}-nat"
  router                             = google_compute_router.router.name
  region                             = var.region
  source_subnetwork_ip_ranges_to_nat = "LIST_OF_SUBNETWORKS"
  nat_ip_allocate_option             = "MANUAL_ONLY"
  nat_ips                            = [google_compute_address.nat.self_link]

  subnetwork {
    name                    = google_compute_subnetwork.nodes.id
    source_ip_ranges_to_nat = ["ALL_IP_RANGES"]
  }

  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}

# SSH only through IAP TCP forwarding and only to VMs tagged "allow-iap-ssh".
# GKE nodes are not tagged, so node SSH is off by default.
resource "google_compute_firewall" "iap_ssh" {
  name      = "bank-${var.env}-allow-iap-ssh"
  network   = google_compute_network.main.name
  direction = "INGRESS"

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }

  source_ranges = ["35.235.240.0/20"]
  target_tags   = ["allow-iap-ssh"]

  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}

# Private clusters only open 443 and 10250 from the control plane to the nodes;
# admission webhooks on other ports time out without this rule.
resource "google_compute_firewall" "master_webhooks" {
  name      = "bank-${var.env}-master-to-node-webhooks"
  network   = google_compute_network.main.name
  direction = "INGRESS"

  allow {
    protocol = "tcp"
    ports    = var.webhook_ports
  }

  source_ranges = [var.master_ipv4_cidr_block]
  target_tags   = [var.node_network_tag]
}

output "network_id" {
  value = google_compute_network.main.id
}

output "network_self_link" {
  value = google_compute_network.main.self_link
}

output "subnet_self_link" {
  value = google_compute_subnetwork.nodes.self_link
}

output "pods_range_name" {
  value = "pods"
}

output "services_range_name" {
  value = "services"
}

output "nat_ip" {
  description = "Fixed egress IP of the nodes"
  value       = google_compute_address.nat.address
}
