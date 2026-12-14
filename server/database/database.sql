-- =====================================================================
-- RAERS - Road Accident Emergency Response System
-- MySQL 5.7+/8.x and MariaDB 10.3+ compatible schema (InnoDB, utf8mb4)
-- Run via `npm run db:init` or import into an existing database
-- (e.g. through phpMyAdmin on DirectAdmin / cPanel).
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- Roles & users
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id            TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(32)  NOT NULL,
  description   VARCHAR(255) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_roles_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Designated emergency response contacts (organisations / desks).
CREATE TABLE IF NOT EXISTS response_contacts (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  organisation     VARCHAR(150) NOT NULL,
  contact_type     ENUM('hospital','police','ambulance','other') NOT NULL DEFAULT 'other',
  contact_person   VARCHAR(120) NULL,
  phone            VARCHAR(20)  NULL,
  email            VARCHAR(160) NULL,
  district         VARCHAR(80)  NULL,
  address          VARCHAR(255) NULL,
  coverage_scope   ENUM('all','districts') NOT NULL DEFAULT 'districts',
  notify_in_app    TINYINT(1) NOT NULL DEFAULT 1,
  notify_email     TINYINT(1) NOT NULL DEFAULT 1,
  notify_sms       TINYINT(1) NOT NULL DEFAULT 0,
  is_active        TINYINT(1) NOT NULL DEFAULT 1,
  notes            VARCHAR(500) NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_contacts_active (is_active),
  KEY idx_contacts_district (district)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Districts a contact covers when coverage_scope = 'districts'.
CREATE TABLE IF NOT EXISTS contact_districts (
  contact_id   INT UNSIGNED NOT NULL,
  district     VARCHAR(80)  NOT NULL,
  PRIMARY KEY (contact_id, district),
  KEY idx_contact_districts_district (district),
  CONSTRAINT fk_contact_districts_contact FOREIGN KEY (contact_id)
    REFERENCES response_contacts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  role_id         TINYINT UNSIGNED NOT NULL,
  contact_id      INT UNSIGNED NULL,
  full_name       VARCHAR(120) NOT NULL,
  email           VARCHAR(160) NOT NULL,
  phone           VARCHAR(20)  NULL,
  password_hash   VARCHAR(100) NOT NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  token_version   INT UNSIGNED NOT NULL DEFAULT 0,
  failed_logins   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until    DATETIME NULL,
  last_login_at   DATETIME NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role_id),
  KEY idx_users_contact (contact_id),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (id),
  CONSTRAINT fk_users_contact FOREIGN KEY (contact_id)
    REFERENCES response_contacts (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Incidents
-- ---------------------------------------------------------------------
-- Per-year counter used to generate unique references (RAERS-YYYY-NNNNNN).
CREATE TABLE IF NOT EXISTS reference_sequences (
  seq_year    SMALLINT UNSIGNED NOT NULL,
  last_value  INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (seq_year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS incidents (
  id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  reference           VARCHAR(24)  NOT NULL,
  accident_date       DATE NOT NULL,
  accident_time       TIME NULL,
  accident_type       ENUM('vehicle','motorcycle','bicycle','pedestrian','multiple_vehicle','other') NOT NULL,
  vehicles_involved   SMALLINT UNSIGNED NULL,
  estimated_victims   SMALLINT UNSIGNED NULL,
  injury_severity     ENUM('unknown','none','minor','serious','critical','fatal') NOT NULL DEFAULT 'unknown',
  description         TEXT NULL,
  additional_info     TEXT NULL,
  reporter_name       VARCHAR(120) NULL,
  reporter_phone      VARCHAR(20)  NULL,
  reporter_phone_last4 CHAR(4) NULL,
  reporter_email      VARCHAR(160) NULL,
  reporter_type       ENUM('victim','witness','other') NOT NULL DEFAULT 'witness',
  status              ENUM('submitted','under_review','notification_sent','acknowledged','assigned','in_progress','resolved','closed') NOT NULL DEFAULT 'submitted',
  is_simulated        TINYINT(1) NOT NULL DEFAULT 1,
  update_token_hash   CHAR(64) NULL,
  update_token_expires DATETIME NULL,
  submitted_ip        VARCHAR(45) NULL,
  reporter_anonymised_at DATETIME NULL,
  submitted_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  closed_at           DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_incidents_reference (reference),
  KEY idx_incidents_status (status),
  KEY idx_incidents_type (accident_type),
  KEY idx_incidents_submitted (submitted_at),
  KEY idx_incidents_date (accident_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS incident_locations (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  incident_id           INT UNSIGNED NOT NULL,
  source                ENUM('gps','map','manual') NOT NULL DEFAULT 'manual',
  latitude              DECIMAL(10,7) NULL,
  longitude             DECIMAL(10,7) NULL,
  accuracy_m            DECIMAL(10,2) NULL,
  district              VARCHAR(80)  NULL,
  city_town             VARCHAR(120) NULL,
  road_name             VARCHAR(160) NULL,
  landmark              VARCHAR(200) NULL,
  directions            VARCHAR(500) NULL,
  confirmed_by_reporter TINYINT(1) NOT NULL DEFAULT 0,
  captured_at           DATETIME NULL,
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_location_incident (incident_id),
  KEY idx_location_district (district),
  CONSTRAINT fk_location_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE CASCADE,
  CONSTRAINT chk_latitude  CHECK (latitude  IS NULL OR (latitude  BETWEEN -90  AND 90)),
  CONSTRAINT chk_longitude CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS incident_attachments (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  incident_id    INT UNSIGNED NOT NULL,
  stored_name    VARCHAR(120) NOT NULL,
  original_name  VARCHAR(255) NULL,
  mime_type      VARCHAR(80)  NOT NULL,
  size_bytes     INT UNSIGNED NOT NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attachment_stored (stored_name),
  KEY idx_attachment_incident (incident_id),
  CONSTRAINT fk_attachment_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS incident_status_history (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  incident_id   INT UNSIGNED NOT NULL,
  from_status   VARCHAR(32) NULL,
  to_status     VARCHAR(32) NOT NULL,
  changed_by    INT UNSIGNED NULL,
  actor_label   VARCHAR(160) NOT NULL,
  comment       VARCHAR(1000) NULL,
  created_at    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_history_incident (incident_id, created_at),
  CONSTRAINT fk_history_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (changed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Follow-up information recorded by authorised users.
CREATE TABLE IF NOT EXISTS incident_notes (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  incident_id   INT UNSIGNED NOT NULL,
  user_id       INT UNSIGNED NULL,
  author_label  VARCHAR(160) NOT NULL,
  note          VARCHAR(2000) NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notes_incident (incident_id),
  CONSTRAINT fk_notes_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE CASCADE,
  CONSTRAINT fk_notes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS incident_assignments (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  incident_id   INT UNSIGNED NOT NULL,
  contact_id    INT UNSIGNED NOT NULL,
  status        ENUM('assigned','accepted','declined','completed') NOT NULL DEFAULT 'assigned',
  assigned_by   INT UNSIGNED NULL,
  responded_by  INT UNSIGNED NULL,
  note          VARCHAR(500) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at  DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_assignment (incident_id, contact_id),
  KEY idx_assignment_contact (contact_id),
  CONSTRAINT fk_assignment_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE CASCADE,
  CONSTRAINT fk_assignment_contact FOREIGN KEY (contact_id) REFERENCES response_contacts (id) ON DELETE CASCADE,
  CONSTRAINT fk_assignment_by FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_assignment_resp FOREIGN KEY (responded_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------
-- One notification per (incident, contact). Channel-level delivery attempts
-- live in notification_attempts. Acknowledgement is recorded here.
CREATE TABLE IF NOT EXISTS notifications (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  incident_id      INT UNSIGNED NOT NULL,
  contact_id       INT UNSIGNED NOT NULL,
  reason           VARCHAR(120) NOT NULL DEFAULT 'new_incident',
  created_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  first_viewed_at  DATETIME(3) NULL,
  acknowledged_at  DATETIME(3) NULL,
  acknowledged_by  INT UNSIGNED NULL,
  ack_note         VARCHAR(500) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notification (incident_id, contact_id),
  KEY idx_notification_contact (contact_id, acknowledged_at),
  CONSTRAINT fk_notification_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_contact FOREIGN KEY (contact_id) REFERENCES response_contacts (id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_ack_user FOREIGN KEY (acknowledged_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_attempts (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  notification_id      INT UNSIGNED NOT NULL,
  channel              ENUM('in_app','email','sms') NOT NULL,
  recipient            VARCHAR(160) NULL,
  status               ENUM('pending','sent','delivered','failed','skipped') NOT NULL DEFAULT 'pending',
  provider             VARCHAR(40)  NULL,
  provider_message_id  VARCHAR(120) NULL,
  error_message        VARCHAR(500) NULL,
  created_at           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  attempted_at         DATETIME(3) NULL,
  delivered_at         DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_attempt_notification (notification_id),
  KEY idx_attempt_status (channel, status),
  KEY idx_attempt_provider_msg (provider_message_id),
  CONSTRAINT fk_attempt_notification FOREIGN KEY (notification_id) REFERENCES notifications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Audit, settings, evaluation
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NULL,
  actor_label   VARCHAR(160) NOT NULL,
  action        VARCHAR(80)  NOT NULL,
  entity_type   VARCHAR(40)  NULL,
  entity_id     VARCHAR(40)  NULL,
  details       TEXT NULL,
  ip_address    VARCHAR(45)  NULL,
  user_agent    VARCHAR(255) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_created (created_at),
  KEY idx_audit_action (action),
  KEY idx_audit_entity (entity_type, entity_id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key    VARCHAR(80)  NOT NULL,
  setting_value  TEXT NULL,
  value_type     ENUM('string','number','boolean','text') NOT NULL DEFAULT 'string',
  is_public      TINYINT(1) NOT NULL DEFAULT 0,
  description    VARCHAR(255) NULL,
  updated_by     INT UNSIGNED NULL,
  updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Controlled-prototype evaluation (Objective 5). Results are entered by
-- evaluators during the pilot; nothing here is pre-populated with results.
CREATE TABLE IF NOT EXISTS evaluation_tasks (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code           VARCHAR(20)  NOT NULL,
  title          VARCHAR(200) NOT NULL,
  target_role    ENUM('reporter','responder','admin') NOT NULL,
  objective      TINYINT UNSIGNED NULL,
  success_criteria VARCHAR(500) NULL,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_eval_task_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS evaluation_results (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  task_id           INT UNSIGNED NOT NULL,
  participant_code  VARCHAR(40)  NOT NULL,
  participant_role  ENUM('reporter','responder','admin') NOT NULL,
  completed         TINYINT(1) NOT NULL,
  duration_seconds  INT UNSIGNED NULL,
  error_count       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  assistance_needed TINYINT(1) NOT NULL DEFAULT 0,
  ease_rating       TINYINT UNSIGNED NULL,
  notes             VARCHAR(1000) NULL,
  incident_reference VARCHAR(24) NULL,
  recorded_by       INT UNSIGNED NULL,
  recorded_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_eval_task (task_id),
  CONSTRAINT fk_eval_result_task FOREIGN KEY (task_id) REFERENCES evaluation_tasks (id) ON DELETE CASCADE,
  CONSTRAINT fk_eval_result_user FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_eval_rating CHECK (ease_rating IS NULL OR (ease_rating BETWEEN 1 AND 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Voluntary feedback from reporters and staff.
CREATE TABLE IF NOT EXISTS user_feedback (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  source           ENUM('reporter','responder','admin') NOT NULL,
  incident_id      INT UNSIGNED NULL,
  user_id          INT UNSIGNED NULL,
  ease_rating      TINYINT UNSIGNED NOT NULL,
  clarity_rating   TINYINT UNSIGNED NULL,
  comment          VARCHAR(1000) NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_feedback_source (source),
  CONSTRAINT fk_feedback_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE SET NULL,
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_feedback_ease CHECK (ease_rating BETWEEN 1 AND 5),
  CONSTRAINT chk_feedback_clarity CHECK (clarity_rating IS NULL OR (clarity_rating BETWEEN 1 AND 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------
INSERT IGNORE INTO roles (name, description) VALUES
  ('admin', 'System administrator - manages users, contacts, settings and all records'),
  ('responder', 'Authorised response contact - views and acknowledges notified incidents');

INSERT IGNORE INTO system_settings (setting_key, setting_value, value_type, is_public, description) VALUES
  ('site_name', 'RAERS', 'string', 1, 'Platform name shown in the interface'),
  ('pilot_notice', 'RAERS is an academic prototype running as a controlled pilot in Uganda. Reports are treated as simulated exercises unless the pilot coordinators state otherwise.', 'text', 1, 'Pilot / limitation notice shown on public pages'),
  ('emergency_numbers', 'Uganda Police: 999 or 112', 'string', 1, 'Official emergency numbers displayed to reporters (verify locally before the pilot)'),
  ('contact_email', 'raers-pilot@example.com', 'string', 1, 'Public contact email for the pilot team'),
  ('contact_phone', '', 'string', 1, 'Public contact phone for the pilot team'),
  ('default_simulated', 'true', 'boolean', 1, 'New reports are pre-marked as simulated (pilot mode)'),
  ('public_tracking_enabled', 'true', 'boolean', 1, 'Allow reporters to track incidents by reference'),
  ('fallback_notify_all', 'true', 'boolean', 0, 'If no contact covers the incident district (and no nationwide contact exists), notify all active contacts'),
  ('location_update_window_minutes', '120', 'number', 0, 'How long a reporter can add/refine the location after submitting'),
  ('retention_days', '365', 'number', 0, 'Closed incidents older than this have reporter personal data anonymised when retention is run');

INSERT IGNORE INTO evaluation_tasks (code, title, target_role, objective, success_criteria) VALUES
  ('R1', 'Submit a simulated accident report using GPS location', 'reporter', 1, 'Report submitted and reference received without assistance'),
  ('R2', 'Submit a simulated accident report using manual location entry', 'reporter', 2, 'Location includes district plus road or landmark'),
  ('R3', 'Track an incident using the reference number', 'reporter', 4, 'Current status found and understood'),
  ('C1', 'Find and acknowledge a new notification', 'responder', 3, 'Notification acknowledged from the dashboard'),
  ('C2', 'Open the incident location on the map / navigation link', 'responder', 2, 'Location opened and understood'),
  ('C3', 'Update an incident status with a comment', 'responder', 4, 'Status updated and visible in the timeline'),
  ('A1', 'Create a response contact and linked user account', 'admin', 3, 'Contact can log in and receives notifications'),
  ('A2', 'Review notification attempts and acknowledgement records', 'admin', 3, 'Delivery outcomes identified correctly'),
  ('A3', 'Generate an incidents report for a date range', 'admin', 4, 'Report generated and exported');
