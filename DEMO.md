# Civic Issue Reporter demo

Two neighbors can follow one streetlight repair. The assigned officer records what changed, and the original reporter can confirm the repair or explain why the light is still broken. The dashboard counts each repair attempt separately.

## Run locally on Windows

Use PowerShell from the civic-reporter directory. Install MySQL 8 and Node 24.14.0. The walkthrough uses installed Microsoft Edge by default. Chrome also works with `$env:BROWSER_CHANNEL='chrome'`.

1. Configure `backend/.env`. Reuse the local settings you already have. For a new installation, the following are the required settings. Replace the example password and signing secret with local values. The database user needs permission to create the dedicated local demo and test databases.

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_local_mysql_user
DB_PASSWORD=your_local_mysql_password
DB_NAME=civic_db
JWT_SECRET=your_random_local_signing_secret
```

2. Install dependencies and create a fresh synthetic dataset. The demo initializer creates the base schema, applies all migrations and seeds cases using the API. Choose a new name for each rehearsal. It exits if the database already exists.

```powershell
Push-Location backend
npm.cmd ci
node demo.js civic_demo_panel01
Pop-Location
Push-Location frontend
npm.cmd ci
Pop-Location
```

3. In the first terminal, start the API. In the second, start the web app. Open `http://localhost:5173`.

```powershell
# Terminal 1, from civic-reporter
Set-Location backend
$env:DB_NAME='civic_demo_panel01'
$env:FRONTEND_URL='http://localhost:5173'
$env:HOST='127.0.0.1'
$env:PORT='5001'
npm.cmd start
```

```powershell
# Terminal 2, from civic-reporter
Set-Location frontend
$env:VITE_API_URL='http://localhost:5001/api'
npm.cmd run dev -- --host localhost --port 5173 --strictPort
```

Each demo account uses the synthetic password `CivicDemo123`. Sign into separate browser profiles for simultaneous roles.

| Role | Account |
| --- | --- |
| Original reporter | asha@demo.test |
| Neighbor | ravi@demo.test |
| Ward A streetlight officer | officer@demo.test |
| Senior fallback | senior@demo.test |
| Administrator | admin@demo.test |

## Upgrade an existing database

From a fresh terminal, confirm that `DB_NAME` in `backend/.env` selects the intended application database. Take your usual database backup before migration. Run the following from the project root and restart the API.

```powershell
Set-Location backend
npm.cmd ci
node migrate.js
```

The numbered SQL files under `backend/migrations` run in order. They preserve existing reports and supporters, store original deadlines, repair previously reported cases that already had an owner, and backfill historical closures. Historical cases with limited records display text-only history. A recorded resolution starts as awaiting feedback unless there is a later reopening. Previously escalated deadlines without an original snapshot use the creation time and category service interval as an estimate. New reports snapshot the actual initial deadline. The migration can be rerun.

## Three-minute panel walkthrough

Before starting the clock, sign in the four primary roles and open the report form for both residents. Use Ward A and Streetlight. Choose the same map point near the map's initial center for both reports. Have a small synthetic lamp image available for upload. The initializer also provides a completed example with synthetic before and after images at the library gate.

| Time | Action and evidence |
| --- | --- |
| 0:00–0:35 | Asha reports “East bench lamp is dark.” Ravi reports the same location, reviews the matching description and chooses **Same problem**. Both open the case under **My issues**. Point out the shared case number and original deadline. |
| 0:35–1:05 | In the officer queue, start the single work item. Enter “Replaced bulb,” select the after photo and record the repair. Ravi refreshes the case to see the evidence. Asha has the feedback controls. |
| 1:05–1:45 | Asha chooses **Still broken** with “Flickers after sunset.” The officer refreshes the queue, starts the reopened case and records a second repair. For a field crew without a camera, select **Use text-only evidence**, enter the work note and explain the missing photo. |
| 1:45–2:15 | Asha opens the second repair and chooses **Fixed**. Ravi refreshes and shows both attempts. The first remains reopened and the second shows resident confirmation. |
| 2:15–2:45 | Refresh the admin dashboard. Point to the supporter count, attempt outcomes and the older library-gate case linked to a later report. The repeat-failure panel supplies dates and case IDs for an inspection decision. |
| 2:45–3:00 | Open **All open issues**. Show the seeded clinic case, its age, deadline and missing coverage. Select the senior and enter a routing reason. The browser walkthrough below also starts and resolves it. |

## Repeat the checks

The MySQL suite creates a uniquely named local test schema and removes it after the run. The walkthrough writes to a fresh seeded dataset. Run it before changing that dataset manually, or start the API with a new demo database.

```powershell
# From civic-reporter, in a third terminal
Push-Location backend
npm.cmd test
Pop-Location
Push-Location frontend
$env:VITE_API_URL='http://localhost:5001/api'
npm.cmd run lint
npm.cmd run build
$env:DEMO_URL='http://localhost:5173'
node demo/walkthrough.mjs
Pop-Location
```

### Historical local demo results

The table records the original local demo. The later release candidate at `c45f060` passed 22 of 22 local MySQL integration tests. See the [release evidence](RELEASE.md) for the tested commits, synthetic walkthrough counts, and outstanding hosted checks.

| Check | Baseline | Upgraded workflow |
| --- | --- | --- |
| Frontend build | Passed | Passed |
| Frontend lint | 5 errors | Passed |
| Local MySQL integration suite | 6 passed | 14 passed |
| Fresh synthetic dataset | — | 3 cases, 1 additional resident supporting a case, and 3 repair attempts: 1 confirmed, 1 reopened, 1 awaiting feedback |
| Edge walkthrough | — | Two neighbors followed one case after sign-in, a separate lamp inside the radius remained distinct, the original reporter confirmed the second attempt, and the senior resolved a staffing-gap case. Final counts were 2 confirmed, 2 reopened and 2 awaiting feedback. |
| Existing local database | 2,404 cases | 2,404 cases preserved, 2,404 deadline snapshots and 1,705 historical repair attempts |

The checks ran on Windows with Node 24.14.0 and local MySQL 8. At the time of the original demo the backend declared Node 20.x. A clean working-tree copy was used for repeatable dependency checks because OneDrive sometimes stalled while reading installed packages.

### Interpretation and limits

Confirmation records the reporter's observation at the time feedback was given. Silence stays awaiting feedback. The seven-day reopening window runs from the individual repair attempt. Older cases may lack physical evidence or a recoverable original deadline. A repeat-failure flag links same-category cases within 50 metres after a recorded closure. Nearby assets can produce ambiguous matches. A supervisor can use the dates, location and case histories to decide whether to inspect. The panel displays up to 50 recent distinct case pairs.

Private case photos are re-encoded as JPEG on the server with source metadata removed. Uploads accept JPEG and PNG up to 2 MiB and 16 megapixels. Photos live in MySQL for this demo. External OpenStreetMap tiles require connectivity. Local credentials, generated photos and measured counts are synthetic. The frontend build reports a bundle-size warning.

For a municipal pilot, measure the share of repair attempts receiving resident feedback within seven days and the share of unassigned cases routed within one working day. Establish local targets after collecting a baseline. The demo results above measure software behavior.
