CREATE TABLE IF NOT EXISTS case_intake (
 issue_id INT PRIMARY KEY, initially_unassigned BOOLEAN NOT NULL,
 FOREIGN KEY(issue_id) REFERENCES issues(id) ON DELETE CASCADE
);
