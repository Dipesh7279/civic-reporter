# Civic Issue Reporter

Citizens report local problems (potholes, garbage, water leaks). The system merges duplicate
reports by location, assigns each issue to the right officer, and escalates anything not fixed
before its deadline.

**Live demo:** <your Vercel URL>
**API:** <your Render URL>/health
> The API runs on a free tier and sleeps when idle, so the first load can take about a minute.

## Demo accounts
| Role | Email | Password |
|---|---|---|
| Citizen | register your own | |
| Officer | officer.w1.c1@civic.test | officer123 |
| Admin | admin@civic.test | officer123 |

## Key features
- **Duplicate detection:** a new report within 50 m of an open issue of the same category becomes an upvote (bounding-box filter, then distance formula in SQL)
- **Auto-assignment:** the least-loaded officer for the ward and category
- **SLA escalation:** officer, then senior, then admin; every issue escalates to a level exactly once
- **Priority score** computed live in SQL from severity, upvotes, age, and escalation level
- **Officer actions** with a validated status flow, and citizen reopen within 7 days
- **Admin analytics** using window functions: ward ranking, hotspots, officer performance, weekly trend

## Architecture
React (Vercel) -> Express API (Render) -> MySQL (Aiven)
GitHub Actions calls a protected endpoint every 10 minutes to run escalation.

<insert diagram image>

## Database
<insert ER diagram image>

## Engineering notes
- Escalation is idempotent: a row lock with re-check, plus a UNIQUE key on (issue_id, to_level)
- Booking-style writes use transactions, so an issue and its history row are saved together
- Integration tests (Jest, Supertest) cover duplicate detection and concurrent escalation runs
- Known limitations: free-tier cold starts; analytics use simulated data

## Run locally
1. Create the databases by running `backend/schema.sql`
2. Copy `.env.example` to `.env` and fill in your values
3. `cd backend && npm install && node seed-officers.js && npm start`
4. `cd frontend && npm install && npm run dev`

## Tests
`cd backend && npm test`

## Screenshots
<report map, officer queue, admin dashboard>
