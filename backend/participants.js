const { fail } = require('./workflow');
async function participant(conn, id, user) {
  const [[issue]] = await conn.query(
    `SELECT i.id,i.reporter_id,i.assigned_to,i.status,i.due_at,i.escalation_level,d.original_due_at,
    EXISTS(SELECT 1 FROM upvotes WHERE issue_id=i.id AND user_id=?) AS supporting
    FROM issues i LEFT JOIN issue_deadlines d ON d.issue_id=i.id WHERE i.id=?`,
    [user.id, id],
  );
  if (!issue) fail(404, 'Case not found');
  if (
    user.role !== 'admin' &&
    user.id !== issue.assigned_to &&
    user.id !== issue.reporter_id &&
    !issue.supporting
  )
    fail(403, 'Access is limited to case participants');
  return issue;
}
module.exports = participant;
