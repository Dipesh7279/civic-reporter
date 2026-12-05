const express = require('express');
const cors = require('cors');
const db = require('./db');
const { runEscalation } = require('./jobs/escalation');

require('./public-config')(process.env);
const app = express();
if (process.env.RENDER) app.set('trust proxy',1);
const configuredFrontendOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

if (configuredFrontendOrigins.length === 0) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set FRONTEND_URL to the deployed frontend origin.');
  }
  configuredFrontendOrigins.push('http://localhost:5173');
}

const allowedOrigins = configuredFrontendOrigins.map(origin => {
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error('FRONTEND_URL must contain comma-separated HTTP(S) origins.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('FRONTEND_URL must contain comma-separated HTTP(S) origins.');
  }
  return parsed.origin;
});

app.use(cors({ origin: allowedOrigins }));
app.use(express.json({limit:'3mb'}));

app.get('/', (req, res) => res.send('Civic API is running'));

app.get('/health', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT COUNT(*) AS wards FROM wards');
    res.json({ ok: true, wards: rows[0].wards, commit: process.env.RENDER_GIT_COMMIT || null, node: process.versions.node });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false });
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

  app.listen(process.env.PORT || 5001, process.env.HOST, () => console.log('Civic API running'));
}

module.exports = app;