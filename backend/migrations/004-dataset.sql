CREATE TABLE IF NOT EXISTS dataset_info (
 id TINYINT PRIMARY KEY, label VARCHAR(80) NOT NULL
);
INSERT IGNORE INTO dataset_info(id,label)
SELECT 1,'Includes synthetic demonstration data' WHERE EXISTS (
 SELECT 1 FROM issues i JOIN users u ON u.id=i.reporter_id
 WHERE i.description='SEED data' AND u.email LIKE 'seed%@civic.test'
);
