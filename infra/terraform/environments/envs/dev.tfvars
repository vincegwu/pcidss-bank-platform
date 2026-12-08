# dev -- small, zonal, cheap. Non-overlapping ranges per environment.
env              = "dev"
cluster_location = "us-central1-a"
node_locations   = ["us-central1-b"]

subnet_cidr            = "10.10.0.0/20"
pods_cidr              = "10.16.0.0/14"
private_services_cidr  = "10.12.0.0/20"
services_cidr          = "10.20.0.0/20"
master_ipv4_cidr_block = "172.16.0.0/28"
flow_log_sampling      = 0.25

node_machine_type = "e2-standard-2"
node_min_per_zone = 1
node_max_per_zone = 3

# dev can be torn down; staging/prod are protected
deletion_protection = false

cloudsql_tier                   = "db-custom-1-3840"
cloudsql_availability_type      = "ZONAL"
cloudsql_backup_retention_count = 7

hostname    = "dev.bank.berryexcel.online"
waf_preview = true # log-only while tuning rules
