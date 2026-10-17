const express = require('express');
const db = require('../db');
const { requireAuth,requireRole } = require('../middleware/auth');

const router = express.Router();

// Citizen reports an issue
router.post('/', requireAuth, async (req, res) => {
  const { category_id, ward_id, description, latitude, longitude } = req.body;

  if (!category_id || !ward_id || latitude == null || longitude == null) {
    return res.status(400).json({ error: 'category_id, ward_id, latitude and longitude are required' });
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return res.status(400).json({ error: 'Invalid coordinates' });
  }

  const conn = await db.getConnection();
  try {
    const [cats] = await conn.query('SELECT sla_hours FROM categories WHERE id = ?', [category_id]);
    if (!cats.length) return res.status(400).json({ error: 'Unknown category' });

    await conn.beginTransaction();
        // --- Duplicate detection ---
    const lat = Number(latitude);
    const lng = Number(longitude);
    const dLat = 50 / 111320;                                  // 50 m in degrees of latitude
    const dLng = 50 / (111320 * Math.cos(lat * Math.PI / 180)); // 50 m in degrees of longitude

    const [dups] = await conn.query(
      `SELECT id,
              6371000 * ACOS(LEAST(1,
                COS(RADIANS(?)) * COS(RADIANS(latitude)) * COS(RADIANS(longitude) - RADIANS(?))
                + SIN(RADIANS(?)) * SIN(RADIANS(latitude))
              )) AS distance_m
       FROM issues
       WHERE category_id = ?
         AND status IN ('reported','assigned','in_progress','reopened')
         AND latitude  BETWEEN ? AND ?
         AND longitude BETWEEN ? AND ?
       HAVING distance_m <= 50
       ORDER BY distance_m ASC
       LIMIT 1`,
      [lat, lng, lat, category_id, lat - dLat, lat + dLat, lng - dLng, lng + dLng]
    );

    if (dups.length) {
      const [u] = await conn.query(
        'INSERT IGNORE INTO upvotes (issue_id, user_id) VALUES (?,?)',
        [dups[0].id, req.user.id]
      );
      await conn.commit();
      return res.status(200).json({
        duplicate: true,
        merged_into: dups[0].id,
        distance_m: Math.round(dups[0].distance_m),
        already_upvoted: u.affectedRows === 0
      });
    }

    const [r] = await conn.query(
      `INSERT INTO issues
         (reporter_id, category_id, ward_id, description, latitude, longitude, due_at)
       VALUES (?,?,?,?,?,?, DATE_ADD(NOW(), INTERVAL ? HOUR))`,
      [req.user.id, category_id, ward_id, description || null, latitude, longitude, cats[0].sla_hours]
    );

    await conn.query(
      `INSERT INTO issue_updates (issue_id, actor_id, old_status, new_status, note)
       VALUES (?,?,NULL,'reported','Issue reported')`,
      [r.insertId, req.user.id]
    );

        // --- Auto-assignment ---
    const [officers] = await conn.query(
      `SELECT u.id
       FROM users u
       LEFT JOIN issues i
         ON i.assigned_to = u.id AND i.status IN ('assigned','in_progress','reopened')
       WHERE u.role = 'officer' AND u.ward_id = ? AND u.category_id = ?
       GROUP BY u.id
       ORDER BY COUNT(i.id) ASC, u.id ASC
       LIMIT 1`,
      [ward_id, category_id]
    );

    if (officers.length) {
      await conn.query(
        `UPDATE issues SET assigned_to = ?, status = 'assigned' WHERE id = ?`,
        [officers[0].id, r.insertId]
      );
      await conn.query(
        `INSERT INTO issue_updates (issue_id, actor_id, old_status, new_status, note)
         VALUES (?, NULL, 'reported', 'assigned', 'Auto-assigned to officer')`,
        [r.insertId]
      );
    }

    await conn.commit();

    const [rows] = await conn.query('SELECT * FROM issues WHERE id = ?', [r.insertId]);
    res.status(201).json(rows[0]);
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    conn.release();
  }
});

// My reported issues
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT i.*, c.name AS category
       FROM issues i JOIN categories c ON c.id = i.category_id
       WHERE i.reporter_id = ? ORDER BY i.created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});


const OPEN = `('reported','assigned','in_progress','reopened')`;

