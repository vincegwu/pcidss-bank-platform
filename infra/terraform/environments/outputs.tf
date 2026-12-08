output "cluster_name" {
  value = module.gke.cluster_name
}

output "cluster_location" {
  value = module.gke.cluster_location
}

output "cluster_dns_endpoint" {
  value = module.gke.dns_endpoint
}

output "nat_ip" {
  description = "Egress IP of the nodes (allow-list it on external services)"
  value       = module.network.nat_ip
}

output "cloudsql_private_ip" {
  value = module.cloudsql.private_ip
}

output "cloudsql_connection_name" {
  value = module.cloudsql.connection_name
}

output "external_secrets_gsa" {
  value = module.platform_secrets.external_secrets_gsa
}

output "kyverno_gsa" {
  value = module.platform_secrets.kyverno_gsa
}

output "ingress_ip" {
  value = module.edge.ingress_ip
}

output "dns_records" {
  description = "DNS records to create for this environment"
  value       = module.edge.dns_records
}
