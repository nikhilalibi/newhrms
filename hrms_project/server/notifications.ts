/**
 * Task Notification & Escalation Service
 *
 * Handles:
 * - Assignment notifications (on task creation)
 * - 2-day reminder cycle (while task is not complete)
 * - Post-due-date escalation to department manager (once per task)
 * - 24-hour follow-up escalation to HR if task still pending
 *
 * Scheduler runs every 10 minutes via setInterval.
 * All records are persisted in task_notifications.
 * Socket.io is used for real-time in-app delivery.
 * Email is sent when user has email_notifications=true and EMAIL_PASS is set.
 */

import { pool } from "./db";
import { emitToUser } from "./socket";
import {
  sendTaskReminderEmail,
  sendTaskEscalationEmail,
  sendTaskDeadlineReminderEmail,
} from "./email";

const REMINDER_INTERVAL_MS  = 2 * 24 * 60 * 60 * 1000; // 48 hours
const SCHEDULER_INTERVAL_MS = 10 * 60 * 1000;           // run every 10 min
const HR_ESCALATION_DELAY_MS = 24 * 60 * 60 * 1000;    // 24 hours after manager escalation

// ─── Types ────────────────────────────────────────────────────────────────────

interface TaskRow {
  id: number;
  title: string;
  description: string;
  priority: string;
  status: string;
  due_date: Date | null;
  assigned_to: number;
  assigned_by: number;
  last_reminder_sent_at: Date | null;
  next_reminder_due_at: Date | null;
  is_escalated: boolean;
  escalated_at: Date | null;
  hr_escalated: boolean;
  hr_escalated_at: Date | null;
  assignee_name: string;
  assignee_email: string;
  assignee_email_notifications: boolean;
  assignee_departments: string[];
  assignee_department: string;
  assigner_name: string;
}

// ─── Persist notification record ──────────────────────────────────────────────

async function persistNotification(opts: {
  taskId: number;
  recipientId: number;
  type: "assignment" | "reminder" | "escalation";
  message: string;
  channel: "in_app" | "email" | "both";
  status: "sent" | "failed";
}): Promise<number | null> {
  try {
    const { rows } = await pool.query(
      `INSERT INTO task_notifications
         (task_id, recipient_id, type, channel, status, is_read, message)
       VALUES ($1, $2, $3, $4, $5, FALSE, $6)
       RETURNING id`,
      [opts.taskId, opts.recipientId, opts.type, opts.channel, opts.status, opts.message]
    );
    return rows[0]?.id ?? null;
  } catch (err) {
    console.error("[notifications] Failed to persist notification:", err);
    return null;
  }
}

// ─── Emit in-app notification via socket ──────────────────────────────────────

function emitInApp(userId: number, payload: {
  id?: number;
  type: string;
  message: string;
  taskId: number;
  taskTitle: string;
  createdAt: string;
}) {
  emitToUser(userId, "notification", {
    id: payload.id,
    type: payload.type,
    message: payload.message,
    taskId: payload.taskId,
    taskTitle: payload.taskTitle,
    createdAt: payload.createdAt,
    read: false,
  });
}

// ─── Send Assignment Notification ─────────────────────────────────────────────

export async function notifyTaskAssigned(task: {
  id: number;
  title: string;
  description: string;
  priority: string;
  dueDate?: Date | null;
  assignedTo: number;
  assignedBy: number;
}): Promise<void> {
  try {
    const { rows } = await pool.query(
      `SELECT u.name, u.email, u.email_notifications
       FROM users u WHERE u.id = $1`,
      [task.assignedTo]
    );
    const assignee = rows[0];
    if (!assignee) return;

    const { rows: assignerRows } = await pool.query(
      `SELECT name FROM users WHERE id = $1`,
      [task.assignedBy]
    );
    const assignerName: string = assignerRows[0]?.name ?? "System";

    const message = `New task assigned: "${task.title}" by ${assignerName}.`;

    // Persist record
    const notifId = await persistNotification({
      taskId: task.id,
      recipientId: task.assignedTo,
      type: "assignment",
      message,
      channel: "both",
      status: "sent",
    });

    // In-app notification
    emitInApp(task.assignedTo, {
      id: notifId ?? undefined,
      type: "assignment",
      message,
      taskId: task.id,
      taskTitle: task.title,
      createdAt: new Date().toISOString(),
    });

    // Schedule first reminder 48h from now
    await pool.query(
      `UPDATE tasks
       SET next_reminder_due_at = NOW() + INTERVAL '48 hours'
       WHERE id = $1`,
      [task.id]
    );

    // Email (fire-and-forget, already set up in email.ts)
    if (assignee.email_notifications) {
      const { sendTaskAssignedEmail } = await import("./email");
      sendTaskAssignedEmail(assignee.email, assignee.name, assignerName, {
        title: task.title,
        description: task.description,
        priority: task.priority,
        dueDate: task.dueDate,
      });
    }
  } catch (err) {
    console.error("[notifications] notifyTaskAssigned error:", err);
  }
}

