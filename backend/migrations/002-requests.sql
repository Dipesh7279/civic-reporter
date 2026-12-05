CREATE TABLE IF NOT EXISTS request_receipts (
  actor_id INT NOT NULL, request_id VARCHAR(64) NOT NULL, action VARCHAR(80) NOT NULL,
  result JSON NOT NULL, http_status SMALLINT NOT NULL,
  PRIMARY KEY(actor_id,request_id)
);
