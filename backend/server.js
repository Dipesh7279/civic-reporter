const express = require('express');
const cors = require('cors');
const db = require('./db');
const { runEscalation } = require('./jobs/escalation');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/', (req, res) => res.send('Civic API is running'));

app.get('/health', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT COUNT(*) AS wards FROM wards');
    res.json({ ok: true, wards: rows[0].wards });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      ok: false,
      error: err.message,
      debug: {
        host: process.env.DB_HOST,
        port: process.env.DB_PORT,
        caLength: (process.env.DB_CA || '').length,
        caFileSet: Boolean(process.env.DB_CA_FILE),
        node: process.version,
      },
    });
  }
});

app.get('/api/meta', async (req, res) => {
  try {
    const [wards] = await db.query('SELECT id, name FROM wards ORDER BY id');
    const [categories] = await db.query('SELECT id, name, sla_hours FROM categories ORDER BY id');
    res.json({ wards, categories });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/issues', require('./routes/issues'));
app.use('/api/analytics', require('./routes/analytics'));

// Called by a GitHub Actions schedule (keeps the free server awake and runs escalation)
app.post('/api/jobs/escalate', async (req, res) => {
  const key = req.headers['x-job-key'];
  if (!process.env.JOB_KEY || key !== process.env.JOB_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const escalated = await runEscalation();
    res.json({ ok: true, escalated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false });
  }
});

if (require.main === module) {
  const cron = require('node-cron');

  let escalationRunning = false;
  cron.schedule('* * * * *', async () => {
    if (escalationRunning) return;
    escalationRunning = true;
    try { await runEscalation(); }
    catch (err) { console.error(err); }
    finally { escalationRunning = false; }
  });

  app.listen(process.env.PORT || 5001, () => console.log('Civic API running'));
}

module.exports = app;