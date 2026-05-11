import { pool } from "./db";

export async function runMigrations() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      attachment_url TEXT,
      is_pinned BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS announcement_likes (
      id SERIAL PRIMARY KEY,
      announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      UNIQUE(announcement_id, user_id)
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'General';

    CREATE TABLE IF NOT EXISTS announcement_comments (
      id SERIAL PRIMARY KEY,
      announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      parent_comment_id INTEGER,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    -- Leave balance fields
    ALTER TABLE users ADD COLUMN IF NOT EXISTS casual_leave INTEGER NOT NULL DEFAULT 12;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS sick_leave INTEGER NOT NULL DEFAULT 12;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS comp_off INTEGER NOT NULL DEFAULT 0;

    -- Leave type on leave requests
    ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS leave_type TEXT NOT NULL DEFAULT 'casual_leave';

    -- Comp off requests table
    CREATE TABLE IF NOT EXISTS comp_off_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT NOW()
    );

    -- Personal file storage
    CREATE TABLE IF NOT EXISTS user_files (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_at TIMESTAMP DEFAULT NOW()
    );

    -- Message read receipts
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;

    -- Email notification preference per user
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT TRUE;

    -- Message delivery/seen status (sent → delivered → seen)
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS message_status TEXT NOT NULL DEFAULT 'sent';

    -- Employee ID (unique, nullable, assigned by admin/HR)
    ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_id TEXT;

    -- ── Task notification scheduler tracking columns ────────────────────────
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_reminder_sent_at TIMESTAMP;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS next_reminder_due_at TIMESTAMP;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_escalated BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMP;

    -- ── Persistent task notifications table ────────────────────────────────
    CREATE TABLE IF NOT EXISTS task_notifications (
      id SERIAL PRIMARY KEY,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'both',
      status TEXT NOT NULL DEFAULT 'sent',
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      message TEXT NOT NULL,
      sent_at TIMESTAMP DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_task_notifications_recipient
      ON task_notifications(recipient_id, is_read, sent_at DESC);

    CREATE INDEX IF NOT EXISTS idx_task_notifications_task
      ON task_notifications(task_id);

    -- User designation field
    ALTER TABLE users ADD COLUMN IF NOT EXISTS designation TEXT;

    -- Date of birth
    ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth TEXT;
  `);
}
