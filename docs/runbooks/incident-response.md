# Runbook: security incident response (technical steps)

This complements the organisation's incident response plan (PCI DSS 12.10). It does not
replace it.

## 1. Contain (minutes)

* **Block traffic at the edge:** add a deny rule to Cloud Armor `bank-<env>-waf`, for an
  IP range, a country or a path. Make the change via Terraform when possible; in an
  emergency use the console, then codify it.
* **Stop a compromised workload:** scale to 0 in git (`overlays/<env>` replicas), or
  pause Argo CD auto-sync and run `kubectl -n bank scale deploy/<app> --replicas=0`.
  Record exactly what you did.
* **Revoke credentials:** rotate the affected secrets
  ([secrets-rotation.md](secrets-rotation.md)). Disable the GitHub user or token.
  Remove WIF bindings if CI is compromised.
* **Isolate a node:** `kubectl cordon <node>` and `kubectl drain <node> --ignore-daemonsets`.
  Keep the VM for forensics (don't delete it).

## 2. Preserve evidence

* Cloud Audit Logs, GKE logs, LB and Cloud Armor logs, VPC flow logs: export the time
  window to a locked bucket.
* Argo CD and git history: what was deployed, by whom, when.
* Container images are immutable and digest-pinned, so record the digests that were
  running.
* Disk snapshot of an affected node before any cleanup.

## 3. Eradicate and recover

* Fix via PR, then build → sign → promote. Never patch a running container.
* Restore data from Cloud SQL point-in-time recovery if integrity is in doubt.

## 4. Notify

Follow the organisation's plan (card brands, acquirer, regulators, customers) within the
contractual and legal deadlines.
