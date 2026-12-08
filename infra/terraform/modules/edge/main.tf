# Internet edge for the GKE Gateway (global external Application Load Balancer):
#   * global static IP                       -> DNS A record never changes
#   * Google-managed TLS certificate         -> Certificate Manager (DNS authorization)
#   * SSL policy RESTRICTED, TLS >= 1.2      -> PCI DSS req. 4.2.1
#   * Cloud Armor WAF (OWASP CRS) + rate limiting + adaptive DDoS protection
#                                            -> PCI DSS req. 6.4.2
# The Kubernetes side (Gateway, GCPGatewayPolicy, GCPBackendPolicy) references these by
# their deterministic names: bank-<env>-ip, bank-<env>-certmap, bank-<env>-ssl, bank-<env>-waf.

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

variable "hostname" {
  description = "Public hostname of the app in this environment"
  type        = string
}

variable "waf_preview" {
  description = "true = WAF rules only log (tuning); false = block"
  type        = bool
  default     = false
}

variable "rate_limit_requests_per_minute" {
  description = "Per client IP"
  type        = number
  default     = 600
}

locals {
  waf_rules = {
    "sqli"              = { priority = 1000, expr = "evaluatePreconfiguredWaf('sqli-v33-stable', {'sensitivity': 2})" }
    "xss"               = { priority = 1010, expr = "evaluatePreconfiguredWaf('xss-v33-stable', {'sensitivity': 2})" }
    "lfi"               = { priority = 1020, expr = "evaluatePreconfiguredWaf('lfi-v33-stable', {'sensitivity': 1})" }
    "rfi"               = { priority = 1030, expr = "evaluatePreconfiguredWaf('rfi-v33-stable', {'sensitivity': 1})" }
    "rce"               = { priority = 1040, expr = "evaluatePreconfiguredWaf('rce-v33-stable', {'sensitivity': 1})" }
    "method-enforce"    = { priority = 1050, expr = "evaluatePreconfiguredWaf('methodenforcement-v33-stable', {'sensitivity': 1})" }
    "scanner-detection" = { priority = 1060, expr = "evaluatePreconfiguredWaf('scannerdetection-v33-stable', {'sensitivity': 1})" }
    "protocol-attack"   = { priority = 1070, expr = "evaluatePreconfiguredWaf('protocolattack-v33-stable', {'sensitivity': 1})" }
    "session-fixation"  = { priority = 1080, expr = "evaluatePreconfiguredWaf('sessionfixation-v33-stable', {'sensitivity': 1})" }
  }
}

resource "google_compute_global_address" "ingress" {
  project      = var.project_id
  name         = "bank-${var.env}-ip"
  address_type = "EXTERNAL"
  ip_version   = "IPV4"
}

# ---------------------------------------------------------------- TLS certificate
resource "google_certificate_manager_dns_authorization" "app" {
  project = var.project_id
  name    = "bank-${var.env}-dns-auth"
  domain  = var.hostname
}

resource "google_certificate_manager_certificate" "app" {
  project = var.project_id
  name    = "bank-${var.env}-cert"
  scope   = "DEFAULT"

  managed {
    domains            = [var.hostname]
    dns_authorizations = [google_certificate_manager_dns_authorization.app.id]
  }
}

resource "google_certificate_manager_certificate_map" "app" {
  project = var.project_id
  name    = "bank-${var.env}-certmap"
}

resource "google_certificate_manager_certificate_map_entry" "app" {
  project      = var.project_id
  name         = "bank-${var.env}-certmap-entry"
  map          = google_certificate_manager_certificate_map.app.name
  hostname     = var.hostname
  certificates = [google_certificate_manager_certificate.app.id]
}

resource "google_compute_ssl_policy" "app" {
  project         = var.project_id
  name            = "bank-${var.env}-ssl"
  profile         = "RESTRICTED"
  min_tls_version = "TLS_1_2"
}

# ---------------------------------------------------------------- Cloud Armor WAF
resource "google_compute_security_policy" "waf" {
  project     = var.project_id
  name        = "bank-${var.env}-waf"
  description = "OWASP CRS, rate limiting and adaptive protection for the bank app (${var.env})"
  type        = "CLOUD_ARMOR"

  adaptive_protection_config {
    layer_7_ddos_defense_config {
      enable = true
    }
  }

  advanced_options_config {
    log_level = "VERBOSE"
  }

  dynamic "rule" {
    for_each = local.waf_rules
    content {
      action      = "deny(403)"
      priority    = rule.value.priority
      preview     = var.waf_preview
      description = "OWASP CRS: ${rule.key}"
      match {
        expr {
          expression = rule.value.expr
        }
      }
    }
  }

  rule {
    action      = "throttle"
    priority    = 2000
    description = "Per-IP rate limit"
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
    rate_limit_options {
      conform_action = "allow"
      exceed_action  = "deny(429)"
      enforce_on_key = "IP"
      rate_limit_threshold {
        count        = var.rate_limit_requests_per_minute
        interval_sec = 60
      }
    }
  }

  rule {
    action      = "allow"
    priority    = 2147483647
    description = "Default allow (after WAF and rate-limit rules)"
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
  }
}

output "ingress_ip" {
  value = google_compute_global_address.ingress.address
}

output "ingress_ip_name" {
  value = google_compute_global_address.ingress.name
}

output "certificate_map_name" {
  value = google_certificate_manager_certificate_map.app.name
}

output "ssl_policy_name" {
  value = google_compute_ssl_policy.app.name
}

output "security_policy_name" {
  value = google_compute_security_policy.waf.name
}

output "dns_records" {
  description = "Create these DNS records at your DNS provider"
  value = {
    a_record = {
      name  = var.hostname
      type  = "A"
      value = google_compute_global_address.ingress.address
    }
    certificate_validation = {
      name  = google_certificate_manager_dns_authorization.app.dns_resource_record[0].name
      type  = google_certificate_manager_dns_authorization.app.dns_resource_record[0].type
      value = google_certificate_manager_dns_authorization.app.dns_resource_record[0].data
    }
  }
}
