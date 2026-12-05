const router = require('express').Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { endpoint, transaction, fail } = require('../workflow');

async function candidates(conn, issue) {
  const [officers] = await conn.query(
    "SELECT id,name,role FROM users WHERE role='officer' AND ward_id=? AND category_id=? ORDER BY name,id",
    [issue.ward_id, issue.category_id],
  );
  if (officers.length) return officers;
  const [seniors] = await conn.query("SELECT id,name,role FROM users WHERE role='senior' ORDER BY name,id");
  return seniors;
}
const admin = [requireAuth, requireRole('admin')];
router.get(
  '/unassigned',
  ...admin,
  endpoint(async (req, res) => {
    const [rows] = await db.query(`SELECT i.id,i.description,i.ward_id,i.category_id,w.name AS ward,
    c.name AS category,i.due_at,TIMESTAMPDIFF(MINUTE,i.created_at,NOW()) AS age_minutes
    FROM issues i JOIN wards w ON w.id=i.ward_id JOIN categories c ON c.id=i.category_id
    WHERE i.assigned_to IS NULL AND i.status<>'resolved' ORDER BY i.due_at,i.id`);
    for (const row of rows) {
      row.candidates = await candidates(db, row);
      row.reason = row.candidates.some((c) => c.role === 'officer')
        ? 'Matching officer available for dispatch'
        : 'No officer covers this ward and category';
    }
    res.json(rows);
  }),
);

router.post(
  '/:id/assign',
  ...admin,
  endpoint(async (req, res) => {
    const result = await transaction(async (conn) => {
      const [[issue]] = await conn.query('SELECT * FROM issues WHERE id=? FOR UPDATE', [req.params.id]);
      if (!issue) fail(404, 'Case not found');
      if (issue.assigned_to || issue.status === 'resolved')
        fail(409, 'Case already routed. Refresh the queue.');
      const status = issue.status === 'reported' ? 'assigned' : issue.status;
      const target = (await candidates(conn, issue)).find((u) => u.id === Number(req.body.assignee_id));
      if (!target) fail(400, 'Select an eligible assignee');
      const reason = String(req.body.reason || '')
        .trim()
        .slice(0, 160);
      if (target.role === 'senior' && !reason) fail(400, 'Explain the senior fallback');
      await conn.query(
        'UPDATE issues SET assigned_to=?,status=?,escalation_level=GREATEST(escalation_level,?) WHERE id=?',
        [target.id, status, target.role === 'senior' ? 1 : 0, issue.id],
      );
      await conn.query(
        `INSERT INTO issue_updates(issue_id,actor_id,old_status,new_status,note)
      VALUES (?,?,?,?,?)`,
        [issue.id, req.user.id, issue.status, status, `Assigned to staff #${target.id}. ${reason}`],
      );
      return { id: issue.id, status, assigned_to: target.id };
    });
    res.json(result);
  }),
);
module.exports = router;
