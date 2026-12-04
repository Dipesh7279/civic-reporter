const sharp = require('sharp');
const { fail } = require('./workflow');
const MAX_BYTES = 2 * 1024 * 1024;

async function sanitize(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > Math.ceil(MAX_BYTES / 3) * 4 + 64)
    fail(413, 'Photo exceeds 2 MiB');
  const matched = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!matched) fail(400, 'Choose a JPEG or PNG photo');
  const bytes = Buffer.from(matched[2], 'base64');
  if (bytes.length > MAX_BYTES) fail(413, 'Photo exceeds 2 MiB');
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, failOn: 'warning' });
    const meta = await image.metadata();
    if (meta.format !== matched[1] || (meta.pages || 1) > 1) throw Error('Unexpected image');
    // Encoding a new JPEG drops source EXIF, GPS, original names and profiles.
    return await image
      .rotate()
      .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    fail(400, 'Photo must be a readable JPEG or PNG up to 16 megapixels');
  }
}

async function saveBefore(conn, id, user, image) {
  if (image)
    await conn.query('INSERT IGNORE INTO before_photos(issue_id,resident_id,image) VALUES (?,?,?)', [
      id,
      user,
      image,
    ]);
}
module.exports = { sanitize, saveBefore };
