# Runbook: observability (Datadog + Zipkin)

## Where to look

| Question | Tool |
|---|---|
| Is the service up? Error rate, latency, saturation | Datadog: `bank.http_server_requests_seconds.*` by `uri`, `status`, `env` |
| Which call is slow, and where? | Zipkin: search `serviceName=bank-backend`, sort by duration |
| What did one request do? | Datadog logs: filter `@trace.id:<id>` (ECS JSON); open the same trace ID in Zipkin |
| DB connection pool exhaustion | Datadog: `bank.hikaricp_connections_pending`, `..._active` |
| JVM memory / GC | Datadog: `bank.jvm_memory_used_bytes`, `bank.jvm_gc_pause_seconds.*` |
| Pod restarts, OOM kills, scheduling | Datadog Kubernetes / orchestrator explorer |
| Attacks at the edge | Cloud Logging: `resource.type="http_load_balancer" jsonPayload.enforcedSecurityPolicy.outcome="DENY"` |

## Zipkin UI (internal only)

```bash
kubectl -n observability port-forward svc/zipkin 9411
open http://localhost:9411
```
Traces are sampled at 100 % in dev, 50 % in staging and 10 % in prod
(`TRACING_SAMPLING_PROBABILITY` in the overlay). Spans carry the HTTP method, the path
template and the status. Request bodies are never recorded.

## Recommended Datadog monitors (create per env, tag `env:<env>`)

| Monitor | Query (sketch) | Threshold |
|---|---|---|
| 5xx ratio | `sum:bank.http_server_requests_seconds.count{status:5*}.as_rate() / sum:bank.http_server_requests_seconds.count{*}.as_rate()` | > 2 % for 5 min |
| p95 latency | `p95:bank.http_server_requests_seconds{uri:/api/*}` | > 1 s for 10 min |
| Login failures | `sum:bank.http_server_requests_seconds.count{uri:/api/user/login,status:400}.as_rate()` | anomaly (credential stuffing) |
| 401/403 spike | `...{status:401 OR status:403}` | anomaly |
| Pod restarts | `kubernetes.containers.restarts{kube_namespace:bank}` | > 3 in 10 min |
| DB pool pending | `bank.hikaricp_connections_pending` | > 0 for 5 min |
| Argo CD out of sync / degraded | Kubernetes events or the Argo CD integration | any > 15 min |

Route prod alerts to on-call; dev/staging alerts go to Slack only.

## Logs

* Only containers that opt in with the `ad.datadoghq.com/<container>.logs` annotation
  are collected (`containerCollectAll: false`), so nothing unreviewed reaches Datadog.
* The backend never logs request bodies, query strings or headers (see
  `RequestHeaderInterceptor`).
* PCI DSS 10.5.1 needs 12 months of retention: configure a Datadog log archive (GCS) or
  a Cloud Logging bucket with ≥ 365 days.
