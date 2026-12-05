const express = require('express');
const db = require('../db');
const { requireAuth,requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(require('./routing'));

router.use(require('./reports'));
const OPEN = `('reported','assigned','in_progress','reopened')`;

const PRIORITY_SQL = `
  c.severity * 10
  + COALESCE(uv.n, 0) * 5
  + LEAST(TIMESTAMPDIFF(HOUR, i.created_at, NOW()) / 12, 20)
  + i.escalation_level * 15`;

// Officer queue, most urgent first (admin sees all open issues)
router.get('/assigned', requireAuth, requireRole('officer', 'senior', 'admin'), async (req, res) => {
  try {
    const mineOnly = req.user.role !== 'admin';
    const [rows] = await db.query(
      `SELECT i.id, i.assigned_to, i.description, i.status, i.latitude, i.longitude, i.due_at,
              i.escalation_level, c.name AS category, c.severity,
              COALESCE(uv.n, 0) AS upvotes,
              ROUND(${PRIORITY_SQL}, 1) AS priority,
              (i.due_at < NOW()) AS overdue
       FROM issues i
       JOIN categories c ON c.id = i.category_id
       LEFT JOIN (SELECT issue_id, COUNT(*) AS n FROM upvotes GROUP BY issue_id) uv
              ON uv.issue_id = i.id
       WHERE i.status IN ${OPEN} ${mineOnly ? 'AND i.assigned_to = ?' : ''}
       ORDER BY priority DESC, i.due_at ASC`,
      mineOnly ? [req.user.id] : []
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

router.use(require('./repairs'));
module.exports = router;
