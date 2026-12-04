const router = require('express').Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { transaction, endpoint, fail } = require('../workflow');
const { sanitize, saveBefore } = require('../photos');
const receipts = require('../receipts');

async function nearby(conn, category, lat, lng) {
  const dy = 0.00046; // Conservative latitude bound. Longitude wraps at the date line.
  const [rows] = await conn.query(
    `SELECT id,description,status,latitude,longitude,due_at,
    ROUND(ST_Distance_Sphere(POINT(IF(longitude=-180,180,longitude),latitude),POINT(?,?))) AS distance_m
    FROM issues WHERE category_id=? AND status IN ('reported','assigned','in_progress','reopened')
    AND latitude BETWEEN ? AND ?
    AND ST_Distance_Sphere(POINT(IF(longitude=-180,180,longitude),latitude),POINT(?,?))<=50
    ORDER BY distance_m,id`,
    [lng === -180 ? 180 : lng, lat, category, lat - dy, lat + dy, lng === -180 ? 180 : lng, lat],
  );
  return rows;
}

router.post(
  '/',
  requireAuth,
  requireRole('citizen'),
  require('../rate-limits').photo,
  endpoint(async (req, res) => {
    const body = req.body || {};
    const { category_id, ward_id, description = '', latitude: lat, longitude: lng, choice } = body;
    if (
      !Number.isInteger(category_id) ||
      !Number.isInteger(ward_id) ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      lng < -180 ||
      lng > 180
    )
      fail(400, 'Choose a category, ward and valid location');
    if (choice != null && !['same', 'different'].includes(choice)) fail(400, 'Invalid nearby case choice');
    if (typeof description !== 'string' || description.length > 2000)
      fail(400, 'Use a description of up to 2000 characters');
    const key = receipts.key(body);
    const image = await sanitize(body.before_photo);
    const result = await transaction(async (conn) => {
      const [[category]] = await conn.query('SELECT sla_hours FROM categories WHERE id=? FOR UPDATE', [
        category_id,
      ]);
      if (!category) fail(400, 'Unknown category');
      const prior = await receipts.replay(conn, req.user.id, key, 'report');
      if (prior) return prior;
      const [[ward]] = await conn.query('SELECT id FROM wards WHERE id=?', [ward_id]);
      if (!ward) fail(400, 'Unknown ward');
      const matches = await nearby(conn, category_id, lat, lng);
      if (choice === 'same') {
        const match = matches.find((m) => m.id === body.candidate_id);
        if (!match)
          return {
            status: 409,
            body: { error: 'That case is no longer available. Review nearby cases again.', matches },
          };
        const [[current]] = await conn.query('SELECT reporter_id,status FROM issues WHERE id=? FOR UPDATE', [
          match.id,
        ]);
        if (current.status === 'resolved') fail(409, 'Case already resolved. Check nearby cases again.');
        let added = 0;
        if (current.reporter_id !== req.user.id) {
          const [support] = await conn.query('INSERT IGNORE INTO upvotes(issue_id,user_id) VALUES (?,?)', [
            match.id,
            req.user.id,
          ]);
          added = support.affectedRows;
        }
        await saveBefore(conn, match.id, req.user.id, image);
        return receipts.record(conn, req.user.id, key, 'report', 200, {
          duplicate: true,
          merged_into: match.id,
          distance_m: match.distance_m,
          already_upvoted: !added,
        });
      }
      if (matches.length && choice !== 'different')
        return { status: 409, body: { error: 'Choose how to report this location', matches } };
      const [created] = await conn.query(
        `INSERT INTO issues(reporter_id,category_id,ward_id,description,latitude,longitude,due_at)
      VALUES(?,?,?,?,?,?,DATE_ADD(NOW(), INTERVAL ? HOUR))`,
        [req.user.id, category_id, ward_id, description, lat, lng, category.sla_hours],
      );
      const id = created.insertId;
      await saveBefore(conn, id, req.user.id, image);
      await conn.query('INSERT INTO issue_deadlines SELECT id,due_at FROM issues WHERE id=?', [id]);
      await conn.query(
        "INSERT INTO issue_updates(issue_id,actor_id,new_status,note) VALUES(?,?,'reported','Issue reported')",
        [id, req.user.id],
      );
      const [[officer]] = await conn.query(
        `SELECT u.id FROM users u LEFT JOIN issues i ON i.assigned_to=u.id
      AND i.status IN ('assigned','in_progress','reopened') WHERE u.role='officer' AND u.ward_id=? AND u.category_id=?
      GROUP BY u.id ORDER BY COUNT(i.id),u.id LIMIT 1`,
        [ward_id, category_id],
      );
      await conn.query('INSERT INTO case_intake VALUES (?,?)',[id,!officer]);
      if (officer) {
        await conn.query("UPDATE issues SET assigned_to=?,status='assigned' WHERE id=?", [officer.id, id]);
        await conn.query(
          "INSERT INTO issue_updates(issue_id,old_status,new_status,note) VALUES(?,'reported','assigned','Auto-assigned to officer')",
          [id],
        );
      }
      const [[issue]] = await conn.query('SELECT * FROM issues WHERE id=?', [id]);
      return receipts.record(conn, req.user.id, key, 'report', 201, issue);
    });
    res.status(result.status).json(result.body);
  }),
);

router.get(
  '/mine',
  requireAuth,
  endpoint(async (req, res) => {
    const [cases] = await db.query(
      `SELECT i.id,i.status,i.description,i.due_at,i.created_at,i.escalation_level,i.resolved_at,
    d.original_due_at,c.name AS category,IF(i.reporter_id=?,'reporter','supporter') AS relationship
    FROM issues i JOIN categories c ON c.id=i.category_id LEFT JOIN issue_deadlines d ON d.issue_id=i.id
    WHERE i.reporter_id=? OR EXISTS (SELECT 1 FROM upvotes WHERE issue_id=i.id AND user_id=?) ORDER BY i.created_at DESC,i.id DESC`,
      [req.user.id, req.user.id, req.user.id],
    );
    res.json(cases);
  }),
);
module.exports = router;
