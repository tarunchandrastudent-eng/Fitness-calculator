# FitCalc load test and capacity report

**Date:** 2026-12-18
**Question answered:** how does one FitCalc process behave when 200 users log in at the same moment, and what happens to normal browsing during that burst?

## Method

- Isolated FitCalc instance per test (own port, own SQLite DB, fake AI/food providers) with the **real** scrypt password hashing (N=131072, r=8, p=1) and the **real** router, rate limiters and static cache. The live site's database and Gemini quota were never touched.
- 200 distinct accounts per test, seeded directly into the database with one shared `hashPassword('loadtest-password-1')` hash so seeding did not distort timings. Each login still performs a full scrypt verification.
- Every synthetic user sends its own `X-Forwarded-For` IP (with `TRUST_PROXY=true`) so the per-IP limiters treat them as separate real visitors.
- Node 24 on Windows, localhost loopback, one process. Client scripts used keep-alive HTTP with a simultaneous start gate.
- Four test agents prepared in parallel, but timed runs were serialized through a lock directory so they did not compete for CPU. Some wall-time variance remains from other processes on the machine and is called out below.

## 1. 200 simultaneous logins (the headline test)

Three independent runs, 200 distinct accounts each, all 200 requests fired at once:

| Run | Success | Wall time | p50 | p95 | p99 | Max | Throughput | Peak RSS | CPU |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 200/200 | 15.89 s | 8.66 s | 15.19 s | 15.75 s | 15.86 s | 12.59/s | 579 MB | 61.7 s |
| 2 | 200/200 | 15.37 s | 7.38 s | 14.48 s | 15.20 s | 15.36 s | 13.02/s | 579 MB | 60.8 s |
| 3 | 200/200 | 20.06 s | 8.58 s | 18.86 s | 19.95 s | 20.05 s | 9.97/s | 575 MB | 69.7 s |
| Curve test (c=200) | 200/200 | 17.26 s | 8.67 s | 16.45 s | 17.12 s | 17.25 s | 11.59/s | 581 MB | — |

- **Result: all 200 users log in successfully.** Nobody is rejected or errored (0 × 5xx, 0 socket errors).
- Median wall time: **~16–17 s**; single-login baseline 281–354 ms.
- Idle RSS is ~60 MB; peak during the burst is **~575–590 MB**, falling back to ~70–78 MB after the queue drains.

## 2. Login capacity curve (single process)

| Concurrent logins | Wall | req/s | p50 | p95 | p99 | Max | Success | Peak RSS |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 0.31 s | 3.20 | 312 ms | 312 ms | 312 ms | 312 ms | 1/1 | ~188 MB |
| 5 | 0.70 s | 7.17 | 390 ms | 696 ms | 696 ms | 696 ms | 5/5 | 573 MB |
| 10 | 1.35 s | 7.42 | 930 ms | 1.35 s | 1.35 s | 1.35 s | 10/10 | 573 MB |
| 25 | 2.57 s | 9.74 | 1.57 s | 2.34 s | 2.56 s | 2.56 s | 25/25 | 572 MB |
| 50 | 4.38 s | 11.43 | 2.34 s | 4.17 s | 4.37 s | 4.37 s | 50/50 | 573 MB |
| 100 | 8.37 s | **11.94** | 4.25 s | 8.04 s | 8.35 s | 8.37 s | 100/100 | 575 MB |
| 200 | 17.26 s | 11.59 | 8.67 s | 16.45 s | 17.12 s | 17.25 s | 200/200 | 581 MB |

Sustained stream (20 workers × 6 sequential keep-alive logins): **120/120 in 11.77 s = 10.20 logins/s**, p50 1.73 s, p95 2.46 s, peak RSS 581 MB.

### What the numbers mean

- One scrypt hash costs **~0.28 s CPU and ~128 MiB RAM**. Node's default libuv threadpool has 4 threads, so the ideal ceiling is `4 / 0.281 ≈ 14.2 logins/s`; the measured ceiling is **~11.9/s** burst and **~10.2/s** sustained.
- Extra concurrency beyond 4 does not add parallelism — it queues. p50 grows roughly linearly from 1.57 s at 25 concurrent logins to 8.67 s at 200; memory stays flat at ~573 MB once 4 hashes run together (+128 MB per active hash, confirmed at c=1..4 with 25 ms sampling).
- SQLite and the network contribute almost nothing at this load; CPU in the hashing pool is the whole cost.
- **Rule of thumb per process:** 200 simultaneous logins complete in ~16–17 s; ~11–12 logins/s peak; ~600–720 logins/minute sustained; plan **≥ 1 GB RAM** headroom per instance for the 4×128 MiB scrypt peak. A 512 MB container will OOM under a login burst.

## 3. Browsing while 200 users log in (real bug found and fixed)

A 10-worker mixed browsing loop (HTML, CSS, JS, manifest, `/api/health`, `/api/ready`, `/api/auth/me`) ran before, during and after a 200-login storm.

