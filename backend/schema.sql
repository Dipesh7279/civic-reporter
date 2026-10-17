CREATE DATABASE civic_db;
USE civic_db;

CREATE TABLE wards (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL
);

CREATE TABLE categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  severity TINYINT NOT NULL,          -- 1 to 5
  sla_hours INT NOT NULL              -- deadline to resolve
);

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100),
  email VARCHAR(100) UNIQUE,
  password_hash VARCHAR(255),
  role ENUM('citizen','officer','senior','admin') DEFAULT 'citizen',
  ward_id INT NULL,
  category_id INT NULL,               -- officers handle one category in one ward
  FOREIGN KEY (ward_id) REFERENCES wards(id),
  FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE issues (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reporter_id INT,
  category_id INT,
  ward_id INT,
  description TEXT,
  photo_path VARCHAR(255),
  latitude DECIMAL(9,6),
  longitude DECIMAL(9,6),
  status ENUM('reported','assigned','in_progress','resolved','reopened') DEFAULT 'reported',
  assigned_to INT NULL,
  escalation_level TINYINT DEFAULT 0,
  priority_score DECIMAL(6,2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  due_at DATETIME,
  resolved_at DATETIME NULL,
  FOREIGN KEY (reporter_id) REFERENCES users(id),
  FOREIGN KEY (category_id) REFERENCES categories(id),
  FOREIGN KEY (ward_id) REFERENCES wards(id),
  FOREIGN KEY (assigned_to) REFERENCES users(id),
  INDEX idx_geo (category_id, latitude, longitude),
  INDEX idx_due (status, due_at)
);

CREATE TABLE upvotes (
  issue_id INT,
  user_id INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (issue_id, user_id)
);

CREATE TABLE issue_updates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  issue_id INT,
  actor_id INT,
  old_status VARCHAR(20),
  new_status VARCHAR(20),
  note VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE escalations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  issue_id INT,
  from_level TINYINT,
  to_level TINYINT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_issue_level (issue_id, to_level)   -- prevents double escalation
);

INSERT INTO wards (name) VALUES ('Ward A'),('Ward B'),('Ward C');
INSERT INTO categories (name, severity, sla_hours) VALUES
('Pothole',4,168),('Garbage',3,24),('Streetlight',2,72),('Water leak',5,12);