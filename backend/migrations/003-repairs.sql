CREATE TABLE IF NOT EXISTS before_photos (
 id INT AUTO_INCREMENT PRIMARY KEY, issue_id INT NOT NULL, resident_id INT NOT NULL, image MEDIUMBLOB NOT NULL,
 UNIQUE KEY unique_witness(issue_id,resident_id), FOREIGN KEY(issue_id) REFERENCES issues(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS repair_attempts (
 id INT AUTO_INCREMENT PRIMARY KEY, issue_id INT NOT NULL, source_event INT UNIQUE,
 work_note VARCHAR(255) NOT NULL, field_reason VARCHAR(255), image MEDIUMBLOB,
 repaired_at DATETIME NOT NULL, decision ENUM('confirmed','reopened'), reason VARCHAR(255), decided_at DATETIME,
 INDEX case_history(issue_id,repaired_at), FOREIGN KEY(issue_id) REFERENCES issues(id) ON DELETE CASCADE
);
INSERT IGNORE INTO repair_attempts(issue_id,source_event,work_note,field_reason,repaired_at,decision,decided_at)
SELECT i.id,e.id,'Repair recorded before verification was introduced','Historical case without photo evidence',
 e.created_at,IF(next_event.id IS NULL,NULL,'reopened'),next_event.created_at
 FROM issue_updates e JOIN issues i ON i.id=e.issue_id
 LEFT JOIN issue_updates next_event ON next_event.id=(
  SELECT MIN(n.id) FROM issue_updates n WHERE n.issue_id=e.issue_id AND n.id>e.id
    AND n.old_status='resolved' AND n.new_status='reopened')
 WHERE e.new_status='resolved' AND COALESCE(e.old_status,'')<>'resolved'
 ORDER BY e.id;
INSERT INTO repair_attempts(issue_id,work_note,field_reason,repaired_at)
SELECT i.id,'Historical resolution','Historical case without photo evidence',COALESCE(i.resolved_at,i.created_at)
FROM issues i WHERE i.status='resolved' AND NOT EXISTS(SELECT 1 FROM repair_attempts a WHERE a.issue_id=i.id);