// Allowed status moves (anything else is rejected)
const TRANSITIONS = {
  assigned: ['in_progress'],
  reopened: ['in_progress'],
  in_progress: ['resolved']
};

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
      `SELECT i.id, i.description, i.status, i.latitude, i.longitude, i.due_at,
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

// Officer updates status
router.patch('/:id/status', requireAuth, requireRole('officer', 'senior', 'admin'), async (req, res) => {
  const issueId = Number(req.params.id);
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const { status } = body;
  if (body.note != null && typeof body.note !== 'string') {
    return res.status(400).json({ error: 'note must be a string' });
  }
  const note = (body.note || '').slice(0, 255) || null;

  if (!Number.isInteger(issueId)) return res.status(400).json({ error: 'Invalid issue id' });
  if (!['in_progress', 'resolved'].includes(status)) {
    return res.status(400).json({ error: "status must be 'in_progress' or 'resolved'" });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      'SELECT id, status, assigned_to FROM issues WHERE id = ? FOR UPDATE', [issueId]
    );
    if (!rows.length) { await conn.rollback(); return res.status(404).json({ error: 'Issue not found' }); }
    const issue = rows[0];

    if (req.user.role !== 'admin' && issue.assigned_to !== req.user.id) {
      await conn.rollback();
      return res.status(403).json({ error: 'This issue is not assigned to you' });
    }
    if (!(TRANSITIONS[issue.status] || []).includes(status)) {
      await conn.rollback();
      return res.status(409).json({ error: `Cannot move from ${issue.status} to ${status}` });
    }

    await conn.query(
      `UPDATE issues
       SET status = ?, resolved_at = IF(? = 'resolved', NOW(), NULL)
       WHERE id = ?`,
      [status, status, issueId]
    );
    await conn.query(
      `INSERT INTO issue_updates (issue_id, actor_id, old_status, new_status, note)
       VALUES (?,?,?,?,?)`,
      [issueId, req.user.id, issue.status, status, note]
    );

    await conn.commit();
    res.json({ id: issueId, status });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    conn.release();
  }
});

// Citizen reopens a resolved issue (within 7 days)
router.post('/:id/reopen', requireAuth, async (req, res) => {
  const issueId = Number(req.params.id);
  if (!Number.isInteger(issueId)) return res.status(400).json({ error: 'Invalid issue id' });
  const note = (req.body.note || 'Citizen reopened: problem not fixed').slice(0, 255);

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT i.id, i.status, i.reporter_id, c.sla_hours,
              (i.resolved_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)) AS in_window
       FROM issues i JOIN categories c ON c.id = i.category_id
       WHERE i.id = ? FOR UPDATE OF i`,
      [issueId]
    );
    if (!rows.length) { await conn.rollback(); return res.status(404).json({ error: 'Issue not found' }); }
    const issue = rows[0];

    if (issue.reporter_id !== req.user.id) {
      await conn.rollback();
      return res.status(403).json({ error: 'Only the reporter can reopen this issue' });
    }
    if (issue.status !== 'resolved') {
      await conn.rollback();
      return res.status(409).json({ error: 'Only resolved issues can be reopened' });
    }
    if (!issue.in_window) {
      await conn.rollback();
      return res.status(409).json({ error: 'Reopen window (7 days) has passed' });
    }

    await conn.query(
      `UPDATE issues
       SET status = 'reopened', resolved_at = NULL,
           due_at = DATE_ADD(NOW(), INTERVAL ? HOUR)
       WHERE id = ?`,
      [issue.sla_hours, issueId]
    );
    await conn.query(
      `INSERT INTO issue_updates (issue_id, actor_id, old_status, new_status, note)
       VALUES (?,?,'resolved','reopened',?)`,
      [issueId, req.user.id, note]
    );

    await conn.commit();
    res.json({ id: issueId, status: 'reopened' });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    conn.release();
  }
});

// Timeline (reporter or staff)
router.get('/:id/timeline', requireAuth, async (req, res) => {
  const issueId = Number(req.params.id);
  if (!Number.isInteger(issueId)) return res.status(400).json({ error: 'Invalid issue id' });
  try {
    const [issues] = await db.query(
      'SELECT id, reporter_id, status, due_at, escalation_level FROM issues WHERE id = ?', [issueId]
    );
    if (!issues.length) return res.status(404).json({ error: 'Issue not found' });
    if (req.user.role === 'citizen' && issues[0].reporter_id !== req.user.id) {
      return res.status(403).json({ error: 'Not allowed' });
    }
    const [timeline] = await db.query(
      `SELECT old_status, new_status, note, created_at
       FROM issue_updates WHERE issue_id = ? ORDER BY id`, [issueId]
    );
    res.json({ issue: issues[0], timeline });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;