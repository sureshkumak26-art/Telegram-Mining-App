# 10,000 Daily Active Users Capacity Plan

This plan targets 10,000 daily active users (DAU), not 10,000 simultaneous connections. DAU alone is not enough to size infrastructure: session length, taps per session, request batching, and peak-hour concentration must be measured before capacity can be certified.

## Compatibility rules

The following remain authoritative and must not be moved into client-side state or a cache:
- Telegram initData signature verification.
- Mining balance, tap count, energy, and five-hour reset.
- The 0.008 point reward per accepted tap.
- Referral and task reward credits.
- ETH wallet balances, deposit verification, and withdrawal review.
- Admin authorization and all ledger writes.

Every balance-changing operation must continue to be committed transactionally in PostgreSQL. Never cache a balance as the source of truth.

## Changes in this branch

- PostgreSQL pool size is configurable with DATABASE_POOL_MAX (default 10, maximum 50) rather than being hard-coded.
- DATABASE_CONNECTION_TIMEOUT_MS is configurable (default 10 seconds).
- Added indexes for dashboard user ordering, referral lookups, referral reward history, task-claim history, and user withdrawal history. Index creation is idempotent.
- Express trusts one reverse-proxy hop so rate limiting can use the visitor IP forwarded by the Render edge instead of grouping every visitor under the proxy IP.
- Existing tap batching, transaction boundaries, Telegram authentication, and lazy-loaded wallet/admin code are preserved.

## Deployment requirements before public 10K-DAU launch

1. Do not use sleeping/free web instances for the production API. Cold starts are incompatible with a reliable sub-2-second first load.
2. Use an always-on API service and a PostgreSQL plan sized for the measured peak write rate and storage growth. The current Render free service/database configuration is not a verified 10K-DAU production configuration.
3. Use the database provider's supported connection pooler where appropriate. Set DATABASE_POOL_MAX per API instance so:
   API instance count × DATABASE_POOL_MAX + other clients <= database connection budget.
   Reserve connections for migrations, administration, monitoring, and failover. Do not raise the pool maximum blindly.
4. For more than one API instance, move express-rate-limit to a shared Redis store. Its current in-memory store is per process and does not coordinate counters across replicas. Configure Redis with persistence/availability appropriate to the rate-limit policy.
5. Move slow or retryable blockchain polling, notifications, and other non-interactive work to a durable background queue. Keep the tap and balance response path synchronous and transactional.
6. Keep the frontend on a CDN/static host. The ETH wallet and admin dashboard must remain lazy-loaded; do not bundle wallet provider code into the first-screen JavaScript.
7. Add monitoring for API p50/p95/p99 latency, 4xx/5xx rate, event-loop lag, memory/CPU, PostgreSQL active/idle connections, pool wait time, slow queries, locks, disk growth, and queue depth.

## Load-test acceptance criteria

Run tests against a staging database with synthetic Telegram accounts and valid, freshly signed initData. Never load-test production balances or use one Telegram account for every virtual user.

Suggested staged test:
- 100 virtual users for 5 minutes.
- 500 virtual users for 10 minutes.
- 1,000 virtual users for 15 minutes.
- Increase toward the observed peak concurrency calculated from real DAU/session analytics.
- Include app launch/profile sync, realistic tap batches, referral/task reads, and a smaller wallet/admin workload.

Suggested initial acceptance gates:
- No duplicate or lost mining credits.
- No negative energy or balance.
- No duplicate referral/task rewards.
- API 5xx rate below 0.5% during the steady-state test.
- p95 profile and tap API latency below 500 ms at the target peak load.
- No sustained pool exhaustion, lock pile-up, or unbounded queue growth.
- Mini App first-screen load measured on a real mid-range Android device, with a separate cold-start and warm-start result.

The under-2-second frontend goal must be measured independently from API cold-start latency. Do not claim 10K-DAU readiness until the full staging test passes and the measured peak workload is documented.

## Rollout and rollback

Deploy this branch to staging first. Confirm the database migration completes, run typecheck/build, exercise mining/referrals/tasks/wallet/admin end-to-end, then load-test. Promote only after acceptance gates pass. The changes in this branch are additive/configurable; rollback by redeploying the previous branch build. Do not drop tables, reset balances, or delete user data.
