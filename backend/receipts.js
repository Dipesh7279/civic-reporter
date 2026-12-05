const { fail } = require('./workflow');
function key(body) {
  const value = body.request_id;
  if (value != null && (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{8,64}$/.test(value)))
    fail(400, 'Invalid request ID');
  return value || null;
}
// Call after locking the category (new report) or case (status update).
async function replay(conn, user, id, action) {
  if (!id) return null;
  const [[row]] = await conn.query('SELECT * FROM request_receipts WHERE actor_id=? AND request_id=?', [
    user,
    id,
  ]);
  if (!row) return null;
  if (row.action !== action) fail(409, 'Request ID already used for another action');
  return { status: row.http_status, body: row.result };
}
async function record(conn, user, id, action, status, body) {
  if (id)
    await conn.query('INSERT INTO request_receipts VALUES (?,?,?,?,?)', [
      user,
      id,
      action,
      JSON.stringify(body),
      status,
    ]);
  return { status, body };
}
module.exports = { key, replay, record };
