const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));   // every route below is admin-only

const OPEN = `('reported','assigned','in_progress','reopened')`;
// Average resolution time in minutes (NULL if nothing resolved)
const AVG_MIN = `AVG(CASE WHEN i.status = 'resolved'
                          THEN TIMESTAMPDIFF(MINUTE, i.created_at, i.resolved_at) END)`;
// 1 when the issue took longer than its ORIGINAL deadline (open issues use "now")
const BREACHED = `(COALESCE(i.resolved_at, NOW()) > COALESCE((SELECT original_due_at FROM issue_deadlines WHERE issue_id=i.id), DATE_ADD(i.created_at, INTERVAL c.sla_hours HOUR)))`;

function run(sql) {
  return async (req, res) => {
    try {
      const [rows] = await db.query(sql);
      res.json(rows);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Server error' });
    }
  };
}

// 1. Overall numbers
router.get('/summary', async (req, res) => {
  try {
    const [[s]] = await db.query(
      `SELECT COUNT(*) AS total_issues,
              SUM(i.status IN ${OPEN}) AS open_issues,
              SUM(i.status = 'resolved') AS resolved_issues,
              ROUND(${AVG_MIN} / 60, 1) AS avg_resolution_hours,
              ROUND(100 * SUM(${BREACHED}) / COUNT(*), 1) AS sla_breach_pct
       FROM issues i JOIN categories c ON c.id = i.category_id`
    );
    const [[u]] = await db.query('SELECT COUNT(*) AS merged_duplicates FROM upvotes u JOIN issues i ON i.id=u.issue_id WHERE u.user_id<>i.reporter_id');
    const reports = Number(s.total_issues) + Number(u.merged_duplicates);
    res.json({
      ...s,
      merged_duplicates: u.merged_duplicates,
      duplicate_share_pct: reports ? Math.round((1000 * u.merged_duplicates) / reports) / 10 : 0
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// 2. Ward comparison, ranked by speed (RANK window function)
router.get('/wards', run(
  `SELECT w.name AS ward,
          COUNT(*) AS total_issues,
          SUM(i.status = 'resolved') AS resolved,
          ROUND(${AVG_MIN} / 60, 1) AS avg_resolution_hours,
          ROUND(100 * SUM(${BREACHED}) / COUNT(*), 1) AS sla_breach_pct,
          RANK() OVER (ORDER BY (${AVG_MIN}) IS NULL, ${AVG_MIN}) AS speed_rank
   FROM issues i
   JOIN wards w ON w.id = i.ward_id
   JOIN categories c ON c.id = i.category_id
   GROUP BY w.id, w.name
   ORDER BY speed_rank`
));

// 3. Hotspots: roughly 100 m grid cells with the most reports (issues + merged duplicates)
router.get('/hotspots', run(
  `SELECT ROUND(i.latitude, 3) AS lat, ROUND(i.longitude, 3) AS lng,
          c.name AS category,
          COUNT(*) AS issues,
          COALESCE(SUM(uv.n), 0) AS merged_duplicates,
          COUNT(*) + COALESCE(SUM(uv.n), 0) AS total_reports
   FROM issues i
   JOIN categories c ON c.id = i.category_id
   LEFT JOIN (SELECT issue_id, COUNT(*) AS n FROM upvotes GROUP BY issue_id) uv
          ON uv.issue_id = i.id
   GROUP BY ROUND(i.latitude, 3), ROUND(i.longitude, 3), c.id, c.name
   ORDER BY total_reports DESC
   LIMIT 10`
));

// 4. Officer performance, ranked by speed
router.get('/officers', run(
  `SELECT u.id, u.name, w.name AS ward, c.name AS category,
          COUNT(i.id) AS assigned_total,
          SUM(i.status = 'resolved') AS resolved,
          SUM(i.status IN ${OPEN} AND i.due_at < NOW()) AS overdue_now,
          ROUND(${AVG_MIN} / 60, 1) AS avg_resolution_hours,
          RANK() OVER (ORDER BY (${AVG_MIN}) IS NULL, ${AVG_MIN}) AS speed_rank
   FROM users u
   JOIN wards w ON w.id = u.ward_id
   JOIN categories c ON c.id = u.category_id
   LEFT JOIN issues i ON i.assigned_to = u.id
   WHERE u.role = 'officer'
   GROUP BY u.id, u.name, w.name, c.name
   ORDER BY speed_rank, u.id
   LIMIT 20`
));

// 5. Weekly trend with change vs previous week (LAG) and running total
router.get('/trend', run(
  `WITH weekly AS (
     SELECT DATE_SUB(DATE(created_at), INTERVAL WEEKDAY(created_at) DAY) AS week_start,
            COUNT(*) AS reports
     FROM issues
     GROUP BY DATE_SUB(DATE(created_at), INTERVAL WEEKDAY(created_at) DAY)
   )
   SELECT week_start, reports,
          reports - LAG(reports) OVER (ORDER BY week_start) AS change_vs_prev_week,
          SUM(reports) OVER (ORDER BY week_start) AS running_total
   FROM weekly
   ORDER BY week_start`
));

router.get('/impact',require('../workflow').endpoint(async (req,res)=>res.json(await require('../impact')())));

module.exports = router;