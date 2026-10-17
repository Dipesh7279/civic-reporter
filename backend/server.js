const express = require('express');
const cors = require('cors');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', async (req, res) => {
  const [rows] = await db.query('SELECT COUNT(*) AS wards FROM wards');
  res.json({ ok: true, wards: rows[0].wards });
});
app.use('/api/auth', require('./routes/auth'));

app.use('/api/issues', require('./routes/issues'));

app.use('/api/analytics', require('./routes/analytics'));

if (require.main === module) {
  const cron = require('node-cron');
  const { runEscalation } = require('./jobs/escalation');

  let escalationRunning = false;
  cron.schedule('* * * * *', async () => {
    if (escalationRunning) return;
    escalationRunning = true;
    try { await runEscalation(); }
    catch (err) { console.error(err); }
    finally { escalationRunning = false; }
  });

  app.listen(5001, () => console.log('Civic API on http://localhost:5001'));
}

module.exports = app;