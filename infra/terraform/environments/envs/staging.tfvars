# staging -- production shape at smaller scale (pre-production verification)
env              = "staging"
cluster_location = "us-central1-a"
node_locations   = ["us-central1-b"]

subnet_cidr            = "10.30.0.0/20"
pods_cidr              = "10.36.0.0/14"
private_services_cidr  = "10.32.0.0/20"
services_cidr          = "10.40.0.0/20"
master_ipv4_cidr_block = "172.16.0.16/28"
flow_log_sampling      = 0.5

node_machine_type = "e2-standard-4"
node_min_per_zone = 1
node_max_per_zone = 3

deletion_protection = true

cloudsql_tier                   = "db-custom-2-7680"
cloudsql_availability_type      = "ZONAL"
cloudsql_backup_retention_count = 14

hostname    = "staging.bank.berryexcel.online"
waf_preview = false
