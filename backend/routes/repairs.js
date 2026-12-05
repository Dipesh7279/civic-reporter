const router = require('express').Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { transaction, endpoint, fail } = require('../workflow');
const receipts = require('../receipts');
const participant = require('../participants');
const { sanitize } = require('../photos');

function note(value, label, required = false) {
  if (value != null && typeof value !== 'string') fail(400, label + ' must be text');
  const result = (value || '').trim();
  if (result.length > 255 || (required && !result)) fail(400, 'Enter ' + label + ' (1–255 characters)');
  return result || null;
}

router.patch(
  '/:id/status',
  requireAuth,
  requireRole('officer', 'senior', 'admin'),
  require('../rate-limits').photo,
  endpoint(async (req, res) => {
    const body = req.body || {};
    const { status } = body;
    if (!['in_progress', 'resolved'].includes(status)) fail(400, 'Unknown status');
    const key = receipts.key(body);
    const action = `case-${req.params.id}-${status}`;
    const internal = note(body.note, 'internal note');
    const work = status === 'resolved' ? note(body.work_note, 'a public repair note', true) : null;
    const photo = status === 'resolved' ? await sanitize(body.after_photo) : null;
    const fallback =
      status === 'resolved' && !photo
        ? note(body.field_reason, 'a reason for text-only evidence', true)
        : null;
    const result = await transaction(async (conn) => {
      const [[issue]] = await conn.query('SELECT id,status,assigned_to FROM issues WHERE id=? FOR UPDATE', [
        req.params.id,
      ]);
      if (!issue) fail(404, 'Case not found');
      if (issue.assigned_to !== req.user.id) fail(403, 'Only the assigned staff member can update work');
      const prior = await receipts.replay(conn, req.user.id, key, action);
      if (prior) return prior;
      const allowed =
        status === 'resolved'
          ? issue.status === 'in_progress'
          : ['assigned', 'reopened'].includes(issue.status);
      if (!allowed) fail(409, `Cannot move from ${issue.status} to ${status}`);
      await conn.query("UPDATE issues SET status=?, resolved_at=IF(?='resolved',NOW(),NULL) WHERE id=?", [
        status,
        status,
        issue.id,
      ]);
      const [event] = await conn.query(
        'INSERT INTO issue_updates(issue_id,actor_id,old_status,new_status,note) VALUES(?,?,?,?,?)',
        [issue.id, req.user.id, issue.status, status, internal],
      );
      let attemptId = null;
      if (status === 'resolved') {
        const [attempt] = await conn.query(
          `INSERT INTO repair_attempts(issue_id,source_event,work_note,field_reason,image,repaired_at)
        VALUES(?,?,?,?,?,NOW())`,
          [issue.id, event.insertId, work, fallback, photo],
        );
        attemptId = attempt.insertId;
      }
      return receipts.record(conn, req.user.id, key, action, 200, {
        id: issue.id,
        status,
        attempt_id: attemptId,
      });
    });
    res.status(result.status).json(result.body);
  }),
);

async function feedback(req, res) {
  const body = req.body || {};
  const decision = req.path.endsWith('/reopen') ? 'reopened' : body.decision;
  if (!['confirmed', 'reopened'].includes(decision) || !Number.isInteger(body.attempt_id))
    fail(400, 'Select a repair attempt and feedback');
  const reason = note(body.reason ?? body.note, 'a reopening reason', decision === 'reopened');
  const result = await transaction(async (conn) => {
    const [[issue]] = await conn.query(
      `SELECT i.*,c.sla_hours FROM issues i JOIN categories c ON c.id=i.category_id
      WHERE i.id=? FOR UPDATE OF i`,
      [req.params.id],
    );
    if (!issue) fail(404, 'Case not found');
    if (issue.reporter_id !== req.user.id) fail(403, 'Only the original reporter can give repair feedback');
    const [[attempt]] = await conn.query(
      `SELECT id,decision,reason,repaired_at>=DATE_SUB(NOW(),INTERVAL 7 DAY) AS in_window
      FROM repair_attempts WHERE issue_id=? AND id=?`,
      [issue.id, body.attempt_id],
    );
    if (!attempt) fail(404, 'Repair attempt not found');
    if (attempt.decision === decision && (decision === 'confirmed' || attempt.reason === reason))
      return { decision, attempt_id: attempt.id };
    const [[latest]] = await conn.query(
      'SELECT id FROM repair_attempts WHERE issue_id=? ORDER BY repaired_at DESC,id DESC LIMIT 1',
      [issue.id],
    );
    if (attempt.decision || issue.status !== 'resolved' || latest.id !== attempt.id)
      fail(409, 'This repair is no longer awaiting your feedback');
    if (decision === 'reopened' && !attempt.in_window) fail(409, 'The seven-day reopen window has passed');
    await conn.query('UPDATE repair_attempts SET decision=?,reason=?,decided_at=NOW() WHERE id=?', [
      decision,
      reason,
      attempt.id,
    ]);
    if (decision === 'reopened') {
      await conn.query(
        "UPDATE issues SET status='reopened',resolved_at=NULL,due_at=DATE_ADD(NOW(), INTERVAL ? HOUR) WHERE id=?",
        [issue.sla_hours, issue.id],
      );
      await conn.query(
        "INSERT INTO issue_updates(issue_id,actor_id,old_status,new_status,note) VALUES(?,?,'resolved','reopened',?)",
        [issue.id, req.user.id, reason],
      );
    }
    return { decision, attempt_id: attempt.id };
  });
  res.json(result);
}
router.post('/:id/feedback', requireAuth, endpoint(feedback));
router.post('/:id/reopen', requireAuth, endpoint(feedback));

router.get(
  '/:id/timeline',
  requireAuth,
  endpoint(async (req, res) => {
    const issue = await participant(db, req.params.id, req.user);
    const [timeline] = await db.query(
      `SELECT old_status,new_status,(actor_id IS NULL AND note LIKE 'Escalated to %') AS escalated,IF(?,NULL,note) AS note,created_at
    FROM issue_updates WHERE issue_id=? ORDER BY id`,
      [req.user.role === 'citizen', issue.id],
    );
    const [repairs] = await db.query(
      `SELECT id,work_note,field_reason,image IS NOT NULL AS has_photo,repaired_at,decision,reason,decided_at,
    repaired_at>=DATE_SUB(NOW(),INTERVAL 7 DAY) AS in_window FROM repair_attempts WHERE issue_id=? ORDER BY repaired_at,id`,
      [issue.id],
    );
    const [before] = await db.query('SELECT id FROM before_photos WHERE issue_id=? ORDER BY id', [issue.id]);
    res.json({ issue, timeline, repairs, before });
  }),
);

router.get(
  '/:id/photos/:kind/:photoId',
  requireAuth,
  endpoint(async (req, res) => {
    await participant(db, req.params.id, req.user);
    const table = { before: 'before_photos', after: 'repair_attempts' }[req.params.kind];
    if (!['before_photos', 'repair_attempts'].includes(table)) fail(404, 'Unknown photo');
    const [[photo]] = await db.query('SELECT image FROM ' + table + ' WHERE id=? AND issue_id=?', [
      req.params.photoId,
      req.params.id,
    ]);
    if (!photo?.image) fail(404, 'Photo unavailable');
    res
      .set({
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(photo.image);
  }),
);
module.exports = router;
