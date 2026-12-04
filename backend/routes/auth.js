const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db');

const router = express.Router();

router.post('/register', require('../rate-limits').register, async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email and password are required' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const [r] = await db.query(
      'INSERT INTO users (name, email, password_hash) VALUES (?,?,?)',
      [name, email, hash]
    );
    res.status(201).json({ id: r.insertId, name, email, role: 'citizen' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Email already registered' });
    }
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/login', require('../rate-limits').login, async (req, res) => {
  const { email, password } = req.body;
  try {
    const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    const user = rows[0];
    const ok = user && await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });

    if(process.env.NODE_ENV==='production' && /@(demo|civic)\.test$/i.test(user.email) &&
      !(process.env.PUBLIC_SYNTHETIC_DEMO==='true' && /^civic_demo_/.test(process.env.DB_NAME))) {
      return res.status(403).json({error:'Synthetic accounts require a dedicated demo database'});
    }
    const token = jwt.sign(
      { id: user.id, role: user.role, ward_id: user.ward_id, category_id: user.category_id },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.json({ token, user: { id: user.id, name: user.name, role: user.role } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;