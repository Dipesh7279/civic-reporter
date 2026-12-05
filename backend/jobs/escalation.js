const db = require('../db');

const LEVELS = [
  { name: 'officer', role: 'officer' },
  { name: 'senior officer', role: 'senior' },
  { name: 'admin', role: 'admin' }
];
const MAX_LEVEL = 2;
const OPEN = `('reported','assigned','in_progress','reopened')`;

async function escalateIssue(issueId) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Lock this issue row and re-check it is still overdue
    const [rows] = await conn.query(
      `SELECT i.id, i.status, i.escalation_level, c.sla_hours
       FROM issues i JOIN categories c ON c.id = i.category_id
       WHERE i.id = ? AND i.status IN ${OPEN}
         AND i.due_at < NOW() AND i.escalation_level < ?
       FOR UPDATE OF i`,
      [issueId, MAX_LEVEL]
    );
    if (!rows.length) { await conn.rollback(); return false; }

    const issue = rows[0];
    const from = issue.escalation_level;
    const to = from + 1;

    const [targets] = await conn.query(
      'SELECT id FROM users WHERE role = ? ORDER BY id LIMIT 1',
      [LEVELS[to].role]
    );
    if (!targets.length) {
      throw Error('Missing escalation assignee for case '+issue.id);
    }

    // The UNIQUE (issue_id, to_level) key makes a duplicate escalation fail here
    await conn.query(
      'INSERT INTO escalations (issue_id, from_level, to_level) VALUES (?,?,?)',
      [issue.id, from, to]
    );

    await conn.query(
      `UPDATE issues
       SET escalation_level = ?, assigned_to = ?, status = IF(status='reported','assigned',status),
           due_at = DATE_ADD(NOW(), INTERVAL ? HOUR)
       WHERE id = ?`,
      [to, targets[0].id, issue.sla_hours, issue.id]
    );

    await conn.query(
      `INSERT INTO issue_updates (issue_id, actor_id, old_status, new_status, note)
       VALUES (?, NULL, ?, ?, ?)`,
      [issue.id, issue.status, issue.status === 'reported' ? 'assigned' : issue.status, `Escalated to ${LEVELS[to].name} (SLA missed)`]
    );

    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') return false; // someone else already escalated it
    throw err;
  } finally {
    conn.release();
  }
}

async function runEscalation() {
  const [due] = await db.query(
    `SELECT id FROM issues
     WHERE status IN ${OPEN} AND due_at < NOW() AND escalation_level < ?
     ORDER BY due_at LIMIT 200`,
    [MAX_LEVEL]
  );

  let errors = 0;
  let count = 0;
  for (const { id } of due) {
    try {
      if (await escalateIssue(id)) count++;
    } catch (err) {
      errors++;
      console.error('Escalation failed for issue', id, err.message);
    }
  }
  if (errors) throw Error(errors+' escalation(s) failed');
  if (count) console.log(`Escalated ${count} issue(s)`);
  return count;
}

module.exports = { runEscalation };