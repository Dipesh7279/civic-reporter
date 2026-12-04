# Civic Issue Reporter release evidence

**Panel demo — hold the hosted upgrade.** The local browser rehearsal passed. The inspected public Vercel bundle contains the Render API URL and lacks the upgraded nearby-case choice. The Render health endpoint answered HTTP 200 and allowed the exact public Vercel origin. It reported three wards and supplied no release identifier. GitHub records a successful Vercel build for 03d511d. The current alias-to-commit mapping and Render deployment commit still require provider access.

**Resident pilot — hold.** The isolated hosted migration, full hosted walkthrough, performance measurements, staff credentials, recovery exercise and alert delivery to a responsible person remain open.

## Release candidate

Local branch `release/verified-repairs`, application, SQL and tests at `334af00`. The branch includes the previously untracked migrations, API routes, frontend components and browser driver. Existing scratch files `frontend/App.jsx` and `SHORTLIST_MASTER_PROMPT.txt` remain outside the release. The application was tested on Windows, Node 24.14.0 and local MySQL 8. CI and both project root directories pin the same Node version. Actual Render runtime and the GitHub-hosted CI run are pending.

| Evidence | Result |
| --- | --- |
| Local release build and lint | Passed. Vite warns about the 886 kB minified primary bundle. |
| Local MySQL integration suite | 21/21 passed. This includes rate limits, production configuration and failure status codes for database and escalation errors. |
| Local synthetic migration backfill | 1 existing case before and after. Both migration passes produced 1 historical repair and 1 matching original deadline. |
| Local Edge walkthrough | Both residents signed back in, shared one repair history and kept a second nearby lamp separate. An unrelated account received HTTP 403 on the linked private evidence. The reporter reopened the first attempt and confirmed the second. Admin routed the clinic case and the senior officer resolved it. |
| Local reconciliation | 5 synthetic cases after the exercise. SQL and the dashboard agreed on 2 confirmed, 2 reopened and 2 awaiting feedback. |
| Local pilot-query fixtures | 1 additional resident supported 2 cases. The single initially unassigned case waited 59 seconds before assignment. Zero remained waiting. No fully observed weekly cohort existed. |
| Historical local results | Previous release had 14 passing tests and preserved 2,404 of 2,404 local cases. |
| Hosted Aiven, read-only | A MySQL session using the configured CA, certificate verification and hostname verification negotiated TLS_AES_256_GCM_SHA384. The account showed no database matching the staging naming patterns checked. Render-to-Aiven runtime verification is still pending. |
| Staging / pilot | No authorized staging URLs or isolated Aiven target identified. Latency percentiles, hosted walkthrough, migration figures and real pilot outcomes remain unmeasured. |

The walkthrough used the runtime code at e202718. Subsequent changes added monitoring tests, corrected a setup command and validated pilot SQL on deterministic fixtures. At 334af00 all 21 tests passed. A four-attempt historical fixture produced one confirmation within seven days (25%). Two assigned cases with delays of 10 and 30 seconds produced a 20-second median and a separate third case still waiting. Public endpoints inspected were `https://civic-reporter-puce.vercel.app` and `https://civic-reporter-ipb5.onrender.com/health`.

## Hosted verification and recovery

1. Identify an existing isolated Aiven service or database, a Render staging service and a Vercel preview. Confirm the staging branch and candidate SHA on both host dashboards. Set Vercel's build-time `VITE_API_URL` to the exact HTTPS staging API ending in `/api`. Set Render's `FRONTEND_URL` to the exact preview origin and supply the MySQL credentials, trusted Aiven CA and distinct random `JWT_SECRET` and `JOB_KEY` of at least 32 characters. Confirm the trusted proxy hop count for that ingress. For real users, provision individual staff with `node provision-staff.js` using the STAFF_* environment variables in that script. Keep the shared synthetic login flag off.
2. For synthetic rehearsal, set `STAGING_DB_HOST` equal to the approved staging host, `STAGING_NEW_DATABASE` to a fresh `civic_demo_...` name and `PUBLIC_SYNTHETIC_DEMO=true`. With staging credentials and CA loaded, run `node demo.js <fresh-name>` in backend. It creates a fresh schema, validates historical deadline and repair backfills across two runs, and seeds the actors and cases. Configure the staging API to use that schema. For an authorized restored backup, first record row counts and deadlines, run `node migrate.js` twice on the isolated copy, compare results and check opened cases. Leave the backup outside the release.
3. On the preview check `/release.json` against the expected full SHA. Check Render `/health` for the same SHA and Node version. Check that the active Aiven client connection negotiated TLS and that a wrong CA or hostname is rejected. Execute `node demo/walkthrough.mjs` in frontend with `DEMO_URL` and `STAGING_FRONTEND_ORIGIN` set to the preview origin and `STAGING_API_URL` set to the staging API. Reconcile counts directly with `SELECT decision,COUNT(*) FROM repair_attempts GROUP BY decision`.
4. Run `node benchmark.mjs` in backend using that same staging API and the synthetic account password in `STAGING_DEMO_PASSWORD`. Defaults are 30 warmed requests per endpoint, concurrency 3 and 960 seconds of client idle before each endpoint's first request. It outputs dataset size, first-request result, successful-request median/p95 and error counts for the officer queue and six dashboard endpoints. Other monitors can keep Render awake during client idle. Record actual sleep state separately.
5. Test the health and job monitor against staging with separate secrets and a notification recipient. Verify both a failed workflow and receipt of a notification. The local injected-failure tests cover HTTP signaling only. Keep production and staging workflow targets distinct.
6. If rehearsal fails, stop staging writes, preserve logs and the failed copy, point staging back to its previous database and deployment pair, then verify health and a known safe record. For a future live release, schedule writes around the backup and restore cutover, record the recovery point, restore to a separate database, reconcile post-backup writes, and validate before switching traffic. Live database changes, production deployment and paid infrastructure require approval.

For pilot reporting run `backend/pilot-metrics.sql` against authorized real pilot data. Weekly confirmation is measured at seven days per attempt. Dispatch delay uses intake snapshots starting at this release. The denominator and waiting count are returned alongside the median.

- Built and locally verified a civic repair workflow with 21 passing MySQL integration tests and a browser rehearsal that reconciled six synthetic repair attempts across five cases.
