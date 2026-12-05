# Civic Issue Reporter

Residents can follow the same streetlight repair, see the work recorded by an officer, and reopen a repair that failed. When two nearby lights are broken, residents can keep the reports separate. Each repair attempt keeps its own history.

The React frontend runs on Vercel, the Express API on Render, and MySQL on Aiven. The API assigns work by ward and category. Supervisors can route unassigned cases, inspect repeat failures, and review confirmation counts.

## Run and verify locally

Follow the [demo guide](DEMO.md) for setup, synthetic accounts, and the three-minute walkthrough. The [release report](RELEASE.md) records the local build, lint, 22 passing MySQL integration tests, and outstanding hosted checks.

## Upgrade the existing deployment

Use the existing projects and database. The URLs below assume the original domains are still in use.

1. From this repository, push the candidate with `git push -u origin release/verified-repairs`. Open a pull request into the production branch and check CI. If merging triggers deployment, keep the PR open until the database and service settings are ready.
2. Configure the existing Render service with root `backend`, Node `24.14.0`, build `npm ci`, and start `npm start`. Set `NODE_ENV=production`, `FRONTEND_URL=https://civic-reporter-puce.vercel.app`, and your Aiven settings for `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and `DB_CA` (full CA certificate). Supply distinct random values of at least 32 characters each for `JWT_SECRET` and `JOB_KEY`. Keep existing valid secrets. Leave `PUBLIC_SYNTHETIC_DEMO` unset.
3. Configure the existing Vercel project with root `frontend`, build `npm run build`, output `dist`, and Production environment variable `VITE_API_URL=https://civic-reporter-ipb5.onrender.com/api`. In GitHub Actions, set the `API_URL` secret to the Render origin without `/api` and `JOB_KEY` to the Render job key.
4. Rehearse the migration on an isolated database copy using the [verification and recovery steps](RELEASE.md#hosted-verification-and-recovery). For production cutover, pause writes including scheduled escalation, take a recoverable backup, and record the issue count and a known case. From the release checkout, in `backend` with the intended Aiven settings explicitly loaded, run `npm ci` followed by `node migrate.js`. Verify the issue count and historical case before proceeding. Use the demo initializer only on fresh synthetic databases.
5. Merge the PR and deploy the merged commit on Render, then Vercel. If both auto-deploy, keep writes paused until both are ready. Check that Render `/health` returns `ok: true` and that its commit matches both the deployed Git SHA and Vercel `/release.json`. Sign in, check the historical case and staff queue, then resume writes and scheduled escalation. If verification fails, keep writes paused and follow the recovery procedure in the release report.