// ─── Find department managers for a user ──────────────────────────────────────

async function findDepartmentManagers(userId: number): Promise<
  Array<{ id: number; name: string; email: string; emailNotifications: boolean; department: string }>
> {
  try {
    // Get the assignee's departments
    const { rows: userRows } = await pool.query(
      `SELECT department, departments FROM users WHERE id = $1`,
      [userId]
    );
    if (!userRows.length) return [];

    const userRow = userRows[0];
    const depts: string[] = userRow.departments?.length
      ? userRow.departments
      : [userRow.department ?? "General"];

    // Find active managers in any of those departments
    const { rows } = await pool.query(
      `SELECT id, name, email, email_notifications as "emailNotifications", department
       FROM users
       WHERE role = 'manager'
         AND status = 'active'
         AND (
           departments && $1::text[]
           OR department = ANY($1::text[])
         )
       LIMIT 5`,
      [depts]
    );
    return rows;
  } catch (err) {
    console.error("[notifications] findDepartmentManagers error:", err);
    return [];
  }
}

// ─── Find HR users ────────────────────────────────────────────────────────────

async function findHrUsers(): Promise<
  Array<{ id: number; name: string; email: string; emailNotifications: boolean }>
> {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, email, email_notifications as "emailNotifications"
       FROM users
       WHERE role = 'hr'
         AND status = 'active'
       LIMIT 10`
    );
    return rows;
  } catch (err) {
    console.error("[notifications] findHrUsers error:", err);
    return [];
  }
}

// ─── Reminder Scheduler ───────────────────────────────────────────────────────

async function processReminders(): Promise<void> {
  try {
    const { rows: tasks } = await pool.query<TaskRow>(
      `SELECT
         t.id, t.title, t.description, t.priority, t.status,
         t.due_date, t.assigned_to, t.assigned_by,
         t.last_reminder_sent_at, t.next_reminder_due_at,
         t.is_escalated, t.escalated_at,
         t.hr_escalated, t.hr_escalated_at,
         a.name as assignee_name, a.email as assignee_email,
         a.email_notifications as assignee_email_notifications,
         a.departments as assignee_departments,
         a.department as assignee_department,
         b.name as assigner_name
       FROM tasks t
       JOIN users a ON a.id = t.assigned_to
       JOIN users b ON b.id = t.assigned_by
       WHERE
         t.status NOT IN ('completed', 'cancelled')
         AND t.next_reminder_due_at IS NOT NULL
         AND t.next_reminder_due_at <= NOW()`,
    );

    for (const task of tasks) {
      await sendReminder(task);
    }

    if (tasks.length > 0) {
      console.log(`[notifications] Processed ${tasks.length} reminder(s)`);
    }
  } catch (err) {
    console.error("[notifications] processReminders error:", err);
  }
}

async function sendReminder(task: TaskRow): Promise<void> {
  const message = `Reminder: Task "${task.title}" is still pending. Please update your progress.`;

  // Persist
  const notifId = await persistNotification({
    taskId: task.id,
    recipientId: task.assigned_to,
    type: "reminder",
    message,
    channel: "both",
    status: "sent",
  });

  // In-app
  emitInApp(task.assigned_to, {
    id: notifId ?? undefined,
    type: "reminder",
    message,
    taskId: task.id,
    taskTitle: task.title,
    createdAt: new Date().toISOString(),
  });

  // Email
  if (task.assignee_email_notifications) {
    sendTaskReminderEmail(task.assignee_email, task.assignee_name, {
      title: task.title,
      description: task.description,
      priority: task.priority,
      dueDate: task.due_date,
      status: task.status,
      assignerName: task.assigner_name,
    });
  }

  // Update task: advance next reminder 48h, track last sent
  await pool.query(
    `UPDATE tasks
     SET last_reminder_sent_at = NOW(),
         next_reminder_due_at  = NOW() + INTERVAL '48 hours'
     WHERE id = $1`,
    [task.id]
  );
}

// ─── Manager Escalation Scheduler ─────────────────────────────────────────────

async function processEscalations(): Promise<void> {
  try {
    // Tasks that are past due date, not completed, not yet escalated
    const { rows: tasks } = await pool.query<TaskRow>(
      `SELECT
         t.id, t.title, t.description, t.priority, t.status,
         t.due_date, t.assigned_to, t.assigned_by,
         t.last_reminder_sent_at, t.next_reminder_due_at,
         t.is_escalated, t.escalated_at,
         t.hr_escalated, t.hr_escalated_at,
         a.name as assignee_name, a.email as assignee_email,
         a.email_notifications as assignee_email_notifications,
         a.departments as assignee_departments,
         a.department as assignee_department,
         b.name as assigner_name
       FROM tasks t
       JOIN users a ON a.id = t.assigned_to
       JOIN users b ON b.id = t.assigned_by
       WHERE
         t.status NOT IN ('completed', 'cancelled')
         AND t.due_date IS NOT NULL
         AND t.due_date < NOW()
         AND t.is_escalated = FALSE`,
    );

    for (const task of tasks) {
      await escalateTask(task);
    }

    if (tasks.length > 0) {
      console.log(`[notifications] Processed ${tasks.length} manager escalation(s)`);
    }
  } catch (err) {
    console.error("[notifications] processEscalations error:", err);
  }
}

async function escalateTask(task: TaskRow): Promise<void> {
  // Mark escalated immediately to prevent duplicate escalations
  await pool.query(
    `UPDATE tasks SET is_escalated = TRUE, escalated_at = NOW() WHERE id = $1`,
    [task.id]
  );

  const depts: string[] = task.assignee_departments?.length
    ? task.assignee_departments
    : [task.assignee_department ?? "General"];

  const managers = await findDepartmentManagers(task.assigned_to);

  if (!managers.length) {
    // No manager found — log warning and notify assignee only
    console.warn(
      `[notifications] No active manager found for task ${task.id} ` +
      `(assignee: ${task.assigned_to}, depts: ${depts.join(", ")}). ` +
      `Notifying assignee only.`
    );

    const fallbackMsg = `Task Escalated: "${task.title}" is overdue. No department manager was found — please contact your supervisor.`;
    const notifId = await persistNotification({
      taskId: task.id,
      recipientId: task.assigned_to,
      type: "escalation",
      message: fallbackMsg,
      channel: "in_app",
      status: "sent",
    });
    emitInApp(task.assigned_to, {
      id: notifId ?? undefined,
      type: "escalation",
      message: fallbackMsg,
      taskId: task.id,
      taskTitle: task.title,
      createdAt: new Date().toISOString(),
    });
    return;
  }

  // Notify each manager
  for (const manager of managers) {
    const msgForManager = `Task Escalated: "${task.title}" assigned to ${task.assignee_name} is overdue.`;

    const notifId = await persistNotification({
      taskId: task.id,
      recipientId: manager.id,
      type: "escalation",
      message: msgForManager,
      channel: "both",
      status: "sent",
    });

    emitInApp(manager.id, {
      id: notifId ?? undefined,
      type: "escalation",
      message: msgForManager,
      taskId: task.id,
      taskTitle: task.title,
      createdAt: new Date().toISOString(),
    });

    if (manager.emailNotifications) {
      sendTaskEscalationEmail({
        managerEmail: manager.email,
        managerName: manager.name,
        assigneeEmail: task.assignee_email,
        assigneeName: task.assignee_name,
        assignerName: task.assigner_name,
        department: manager.department,
        task: {
          title: task.title,
          description: task.description,
          priority: task.priority,
          dueDate: task.due_date,
          status: task.status,
        },
      });
    }
  }

  // Also notify assignee that task has been escalated
  const assigneeMsg = `Task Escalated: "${task.title}" is overdue and has been escalated to your department manager.`;
  const assigneeNotifId = await persistNotification({
    taskId: task.id,
    recipientId: task.assigned_to,
    type: "escalation",
    message: assigneeMsg,
    channel: task.assignee_email_notifications ? "both" : "in_app",
    status: "sent",
  });
  emitInApp(task.assigned_to, {
    id: assigneeNotifId ?? undefined,
    type: "escalation",
    message: assigneeMsg,
    taskId: task.id,
    taskTitle: task.title,
    createdAt: new Date().toISOString(),
  });
}

// ─── HR Escalation Scheduler (24 h after manager escalation) ──────────────────

async function processHrEscalations(): Promise<void> {
  try {
    // Tasks escalated to manager > 24h ago, still not completed, not yet HR-escalated
    const { rows: tasks } = await pool.query<TaskRow>(
      `SELECT
         t.id, t.title, t.description, t.priority, t.status,
         t.due_date, t.assigned_to, t.assigned_by,
         t.last_reminder_sent_at, t.next_reminder_due_at,
         t.is_escalated, t.escalated_at,
         t.hr_escalated, t.hr_escalated_at,
         a.name as assignee_name, a.email as assignee_email,
         a.email_notifications as assignee_email_notifications,
         a.departments as assignee_departments,
         a.department as assignee_department,
         b.name as assigner_name
       FROM tasks t
       JOIN users a ON a.id = t.assigned_to
       JOIN users b ON b.id = t.assigned_by
       WHERE
         t.status NOT IN ('completed', 'cancelled')
         AND t.is_escalated = TRUE
         AND t.escalated_at IS NOT NULL
         AND t.escalated_at < NOW() - INTERVAL '24 hours'
         AND t.hr_escalated = FALSE`,
    );

    for (const task of tasks) {
      await escalateTaskToHr(task);
    }

    if (tasks.length > 0) {
      console.log(`[notifications] Processed ${tasks.length} HR escalation(s)`);
    }
  } catch (err) {
    console.error("[notifications] processHrEscalations error:", err);
  }
}

async function escalateTaskToHr(task: TaskRow): Promise<void> {
  // Mark HR-escalated immediately to prevent duplicates
  await pool.query(
    `UPDATE tasks SET hr_escalated = TRUE, hr_escalated_at = NOW() WHERE id = $1`,
    [task.id]
  );

  const hrUsers = await findHrUsers();

  if (!hrUsers.length) {
    console.warn(`[notifications] No active HR users found for HR escalation of task ${task.id}.`);
    return;
  }

  for (const hr of hrUsers) {
    const msgForHr = `Task Escalated: "${task.title}" assigned to ${task.assignee_name} remains overdue 24+ hours after manager escalation.`;

    const notifId = await persistNotification({
      taskId: task.id,
      recipientId: hr.id,
      type: "escalation",
      message: msgForHr,
      channel: "both",
      status: "sent",
    });

    emitInApp(hr.id, {
      id: notifId ?? undefined,
      type: "escalation",
      message: msgForHr,
      taskId: task.id,
      taskTitle: task.title,
      createdAt: new Date().toISOString(),
    });

    if (hr.emailNotifications) {
      sendTaskEscalationEmail({
        managerEmail: hr.email,
        managerName: hr.name,
        assigneeEmail: task.assignee_email,
        assigneeName: task.assignee_name,
        assignerName: task.assigner_name,
        department: "HR",
        task: {
          title: task.title,
          description: task.description,
          priority: task.priority,
          dueDate: task.due_date,
          status: task.status,
        },
      });
    }
  }

  // Notify the assignee too
  const assigneeMsg = `Task Escalated: "${task.title}" has been further escalated to HR after remaining overdue for 24+ hours.`;
  const assigneeNotifId = await persistNotification({
    taskId: task.id,
    recipientId: task.assigned_to,
    type: "escalation",
    message: assigneeMsg,
    channel: task.assignee_email_notifications ? "both" : "in_app",
    status: "sent",
  });
  emitInApp(task.assigned_to, {
    id: assigneeNotifId ?? undefined,
    type: "escalation",
    message: assigneeMsg,
    taskId: task.id,
    taskTitle: task.title,
    createdAt: new Date().toISOString(),
  });
}

// ─── Deadline-Proximity Reminder (once, when ≤ 2 days before due date) ────────
//
// This is separate from the rolling processReminders().
// processReminders() fires every 48h from last reminder regardless of deadline.
// This fires ONCE specifically when due_date is within 48 hours from now.
//
// Tracks completion via reminder_sent / reminder_sent_at columns.
// ──────────────────────────────────────────────────────────────────────────────

interface DeadlineReminderRow {
  id: number;
  title: string;
  description: string;
  priority: string;
  status: string;
  due_date: Date | null;
  assigned_to: number;
  assigned_by: number;
  assignee_name: string;
  assignee_email: string;
  assignee_email_notifications: boolean;
  assigner_name: string;
}

async function processDeadlineApproachReminders(): Promise<void> {
  try {
    const { rows: tasks } = await pool.query<DeadlineReminderRow>(
      `SELECT
         t.id, t.title, t.description, t.priority, t.status,
         t.due_date, t.assigned_to, t.assigned_by,
         a.name  AS assignee_name,
         a.email AS assignee_email,
         a.email_notifications AS assignee_email_notifications,
         b.name  AS assigner_name
       FROM tasks t
       JOIN users a ON a.id = t.assigned_to
       JOIN users b ON b.id = t.assigned_by
       WHERE
         t.status NOT IN ('completed', 'cancelled')
         AND t.due_date IS NOT NULL
         AND t.due_date >  NOW()
         AND t.due_date <= NOW() + INTERVAL '2 days'
         AND t.reminder_sent = FALSE`,
    );

    for (const task of tasks) {
      await sendDeadlineApproachReminder(task);
    }

    if (tasks.length > 0) {
      console.log(`[notifications] Sent ${tasks.length} deadline-approach reminder(s)`);
    }
  } catch (err) {
    console.error("[notifications] processDeadlineApproachReminders error:", err);
  }
}

async function sendDeadlineApproachReminder(task: DeadlineReminderRow): Promise<void> {
  // Mark sent immediately to prevent duplicates even if something fails below
  await pool.query(
    `UPDATE tasks SET reminder_sent = TRUE, reminder_sent_at = NOW() WHERE id = $1`,
    [task.id],
  );

  const message = `Reminder: Your task "${task.title}" is due in 2 days. Please complete it on time.`;

  // Persist in-app notification
  const notifId = await persistNotification({
    taskId:      task.id,
    recipientId: task.assigned_to,
    type:        "reminder",
    message,
    channel:     task.assignee_email_notifications ? "both" : "in_app",
    status:      "sent",
  });

  // Emit real-time in-app notification
  emitInApp(task.assigned_to, {
    id:        notifId ?? undefined,
    type:      "reminder",
    message,
    taskId:    task.id,
    taskTitle: task.title,
    createdAt: new Date().toISOString(),
  });

  // Send email if user has email notifications enabled
  if (task.assignee_email_notifications) {
    sendTaskDeadlineReminderEmail(task.assignee_email, task.assignee_name, {
      title:        task.title,
      description:  task.description,
      priority:     task.priority,
      dueDate:      task.due_date,
      status:       task.status,
      assignerName: task.assigner_name,
    });
  }
}

// ─── Scheduler bootstrap ──────────────────────────────────────────────────────

export function startNotificationScheduler(): void {
  console.log("[notifications] Scheduler starting — interval:", SCHEDULER_INTERVAL_MS / 1000 / 60, "min");

  async function runAll() {
    await processDeadlineApproachReminders(); // once, when ≤ 2 days before deadline
    await processReminders();                 // rolling 48h interval reminders
    await processEscalations();              // manager escalation when past due
    await processHrEscalations();            // HR escalation 24h after manager
  }

  // Run once shortly after boot (30s delay to let DB settle)
  const initialRun = setTimeout(runAll, 30_000);
  initialRun.unref?.(); // don't block process exit

  // Then run on interval
  const intervalId = setInterval(runAll, SCHEDULER_INTERVAL_MS);
  intervalId.unref?.();

  console.log("[notifications] Scheduler registered ✅");
}
