import { pgTable, text, serial, integer, timestamp, date, boolean, uniqueIndex, index } from "drizzle-orm/pg-core"; // date used by attendance/leaveRequests
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { relations, sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  role: text("role").notNull(), // 'admin', 'hr', 'staff', 'director', 'manager'
  department: text("department").notNull().default("General"),
  departments: text("departments").array().notNull().default(sql`ARRAY['General']::text[]`),
  status: text("status").notNull().default('active'), // 'active', 'blocked'
  casualLeave: integer("casual_leave").notNull().default(12),
  sickLeave: integer("sick_leave").notNull().default(12),
  compOff: integer("comp_off").notNull().default(0),
  emailNotifications: boolean("email_notifications").notNull().default(true),
  dateOfBirth: text("date_of_birth"), // 'YYYY-MM-DD', nullable
  employeeId: text("employee_id").unique(), // nullable, assigned by admin/HR
  designation: text("designation"), // nullable, assigned by admin/HR
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  assignedBy: integer("assigned_by").notNull(),
  assignedTo: integer("assigned_to").notNull(),
  status: text("status").notNull().default('pending'), // 'pending', 'in progress', 'completed'
  priority: text("priority").notNull().default('medium'), // 'low', 'medium', 'high'
  dueDate: timestamp("due_date"),
  attachment: text("attachment"),
  completionFile: text("completion_file"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  // ── Notification tracking fields ──────────────────────────────────────────
  lastReminderSentAt: timestamp("last_reminder_sent_at"),
  nextReminderDueAt: timestamp("next_reminder_due_at"),
  isEscalated: boolean("is_escalated").notNull().default(false),
  escalatedAt: timestamp("escalated_at"),
  hrEscalated: boolean("hr_escalated").notNull().default(false),
  hrEscalatedAt: timestamp("hr_escalated_at"),
  // ── Deadline-proximity reminder (fires once when due_date is ≤ 2 days away) ─
  reminderSent: boolean("reminder_sent").notNull().default(false),
  reminderSentAt: timestamp("reminder_sent_at"),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  senderId: integer("sender_id").notNull(),
  receiverId: integer("receiver_id"),
  content: text("content").notNull(),
  isBroadcast: boolean("is_broadcast").default(false),
  isRead: boolean("is_read").notNull().default(false),
  messageStatus: text("message_status").notNull().default("sent"), // 'sent' | 'delivered' | 'seen'
  timestamp: timestamp("timestamp").defaultNow(),
});

export const attendance = pgTable("attendance", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id").notNull(),
  date: date("date").notNull(),
  status: text("status").notNull(), // 'present', 'absent'
});

export const leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  reason: text("reason").notNull(),
  leaveType: text("leave_type").notNull().default('casual_leave'),
  status: text("status").notNull().default('pending'),
});

export const compOffRequests = pgTable("comp_off_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default('pending'),
  createdAt: timestamp("created_at").defaultNow(),
});

export const logs = pgTable("logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  action: text("action").notNull(),
  timestamp: timestamp("timestamp").defaultNow(),
});

// ─── Task Notification History ─────────────────────────────────────────────────

export const taskNotifications = pgTable("task_notifications", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull(),
  recipientId: integer("recipient_id").notNull(),
  type: text("type").notNull(), // 'assignment' | 'reminder' | 'escalation'
  channel: text("channel").notNull().default('both'), // 'in_app' | 'email' | 'both'
  status: text("status").notNull().default('sent'),   // 'sent' | 'failed'
  isRead: boolean("is_read").notNull().default(false),
  message: text("message").notNull(),
  sentAt: timestamp("sent_at").defaultNow(),
});

export type TaskNotification = typeof taskNotifications.$inferSelect;
export type InsertTaskNotification = typeof taskNotifications.$inferInsert;
export const insertTaskNotificationSchema = createInsertSchema(taskNotifications).omit({ id: true, sentAt: true });

// ─── Relations ────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  assignedTasks: many(tasks, { relationName: "assignedTasks" }),
  receivedTasks: many(tasks, { relationName: "receivedTasks" }),
  sentMessages: many(messages, { relationName: "sentMessages" }),
  receivedMessages: many(messages, { relationName: "receivedMessages" }),
  attendance: many(attendance),
  leaves: many(leaveRequests),
  logs: many(logs),
  taskNotifications: many(taskNotifications, { relationName: "recipientNotifications" }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  assigner: one(users, { fields: [tasks.assignedBy], references: [users.id], relationName: "assignedTasks" }),
  assignee: one(users, { fields: [tasks.assignedTo], references: [users.id], relationName: "receivedTasks" }),
  notifications: many(taskNotifications, { relationName: "taskNotifications" }),
  remarks: many(taskRemarks, { relationName: "taskRemarks" }),
}));

// ─── Task Remarks ──────────────────────────────────────────────────────────────

