CREATE TABLE IF NOT EXISTS issue_deadlines (
  issue_id INT PRIMARY KEY,
  original_due_at DATETIME NOT NULL,
  FOREIGN KEY(issue_id) REFERENCES issues(id) ON DELETE CASCADE
);
INSERT IGNORE INTO issue_deadlines
SELECT i.id, CASE WHEN i.due_at IS NOT NULL AND i.escalation_level=0 AND i.status<>'reopened'
  AND NOT EXISTS(SELECT 1 FROM issue_updates e WHERE e.issue_id=i.id AND e.new_status='reopened')
  THEN i.due_at ELSE DATE_ADD(i.created_at, INTERVAL c.sla_hours HOUR) END
FROM issues i JOIN categories c ON c.id=i.category_id;
UPDATE issues SET status='assigned' WHERE status='reported' AND assigned_to IS NOT NULL;
