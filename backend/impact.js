const db = require('./db');

async function impact() {
  const [[counts]] = await db.query(`SELECT COUNT(*) AS total,
    COUNT(CASE WHEN decision='confirmed' THEN 1 END) AS confirmed,
    COUNT(CASE WHEN decision='reopened' THEN 1 END) AS reopened,
    COUNT(CASE WHEN decision IS NULL THEN 1 END) AS awaiting FROM repair_attempts`);
  const [support] = await db.query(`SELECT i.id,i.description,COUNT(DISTINCT u.user_id) AS supporters
    FROM issues i LEFT JOIN upvotes u ON u.issue_id=i.id AND u.user_id<>i.reporter_id
    GROUP BY i.id ORDER BY supporters DESC,i.id`);
  // One row per pair of distinct cases. A newer issue must follow a documented closure.
  const [nearby] = await db.query(`SELECT older.id AS previous_id,newer.id AS case_id,c.name AS category,
    MAX(a.repaired_at) AS closed_at,newer.created_at AS reported_at,
    ROUND(ST_Distance_Sphere(POINT(IF(older.longitude=-180,180,older.longitude),older.latitude),POINT(IF(newer.longitude=-180,180,newer.longitude),newer.latitude))) AS metres
    FROM issues newer JOIN issues older ON older.id<>newer.id AND older.category_id=newer.category_id
      AND older.latitude BETWEEN newer.latitude-0.00046 AND newer.latitude+0.00046
    JOIN categories c ON c.id=newer.category_id
    JOIN repair_attempts a ON a.issue_id=older.id AND a.repaired_at<newer.created_at
    WHERE ST_Distance_Sphere(POINT(IF(older.longitude=-180,180,older.longitude),older.latitude),POINT(IF(newer.longitude=-180,180,newer.longitude),newer.latitude))<=50
    GROUP BY older.id,newer.id,c.name ORDER BY reported_at DESC,case_id DESC,previous_id LIMIT 50`);
  const [reopens] =
    await db.query(`SELECT issue_id,id AS attempt_id,repaired_at,decided_at FROM repair_attempts
    WHERE decision='reopened' ORDER BY decided_at DESC,id`);
  const [[dataset]] = await db.query('SELECT label FROM dataset_info WHERE id=1');
  return { counts, support, nearby, reopens, dataset: dataset?.label || null };
}
module.exports = impact;
