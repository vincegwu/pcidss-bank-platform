# prod -- cardholder data environment: regional control plane, HA database
env              = "prod"
cluster_location = "us-central1"
node_locations   = ["us-central1-a", "us-central1-b", "us-central1-c"]

subnet_cidr            = "10.50.0.0/20"
pods_cidr              = "10.56.0.0/14"
private_services_cidr  = "10.52.0.0/20"
services_cidr          = "10.60.0.0/20"
master_ipv4_cidr_block = "172.16.0.32/28"
flow_log_sampling      = 1.0

node_machine_type = "e2-standard-4"
node_min_per_zone = 1
node_max_per_zone = 4

deletion_protection = true

cloudsql_tier                   = "db-custom-2-7680"
cloudsql_availability_type      = "REGIONAL"
cloudsql_backup_retention_count = 30

hostname                       = "bank.berryexcel.online"
waf_preview                    = false
rate_limit_requests_per_minute = 600
