-- Run in the database's configured time zone. Exclude synthetic databases from pilot reporting.
-- Fully observed Monday-Sunday cohorts. Outcomes show the state at each attempt's seven-day cutoff.
WITH attempts AS (
 SELECT DATE_SUB(DATE(repaired_at),INTERVAL WEEKDAY(repaired_at) DAY) AS week_start,
 CASE WHEN decided_at <= DATE_ADD(repaired_at,INTERVAL 7 DAY) THEN decision END AS outcome
 FROM repair_attempts
)
SELECT week_start, COUNT(*) AS attempts,COUNT(IF(outcome='confirmed',1,NULL)) AS confirmed,
 COUNT(IF(outcome='reopened',1,NULL)) AS reopened,COUNT(IF(outcome IS NULL,1,NULL)) AS awaiting,
 ROUND(100*COUNT(IF(outcome='confirmed',1,NULL))/COUNT(*),1) AS confirmed_pct
FROM attempts WHERE week_start+INTERVAL 14 DAY <= NOW() GROUP BY week_start ORDER BY week_start;
-- All-time unique additional people and distinct cases they joined.
SELECT COUNT(DISTINCT u.user_id) AS residents,COUNT(DISTINCT u.issue_id) AS cases_joined
FROM upvotes u JOIN issues i ON i.id=u.issue_id WHERE i.reporter_id<>u.user_id;
-- Intake snapshots start with this release. Missing historical intake is unknown.
WITH first_assignment AS (
 SELECT i.id,i.created_at,MIN(e.created_at) AS first_at
 FROM case_intake s JOIN issues i ON i.id=s.issue_id
 LEFT JOIN issue_updates e ON e.issue_id=i.id AND e.new_status='assigned'
 WHERE s.initially_unassigned=1 GROUP BY i.id,i.created_at
), ordered AS (
 SELECT first_at, TIMESTAMPDIFF(SECOND,created_at,first_at) AS delay_seconds,
 ROW_NUMBER() OVER(ORDER BY first_at IS NULL,TIMESTAMPDIFF(SECOND,created_at,first_at),id) AS position,
 COUNT(first_at) OVER() AS assigned_count FROM first_assignment
)
SELECT COUNT(*) AS initially_unassigned,COUNT(*)-COUNT(first_at) AS waiting,
 AVG(CASE WHEN position IN (FLOOR((assigned_count+1)/2),FLOOR((assigned_count+2)/2))
          THEN delay_seconds END) AS median_seconds_among_assigned
FROM ordered;
