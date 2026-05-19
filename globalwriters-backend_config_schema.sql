-- ============================================================
--  GLOBAL WRITERS — Database Schema
--  Run this file once to set up your database
--  mysql -u root -p globalwriters < schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS globalwriters CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE globalwriters;

-- ── USERS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  first_name    VARCHAR(60)  NOT NULL,
  last_name     VARCHAR(60)  NOT NULL,
  username      VARCHAR(60)  NOT NULL UNIQUE,
  email         VARCHAR(120) NOT NULL UNIQUE,
  phone         VARCHAR(20)  NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  subject       VARCHAR(100) DEFAULT NULL,
  role          ENUM('writer','mentor','admin') DEFAULT 'writer',
  status        ENUM('pending','active','suspended') DEFAULT 'pending',
  balance       DECIMAL(10,2) DEFAULT 0.00,
  mentor_id     INT          DEFAULT NULL,
  reset_token   VARCHAR(255) DEFAULT NULL,
  reset_expires DATETIME     DEFAULT NULL,
  created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (mentor_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ── TASKS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tasks (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  title         VARCHAR(200) NOT NULL,
  description   TEXT         NOT NULL,
  subject       VARCHAR(100) NOT NULL,
  pages         INT          NOT NULL DEFAULT 1,
  amount        DECIMAL(10,2) NOT NULL,
  deadline      DATETIME     NOT NULL,
  status        ENUM('open','assigned','submitted','approved','revision','cancelled') DEFAULT 'open',
  posted_by     INT          NOT NULL,
  assigned_to   INT          DEFAULT NULL,
  instructions  TEXT         DEFAULT NULL,
  created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (posted_by)   REFERENCES users(id),
  FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
);

-- ── BIDS ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bids (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  task_id    INT  NOT NULL,
  writer_id  INT  NOT NULL,
  message    TEXT DEFAULT NULL,
  status     ENUM('pending','accepted','rejected') DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY one_bid_per_task (task_id, writer_id),
  FOREIGN KEY (task_id)   REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (writer_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── SUBMISSIONS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS submissions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  task_id     INT          NOT NULL,
  writer_id   INT          NOT NULL,
  file_url    VARCHAR(255) NOT NULL,
  notes       TEXT         DEFAULT NULL,
  status      ENUM('pending','approved','revision') DEFAULT 'pending',
  feedback    TEXT         DEFAULT NULL,
  submitted_at DATETIME    DEFAULT CURRENT_TIMESTAMP,
  reviewed_at  DATETIME    DEFAULT NULL,
  FOREIGN KEY (task_id)   REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (writer_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── PAYMENTS ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payments (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  user_id             INT           NOT NULL,
  task_id             INT           DEFAULT NULL,
  type                ENUM('earning','withdrawal') NOT NULL,
  amount              DECIMAL(10,2) NOT NULL,
  phone               VARCHAR(20)   NOT NULL,
  mpesa_receipt       VARCHAR(100)  DEFAULT NULL,
  mpesa_checkout_id   VARCHAR(100)  DEFAULT NULL,
  status              ENUM('pending','completed','failed') DEFAULT 'pending',
  created_at          DATETIME      DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
);

-- ── NOTIFICATIONS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT  NOT NULL,
  message    TEXT NOT NULL,
  is_read    TINYINT(1) DEFAULT 0,
  created_at DATETIME   DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── SEED: Default Admin Account ──────────────────────────────
-- Password: Admin@2024 (change immediately after first login)
INSERT IGNORE INTO users (first_name, last_name, username, email, phone, password_hash, role, status)
VALUES ('Global', 'Admin', 'admin', 'nsmbaka@gmail.com', '0783068946',
  '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'admin', 'active');