| Phase | Before fix | After fix |
|---|---|---|
| Baseline | 872 req/s, p50 7.9 ms, p99 40.9 ms | 2,942 req/s, p50 3.2 ms, p99 10.7 ms |
| During 200-login storm | **0 completions for 17–30 s**, 10 client timeouts, max 30,050 ms | **2,465 req/s**, p50 3.5 ms, p95 9.7 ms, p99 15.9 ms, max 97.4 ms, **0 timeouts, 0 errors** (49,292 requests in 20 s) |
| Recovery | p99 12.7 ms | p99 11.1 ms |

- **Root cause:** `src/http/static.mjs` called async `fs.stat()` per request, which uses the same 4-thread libuv pool that scrypt fills. Every asset request queued behind the password hashes.
- **Fix:** static files are now validated and served synchronously from an in-memory cache (`statSync` is ~7.5 µs on this machine) — no threadpool use on the asset path, and disk edits are still picked up immediately. The login storm itself is unchanged (still queued behind scrypt, ~17.6 s wall, p99 17.5 s, peak RSS 590 MB).
- After the fix, per-path maximum latency during the storm: `/` 97 ms, `/style.css` 26 ms, `/script.js` 66 ms, `/manifest.json` 90 ms, `/api/health` 55 ms, `/api/ready` 58 ms, `/api/auth/me` 35 ms.

## 4. Auth limits under a 200-request burst

| Scenario | Statuses | Wall | Notes |
|---|---|---|---|
| 200 valid logins, **same IP** (office/NAT) | 30 × 200, **170 × 429** | 2.1 s | Per-IP auth limit is 30 per 15 min for login+register; every 429 carried `retry-after: 900`. No 500s, no cookies on 429. |
| 200 wrong-password logins, same email + same IP | 5 × 401, **195 × 429** | 0.5 s | Per email+IP limit 5/15 min; only 5 scrypt checks ran. |
| 200 wrong-password logins, one email, **200 distinct IPs** | **200 × 401** | 16.9 s (~11.8/s) | No global per-email cap: 5 guesses per IP per 15 min → 1,000 guesses/15 min with 200 IPs; bounded by scrypt throughput (~12/s). |
| 200 simultaneous valid registrations, 200 IPs | 200 × 201 | 19.8 s (~10.1/s) | Peak RSS 591 MB. |
| 5 simultaneous duplicate registrations, same email | 1 × 201, 4 × 409 | 0.7 s | Unique-email constraint holds under a race. |
| Fresh IP valid login after same-IP lockout | 1 × 200 | 0.31 s | Lockout does not leak across IPs. |

No error response leaked a password, hash or token; only successful logins/registrations set cookies.

## 5. Residual limits and recommendations

1. **Size the instance for the scrypt peak.** ≥ 1 GB RAM per process. To cut memory per process to ~300 MB, cap concurrent hashes at 2 (halves peak RSS and halves throughput to ~6 logins/s).
2. **Raise or make configurable the per-IP auth ceiling** if many real users share one NAT (office/campus): 30 auth actions per 15 minutes blocked 170 of 200 valid logins from one IP. Alternatives: proxy-level per-account rate limiting, or rely on per-email+IP limits plus CAPTCHA after repeated failures.
3. **Decide on a global per-email failure cap** (e.g. 50 failed logins per 15 min per email) to blunt distributed guessing with many IPs. Trade-off: it re-opens a bounded lockout nuisance for a targeted account.
4. **Scale out for > ~12 logins/s:** run 2–4 stateless instances behind the TLS proxy and move sessions and rate-limit buckets to Postgres/Redis (documented in `docs/DEPLOYMENT.md`). The 4-thread scrypt queue is per process, so extra instances add throughput roughly linearly.
5. **Proxy rate limiting** for `/api/auth/*` and `/api/*` remains recommended defence in depth; in-memory limits reset on restart and are per process.
6. **Static serving is now threadpool-free**; keep the synchronous-cache design if you add more assets (avoid per-request `fs.promises` work in the hot path).

## 6. Not verified / caveats

- Single Windows machine, localhost loopback, headless clients: no real network RTT, TLS handshake, CDN or mobile radio. Absolute milliseconds will differ on production hardware.
- Login tests used in-memory SQLite and mock AI/food providers; provider latency (Gemini/USDA/Open Food Facts) is not included, and none of these tests consumed paid API quota.
- One storm run took 20–33 s instead of ~16 s while other agents were active on the same host (CPU contention); the clean runs and the curve test agree on ~16–17 s.
- Not tested: multi-hour soak/heap growth, `UV_THREADPOOL_SIZE` tuning, multi-instance deployment, lockout expiry after the 15-minute window, HTTP/2 or keep-alive exhaustion at thousands of connections, and WebSocket/streaming (none exists).
- Static cache memory holds one copy (plus br/gzip variants) of each asset per process; with the current ~150 KB of assets this is negligible, but revisit if large media are added.