export const taskRemarks = pgTable("task_remarks", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull(),
  userId: integer("user_id").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const taskRemarksRelations = relations(taskRemarks, ({ one }) => ({
  task: one(tasks, { fields: [taskRemarks.taskId], references: [tasks.id], relationName: "taskRemarks" }),
  user: one(users, { fields: [taskRemarks.userId], references: [users.id], relationName: "remarkUser" }),
}));

export type TaskRemark = typeof taskRemarks.$inferSelect;
export type InsertTaskRemark = typeof taskRemarks.$inferInsert;
export const insertTaskRemarkSchema = createInsertSchema(taskRemarks).omit({ id: true, createdAt: true });

export const taskNotificationsRelations = relations(taskNotifications, ({ one }) => ({
  task: one(tasks, { fields: [taskNotifications.taskId], references: [tasks.id], relationName: "taskNotifications" }),
  recipient: one(users, { fields: [taskNotifications.recipientId], references: [users.id], relationName: "recipientNotifications" }),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  sender: one(users, { fields: [messages.senderId], references: [users.id], relationName: "sentMessages" }),
  receiver: one(users, { fields: [messages.receiverId], references: [users.id], relationName: "receivedMessages" }),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  staff: one(users, { fields: [attendance.staffId], references: [users.id] }),
}));

export const leaveRequestsRelations = relations(leaveRequests, ({ one }) => ({
  staff: one(users, { fields: [leaveRequests.staffId], references: [users.id] }),
}));

export const compOffRequestsRelations = relations(compOffRequests, ({ one }) => ({
  user: one(users, { fields: [compOffRequests.userId], references: [users.id] }),
}));

export const logsRelations = relations(logs, ({ one }) => ({
  user: one(users, { fields: [logs.userId], references: [users.id] }),
}));

// ─── Announcements ────────────────────────────────────────────────────────────

export const announcements = pgTable("announcements", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  content: text("content").notNull(),
  attachmentUrl: text("attachment_url"),
  isPinned: boolean("is_pinned").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const announcementLikes = pgTable("announcement_likes", {
  id: serial("id").primaryKey(),
  announcementId: integer("announcement_id").notNull(),
  userId: integer("user_id").notNull(),
});

export const announcementComments = pgTable("announcement_comments", {
  id: serial("id").primaryKey(),
  announcementId: integer("announcement_id").notNull(),
  userId: integer("user_id").notNull(),
  parentCommentId: integer("parent_comment_id"),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type Announcement = typeof announcements.$inferSelect;
export type AnnouncementLike = typeof announcementLikes.$inferSelect;
export type AnnouncementComment = typeof announcementComments.$inferSelect;

export const insertAnnouncementSchema = createInsertSchema(announcements).omit({ id: true, createdAt: true });
export type InsertAnnouncement = z.infer<typeof insertAnnouncementSchema>;

export const insertCommentSchema = createInsertSchema(announcementComments).omit({ id: true, createdAt: true });
export type InsertComment = z.infer<typeof insertCommentSchema>;

// ─── User Files ───────────────────────────────────────────────────────────────

export const userFiles = pgTable("user_files", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  fileName: text("file_name").notNull(),
  filePath: text("file_path").notNull(),
  fileSize: integer("file_size").notNull(),
  uploadedAt: timestamp("uploaded_at").defaultNow(),
});

export const userFilesRelations = relations(userFiles, ({ one }) => ({
  user: one(users, { fields: [userFiles.userId], references: [users.id] }),
}));

export type UserFile = typeof userFiles.$inferSelect;
export type InsertUserFile = typeof userFiles.$inferInsert;

// ─── Holidays ─────────────────────────────────────────────────────────────────

export const holidays = pgTable("holidays", {
  id: serial("id").primaryKey(),
  holidayDate: date("holiday_date").notNull(),
  holidayName: text("holiday_name").notNull(),
  holidayDay: text("holiday_day"),
  source: text("source").notNull().default("manual"),
  reminderSent: boolean("reminder_sent").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  dateNameUniq: uniqueIndex("holidays_date_name_unique").on(t.holidayDate, t.holidayName),
  dateIdx: index("holidays_date_idx").on(t.holidayDate),
}));

export type Holiday = typeof holidays.$inferSelect;
export type InsertHoliday = typeof holidays.$inferInsert;

// ─── Type exports ─────────────────────────────────────────────────────────────

export const insertUserSchema = createInsertSchema(users).omit({ id: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const insertTaskSchema = createInsertSchema(tasks, {
  dueDate: z.coerce.date().optional().nullable(),
}).omit({ id: true, createdAt: true, updatedAt: true, lastReminderSentAt: true, nextReminderDueAt: true, isEscalated: true, escalatedAt: true, hrEscalated: true, hrEscalatedAt: true });
export type InsertTask = z.infer<typeof insertTaskSchema>;
export type Task = typeof tasks.$inferSelect;

export const insertMessageSchema = createInsertSchema(messages).omit({ id: true, timestamp: true });
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messages.$inferSelect;

export const insertAttendanceSchema = createInsertSchema(attendance).omit({ id: true });
export type InsertAttendance = z.infer<typeof insertAttendanceSchema>;
export type Attendance = typeof attendance.$inferSelect;

export const insertLeaveRequestSchema = createInsertSchema(leaveRequests).omit({ id: true });
export type InsertLeaveRequest = z.infer<typeof insertLeaveRequestSchema>;
export type LeaveRequest = typeof leaveRequests.$inferSelect;

export const insertCompOffRequestSchema = createInsertSchema(compOffRequests).omit({ id: true, createdAt: true });
export type InsertCompOffRequest = z.infer<typeof insertCompOffRequestSchema>;
export type CompOffRequest = typeof compOffRequests.$inferSelect;

export const insertLogSchema = createInsertSchema(logs).omit({ id: true, timestamp: true });
export type InsertLog = z.infer<typeof insertLogSchema>;
export type Log = typeof logs.$inferSelect;
