import { db } from "./db";
import { pool } from "./db";
import { eq, sql, and, or } from "drizzle-orm";
import {
  users, tasks, messages, attendance, leaveRequests, logs, compOffRequests, userFiles, taskRemarks,
  type User, type InsertUser,
  type Task, type InsertTask,
  type Message, type InsertMessage,
  type Attendance, type InsertAttendance,
  type LeaveRequest, type InsertLeaveRequest,
  type CompOffRequest, type InsertCompOffRequest,
  type Log, type InsertLog,
  type Announcement, type InsertAnnouncement,
  type AnnouncementComment, type InsertComment,
  type UserFile, type InsertUserFile,
  type TaskRemark, type InsertTaskRemark,
} from "@shared/schema";

export interface AnnouncementWithDetails extends Announcement {
  userName: string;
  userRole: string;
  likeCount: number;
  commentCount: number;
  isLiked: boolean;
}

export interface CommentWithUser extends AnnouncementComment {
  userName: string;
  userRole: string;
  replies?: CommentWithUser[];
}

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getUsers(): Promise<User[]>;
  updateUser(id: number, updates: Partial<InsertUser>): Promise<User>;
  deleteUser(id: number): Promise<void>;

  createTask(task: InsertTask): Promise<Task>;
  getTasks(userId?: number): Promise<(Task & { assigner: User, assignee: User })[]>;
  getTask(id: number): Promise<Task | undefined>;
  updateTask(id: number, updates: Partial<InsertTask>): Promise<Task>;
  deleteTask(id: number): Promise<void>;

  createMessage(msg: InsertMessage): Promise<Message>;
  getMessages(): Promise<(Message & { sender: User, receiver: User | null })[]>;
  markMessagesRead(receiverId: number, senderId: number): Promise<number[]>;
  setMessageDelivered(messageId: number): Promise<void>;
  getUnreadCounts(userId: number): Promise<Record<number, number>>;

  createAttendance(att: InsertAttendance): Promise<Attendance>;
  getAttendance(): Promise<(Attendance & { staff: User })[]>;

  createLeaveRequest(req: InsertLeaveRequest): Promise<LeaveRequest>;
  getLeaveRequests(): Promise<(LeaveRequest & { staff: User })[]>;
  updateLeaveRequest(id: number, status: string): Promise<LeaveRequest>;
  deductLeaveBalance(userId: number, leaveType: string): Promise<void>;

  getCompOffRequests(): Promise<(CompOffRequest & { user: User })[]>;
  getMyCompOffRequests(userId: number): Promise<CompOffRequest[]>;
  createCompOffRequest(data: InsertCompOffRequest): Promise<CompOffRequest>;
  updateCompOffRequest(id: number, status: string): Promise<CompOffRequest>;

  createLog(log: InsertLog): Promise<Log>;
  getLogs(): Promise<(Log & { user: User })[]>;

  // Announcements
  getAnnouncements(currentUserId: number): Promise<AnnouncementWithDetails[]>;
  createAnnouncement(data: InsertAnnouncement): Promise<Announcement>;
  toggleLike(announcementId: number, userId: number): Promise<{ liked: boolean }>;
  pinAnnouncement(id: number, isPinned: boolean): Promise<Announcement>;
  addComment(data: InsertComment): Promise<AnnouncementComment>;
  getComments(announcementId: number): Promise<CommentWithUser[]>;

  // User Files
  getUserFiles(userId: number): Promise<UserFile[]>;
  createUserFile(data: InsertUserFile): Promise<UserFile>;
  getUserFile(id: number): Promise<UserFile | undefined>;
  deleteUserFile(id: number): Promise<void>;
  getUserStorageUsed(userId: number): Promise<number>;

  // Task Remarks
  getTaskRemarks(taskId: number): Promise<(TaskRemark & { userName: string; userRole: string })[]>;
  createTaskRemark(data: InsertTaskRemark): Promise<TaskRemark>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async getUsers(): Promise<User[]> {
    return await db.select().from(users);
  }

  async updateUser(id: number, updates: Partial<InsertUser>): Promise<User> {
    const [user] = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    return user;
  }

  async deleteUser(id: number): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  async createTask(task: InsertTask): Promise<Task> {
    const [created] = await db.insert(tasks).values(task).returning();
    return created;
  }

  async getTasks(userId?: number): Promise<(Task & { assigner: User, assignee: User })[]> {
    return await db.query.tasks.findMany({
      where: userId !== undefined
        ? (t) => or(eq(t.assignedTo, userId), eq(t.assignedBy, userId))
        : undefined,
      with: { assigner: true, assignee: true },
      orderBy: (tasks, { desc }) => [desc(tasks.createdAt)],
    }) as any;
  }

  async getTask(id: number): Promise<Task | undefined> {
    const [task] = await db.select().from(tasks).where(eq(tasks.id, id));
    return task;
  }

  async updateTask(id: number, updates: Partial<InsertTask>): Promise<Task> {
    const [updated] = await db.update(tasks).set(updates).where(eq(tasks.id, id)).returning();
    return updated;
  }

  async deleteTask(id: number): Promise<void> {
    await db.delete(tasks).where(eq(tasks.id, id));
  }

  async createMessage(msg: InsertMessage): Promise<Message> {
    const [created] = await db.insert(messages).values(msg).returning();
    return created;
  }

  async getMessages(): Promise<(Message & { sender: User, receiver: User | null })[]> {
    return await db.query.messages.findMany({
      with: { sender: true, receiver: true },
      orderBy: (messages, { desc }) => [desc(messages.timestamp)],
    }) as any;
  }

  async markMessagesRead(receiverId: number, senderId: number): Promise<number[]> {
    const rows = await db
      .update(messages)
      .set({ isRead: true, messageStatus: "seen" })
      .where(
        and(
          eq(messages.receiverId, receiverId),
          eq(messages.senderId, senderId),
        )
      )
      .returning({ id: messages.id });
    return rows.map(r => r.id);
  }

  async setMessageDelivered(messageId: number): Promise<void> {
    await db
      .update(messages)
      .set({ messageStatus: "delivered" })
      .where(
        and(
          eq(messages.id, messageId),
          eq(messages.messageStatus, "sent"), // only upgrade, never downgrade
        )
      );
  }

  async getUnreadCounts(userId: number): Promise<Record<number, number>> {
    const rows = await db
      .select({
        senderId: messages.senderId,
        count: sql<number>`COUNT(*)`,
      })
      .from(messages)
      .where(
        and(
          eq(messages.receiverId, userId),
          eq(messages.isRead, false),
        )
      )
      .groupBy(messages.senderId);
    const result: Record<number, number> = {};
    for (const row of rows) {
      result[row.senderId] = Number(row.count);
    }
    return result;
  }

  async createAttendance(att: InsertAttendance): Promise<Attendance> {
    const [created] = await db.insert(attendance).values(att).returning();
    return created;
  }

  async getAttendance(): Promise<(Attendance & { staff: User })[]> {
    return await db.query.attendance.findMany({ with: { staff: true } }) as any;
  }

  async createLeaveRequest(req: InsertLeaveRequest): Promise<LeaveRequest> {
    const [created] = await db.insert(leaveRequests).values(req).returning();
    return created;
  }

  async getLeaveRequests(): Promise<(LeaveRequest & { staff: User })[]> {
    return await db.query.leaveRequests.findMany({ with: { staff: true } }) as any;
  }

  async updateLeaveRequest(id: number, status: string): Promise<LeaveRequest> {
    const [updated] = await db.update(leaveRequests).set({ status }).where(eq(leaveRequests.id, id)).returning();
    return updated;
  }

  async deductLeaveBalance(userId: number, leaveType: string): Promise<void> {
    if (leaveType === 'casual_leave') {
      await db.update(users)
        .set({ casualLeave: sql`GREATEST(casual_leave - 1, 0)` })
        .where(eq(users.id, userId));
    } else if (leaveType === 'sick_leave') {
      await db.update(users)
        .set({ sickLeave: sql`GREATEST(sick_leave - 1, 0)` })
        .where(eq(users.id, userId));
    } else if (leaveType === 'comp_off') {
      await db.update(users)
        .set({ compOff: sql`GREATEST(comp_off - 1, 0)` })
        .where(eq(users.id, userId));
    }
  }

  async getCompOffRequests(): Promise<(CompOffRequest & { user: User })[]> {
    const { rows } = await pool.query(
      `SELECT
        c.id, c.user_id as "userId", c.reason, c.status, c.created_at as "createdAt",
        u.id as "u_id", u.name as "u_name", u.email as "u_email",
        u.role as "u_role", u.department as "u_department", u.departments as "u_departments",
        u.status as "u_status",
        u.casual_leave as "u_casualLeave", u.sick_leave as "u_sickLeave", u.comp_off as "u_compOff",
        u.email_notifications as "u_emailNotifications", u.date_of_birth as "u_dateOfBirth",
        u.employee_id as "u_employeeId", u.designation as "u_designation"
       FROM comp_off_requests c
       JOIN users u ON u.id = c.user_id
       ORDER BY c.created_at DESC`
    );
    return rows.map((r: any) => ({
      id: r.id,
      userId: r.userId,
      reason: r.reason,
      status: r.status,
      createdAt: r.createdAt,
      user: {
        id: r.u_id, name: r.u_name, email: r.u_email,
        role: r.u_role, department: r.u_department,
        departments: r.u_departments ?? [r.u_department ?? 'General'],
        status: r.u_status,
        password: '', casualLeave: r.u_casualLeave, sickLeave: r.u_sickLeave, compOff: r.u_compOff,
        emailNotifications: r.u_emailNotifications ?? true,
        dateOfBirth: r.u_dateOfBirth ?? null,
        employeeId: r.u_employeeId ?? null,
        designation: r.u_designation ?? null,
      },
    }));
  }

  async getMyCompOffRequests(userId: number): Promise<CompOffRequest[]> {
    return await db.select().from(compOffRequests).where(eq(compOffRequests.userId, userId));
  }

  async createCompOffRequest(data: InsertCompOffRequest): Promise<CompOffRequest> {
    const [created] = await db.insert(compOffRequests).values(data).returning();
    return created;
  }

  async updateCompOffRequest(id: number, status: string): Promise<CompOffRequest> {
    const [updated] = await db.update(compOffRequests).set({ status }).where(eq(compOffRequests.id, id)).returning();
    return updated;
  }

  async createLog(log: InsertLog): Promise<Log> {
    const [created] = await db.insert(logs).values(log).returning();
    return created;
  }

  async getLogs(): Promise<(Log & { user: User })[]> {
    return await db.query.logs.findMany({
      with: { user: true },
      orderBy: (logs, { desc }) => [desc(logs.timestamp)],
    }) as any;
  }

  // ─── Announcements ──────────────────────────────────────────────────────────

  async getAnnouncements(currentUserId: number): Promise<AnnouncementWithDetails[]> {
    const { rows } = await pool.query(
      `SELECT
        a.id, a.user_id as "userId", a.content, a.attachment_url as "attachmentUrl",
        a.is_pinned as "isPinned", a.created_at as "createdAt",
        u.name as "userName", u.role as "userRole",
        COUNT(DISTINCT al.id)::int AS "likeCount",
        COUNT(DISTINCT ac.id)::int AS "commentCount",
        BOOL_OR(al.user_id = $1) AS "isLiked"
      FROM announcements a
      JOIN users u ON u.id = a.user_id
      LEFT JOIN announcement_likes al ON al.announcement_id = a.id
      LEFT JOIN announcement_comments ac ON ac.announcement_id = a.id
      GROUP BY a.id, u.id
      ORDER BY a.is_pinned DESC, a.created_at DESC`,
      [currentUserId]
    );
    return rows as AnnouncementWithDetails[];
  }

  async createAnnouncement(data: InsertAnnouncement): Promise<Announcement> {
    const { rows } = await pool.query(
      `INSERT INTO announcements (user_id, content, attachment_url, is_pinned)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [data.userId, data.content, data.attachmentUrl ?? null, data.isPinned ?? false]
    );
    const r = rows[0];
    return {
      id: r.id, userId: r.user_id, content: r.content,
      attachmentUrl: r.attachment_url, isPinned: r.is_pinned, createdAt: r.created_at,
    };
  }

  async toggleLike(announcementId: number, userId: number): Promise<{ liked: boolean }> {
    const { rows } = await pool.query(
      `SELECT id FROM announcement_likes WHERE announcement_id = $1 AND user_id = $2`,
      [announcementId, userId]
    );
    if (rows.length > 0) {
      await pool.query(
        `DELETE FROM announcement_likes WHERE announcement_id = $1 AND user_id = $2`,
        [announcementId, userId]
      );
      return { liked: false };
    } else {
      await pool.query(
        `INSERT INTO announcement_likes (announcement_id, user_id) VALUES ($1, $2)`,
        [announcementId, userId]
      );
      return { liked: true };
    }
  }

  async pinAnnouncement(id: number, isPinned: boolean): Promise<Announcement> {
    const { rows } = await pool.query(
      `UPDATE announcements SET is_pinned = $1 WHERE id = $2 RETURNING *`,
      [isPinned, id]
    );
    const r = rows[0];
    return {
      id: r.id, userId: r.user_id, content: r.content,
      attachmentUrl: r.attachment_url, isPinned: r.is_pinned, createdAt: r.created_at,
    };
  }

  async addComment(data: InsertComment): Promise<AnnouncementComment> {
    const { rows } = await pool.query(
      `INSERT INTO announcement_comments (announcement_id, user_id, parent_comment_id, content)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [data.announcementId, data.userId, data.parentCommentId ?? null, data.content]
    );
    const r = rows[0];
    return {
      id: r.id, announcementId: r.announcement_id, userId: r.user_id,
      parentCommentId: r.parent_comment_id, content: r.content, createdAt: r.created_at,
    };
  }

  async getComments(announcementId: number): Promise<CommentWithUser[]> {
    const { rows } = await pool.query(
      `SELECT
        ac.id, ac.announcement_id as "announcementId", ac.user_id as "userId",
        ac.parent_comment_id as "parentCommentId", ac.content, ac.created_at as "createdAt",
        u.name as "userName", u.role as "userRole"
       FROM announcement_comments ac
       JOIN users u ON u.id = ac.user_id
       WHERE ac.announcement_id = $1
       ORDER BY ac.created_at ASC`,
      [announcementId]
    );
    // Build threaded structure
    const map = new Map<number, CommentWithUser>();
    const roots: CommentWithUser[] = [];
    for (const r of rows) {
      map.set(r.id, { ...r, replies: [] });
    }
    for (const r of rows) {
      const node = map.get(r.id)!;
      if (r.parentCommentId && map.has(r.parentCommentId)) {
        map.get(r.parentCommentId)!.replies!.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  async getUserFiles(userId: number): Promise<UserFile[]> {
    return await db.select().from(userFiles)
      .where(eq(userFiles.userId, userId))
      .orderBy(sql`${userFiles.uploadedAt} DESC`);
  }

  async createUserFile(data: InsertUserFile): Promise<UserFile> {
    const [file] = await db.insert(userFiles).values(data).returning();
    return file;
  }

  async getUserFile(id: number): Promise<UserFile | undefined> {
    const [file] = await db.select().from(userFiles).where(eq(userFiles.id, id));
    return file;
  }

  async deleteUserFile(id: number): Promise<void> {
    await db.delete(userFiles).where(eq(userFiles.id, id));
  }

  async getUserStorageUsed(userId: number): Promise<number> {
    const result = await db
      .select({ total: sql<number>`COALESCE(SUM(${userFiles.fileSize}), 0)` })
      .from(userFiles)
      .where(eq(userFiles.userId, userId));
    return Number(result[0]?.total ?? 0);
  }

  async getTaskRemarks(taskId: number): Promise<(TaskRemark & { userName: string; userRole: string })[]> {
    const { rows } = await pool.query(
      `SELECT tr.id, tr.task_id as "taskId", tr.user_id as "userId", tr.message,
              tr.created_at as "createdAt", u.name as "userName", u.role as "userRole"
         FROM task_remarks tr
         JOIN users u ON u.id = tr.user_id
        WHERE tr.task_id = $1
        ORDER BY tr.created_at ASC`,
      [taskId]
    );
    return rows as (TaskRemark & { userName: string; userRole: string })[];
  }

  async createTaskRemark(data: InsertTaskRemark): Promise<TaskRemark> {
    const { rows } = await pool.query(
      `INSERT INTO task_remarks (task_id, user_id, message)
       VALUES ($1, $2, $3) RETURNING id, task_id as "taskId", user_id as "userId", message, created_at as "createdAt"`,
      [data.taskId, data.userId, data.message]
    );
    return rows[0] as TaskRemark;
  }
}

export const storage = new DatabaseStorage();
