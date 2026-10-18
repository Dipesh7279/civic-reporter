const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const port = Number(process.env.DB_PORT || 3306);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('DB_PORT must be a valid TCP port number.');
}

let ssl;
if (process.env.DB_CA) {
  // Hosted (Render): certificate text stored in an environment variable
  ssl = { ca: process.env.DB_CA.replace(/\\n/g, '\n') };
} else if (process.env.DB_CA_FILE) {
  // Local: certificate stored as a file
  const ca = fs.readFileSync(path.resolve(__dirname, process.env.DB_CA_FILE));
  if (ca.length === 0) {
    throw new Error('DB_CA_FILE must point to a non-empty CA certificate file.');
  }
  ssl = { ca };
}


console.log('DB connect settings:', {
  host: process.env.DB_HOST,
  port,
  sslEnabled: Boolean(ssl),
  node: process.version,
});

// On Render, a missing certificate is the most likely cause of the "offset" error
if (process.env.RENDER && !ssl) {
  throw new Error('DB_CA is missing or empty on Render. Set it to the full ca.pem text.');
}

module.exports = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  port,
  ...(ssl && { ssl })
};