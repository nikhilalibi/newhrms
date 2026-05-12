import express, { type Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { pool } from "./db";
import { api } from "@shared/routes";
import { z } from "zod";
import { setupAuth, hashPassword, comparePasswords, safeUser } from "./auth";
import { validatePasswordStrength } from "./security";
import { emitToUser, emitToAll, getOnlineUserIds } from "./socket";
import {
  sendMessageReceivedEmail,
  sendAnnouncementEmail,
  sendLeaveSubmittedEmail,
  sendLeaveStatusEmail,
  sendLeaveForwardedToHREmail,
  sendBirthdayEmail,
  sendHolidayReminderEmail,
} from "./email";
import { notifyTaskAssigned } from "./notifications";
import multer from "multer";
import path from "path";
import fs from "fs";
import { randomUUID } from "crypto";

// configure multer for general file uploads (profile pictures, etc.)
const ALLOWED_GENERAL_MIMETYPES = new Set([
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf',
]);
const upload = multer({
  dest: 'uploads/',
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_GENERAL_MIMETYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type not allowed: ${file.mimetype}`));
    }
  },
});

// configure multer for task attachments — stores to /uploads/tasks/ with original extension
const ALLOWED_TASK_MIMETYPES = new Set([
  'application/pdf',
  'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',        // .xlsx
  'application/msword',       // .doc fallback
  'application/vnd.ms-excel', // .xls fallback
]);

const taskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = 'uploads/tasks';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${randomUUID()}${ext}`);
  },
});

const taskUpload = multer({
  storage: taskStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TASK_MIMETYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, images, DOCX, and XLSX files are allowed'));
    }
  },
});

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated()) return next();
  res.status(401).json({ message: "Unauthorized" });
}

/**
 * Middleware factory that enforces role-based access after authentication.
 * Returns 403 if the authenticated user's role is not in the allowed list.
 * Always chain AFTER requireAuth.
 */
function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!roles.includes(req.user!.role)) {
      return res.status(403).json({
        message: `Access denied. Required role: ${roles.join(" or ")}.`,
      });
    }
    next();
  };
}

function getUserDepts(user: { department?: string; departments?: string[] } | undefined | null): string[] {
  if (!user) return ['General'];
  if (user.departments && user.departments.length > 0) return user.departments;
  return user.department ? [user.department] : ['General'];
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  setupAuth(app);

  // Ensure uploads directory exists
  if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads', { recursive: true });
  }

  // ── Protected file access route ────────────────────────────────────────────
  // Files are NOT exposed via public static routes. All file access requires
  // an authenticated session. Business logic enforces ownership:
  //   - uploads/announcements/* → all authenticated users (company-wide content)
  //   - uploads/tasks/*         → assignee, assigner, admin, or hr only
  //   - uploads/user-files/*    → owner, admin, or hr only
  //   - uploads/*               → admin or hr only (profile/general uploads)
  // Path traversal is prevented by resolving against the uploads directory and
  // checking that the resolved path starts with the allowed base.
  app.get('/api/uploads/{*filePath}', requireAuth, async (req, res) => {
    try {
      // Extract the relative path after /api/uploads/
      const relativePath = ((req.params as any).filePath ?? (req.params as any)[0]) as string;
      if (!relativePath) return res.status(400).json({ message: 'Invalid file path' });

      // Resolve to absolute path within uploads directory only
      const uploadsBase = path.resolve(process.cwd(), 'uploads');
      const filePath = path.resolve(uploadsBase, relativePath);

      // Prevent path traversal — resolved path must start with uploads base
      if (!filePath.startsWith(uploadsBase + path.sep) && filePath !== uploadsBase) {
        return res.status(403).json({ message: 'Access denied' });
      }

      // File must exist
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'File not found' });
      }

      const user = req.user!;
      const role = user.role;
      const pathParts = relativePath.split('/');
      const category = pathParts[0]; // 'announcements', 'tasks', 'user-files', or root

      if (category === 'announcements') {
        // Announcements are visible to all authenticated users — no further check needed
      } else if (category === 'tasks') {
        const filename = pathParts[1];
        if (role !== 'admin' && role !== 'hr') {
          // Check task ownership
          const { rows } = await pool.query(
            `SELECT id FROM tasks WHERE (attachment LIKE $1 OR completion_file LIKE $1)
               AND (assigned_to = $2 OR assigned_by = $2)`,
            [`%${filename}`, user.id]
          );
          if (!rows.length) {
            return res.status(403).json({ message: 'Access denied' });
          }
        }
      } else if (category === 'user-files') {
        if (role !== 'admin' && role !== 'hr') {
          // Check user-file ownership
          const { rows } = await pool.query(
            `SELECT id FROM user_files WHERE file_path LIKE $1 AND user_id = $2`,
            [`%${pathParts[pathParts.length - 1]}`, user.id]
          );
          if (!rows.length) {
            return res.status(403).json({ message: 'Access denied' });
          }
        }
      } else {
        // General uploads (profile pictures etc.) — admin/hr or own uploads only
        if (role !== 'admin' && role !== 'hr') {
          return res.status(403).json({ message: 'Access denied' });
        }
      }

      res.sendFile(filePath);
    } catch (err) {
      console.error('[GET /api/uploads/*]', err);
      res.status(500).json({ message: 'Failed to serve file' });
    }
  });

  app.get(api.users.list.path, requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    const all = await storage.getUsers();
    res.json(all.map(safeUser));
  });

  app.post(api.users.create.path, requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    try {
      // Only admin and HR can create users
      if (!['admin', 'hr'].includes(req.user!.role)) {
        return res.status(403).json({ message: 'Only Admin or HR can create users' });
      }
      const input = api.users.create.input.parse(req.body);
      // HR cannot create admin accounts
      if (req.user!.role === 'hr' && input.role === 'admin') {
        return res.status(403).json({ message: 'HR cannot create Admin accounts' });
      }

      // Enforce strong password
      const pwCheck = validatePasswordStrength(input.password);
      if (!pwCheck.valid) {
        return res.status(400).json({ message: pwCheck.message });
      }

      // Resolve departments array
      // Enforce department rules by role BEFORE applying fallback
      if (['manager', 'director'].includes(input.role!)) {
        const hasExplicitDept =
          (input.departments && input.departments.length > 0) || !!input.department;
        if (!hasExplicitDept) {
          return res.status(400).json({ message: 'Managers and Directors must be assigned at least one department' });
        }
      }

      const depts: string[] = (input.departments && input.departments.length > 0)
        ? input.departments
        : (input.department ? [input.department] : ['General']);

      // Enforce staff single-department rule
      if (input.role === 'staff' && depts.length > 1) {
        return res.status(400).json({ message: 'Staff can only be assigned to one department' });
      }

      const hashedPassword = await hashPassword(input.password);
      const user = await storage.createUser({
        ...input,
        password: hashedPassword,
        department: depts[0],
        departments: depts,
      });
      await storage.createLog({ userId: req.user!.id, action: `Created user ${user.email}` });
      res.status(201).json(safeUser(user));
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      const isUniqueViolation =
        (err as any)?.code === '23505' ||
        (err as any)?.cause?.code === '23505' ||
        (err instanceof Error && err.message.includes('unique constraint'));
      if (isUniqueViolation) {
        return res.status(409).json({ message: 'A user with that email already exists.' });
      }
      throw err;
    }
  });

  app.delete('/api/users/:id', requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    try {
      const callerRole = req.user!.role;
      if (!['admin', 'hr'].includes(callerRole)) {
        return res.status(403).json({ message: 'Only Admin or HR can delete users' });
      }
      const targetUserId = Number(req.params.id);
      if (targetUserId === req.user!.id) {
        return res.status(400).json({ message: 'You cannot delete your own account' });
      }
      const target = await storage.getUser(targetUserId);
      if (!target) return res.status(404).json({ message: 'User not found' });
      // HR cannot delete Admin accounts
      if (callerRole === 'hr' && target.role === 'admin') {
        return res.status(403).json({ message: 'HR cannot delete Admin accounts' });
      }
      await storage.deleteUser(targetUserId);
      await storage.createLog({ userId: req.user!.id, action: `Deleted user ${target.email}` });
      res.json({ message: 'User deleted successfully' });
    } catch (err) {
      console.error('[DELETE /api/users/:id]', err);
      res.status(500).json({ message: 'Failed to delete user' });
    }
  });

  app.patch(api.users.update.path, requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    try {
      const input = api.users.update.input.parse(req.body);
      const targetUserId = Number(req.params.id);
      const callerRole = req.user!.role;
      const callerId = req.user!.id;
      let updates: any = { ...input };

      // HR cannot modify Admin accounts (admins can modify anyone)
      if (callerRole === 'hr' && targetUserId !== callerId) {
        const targetUser = await storage.getUser(targetUserId);
        if (targetUser?.role === 'admin') {
          return res.status(403).json({ message: 'HR cannot modify Admin accounts' });
        }
      }

      // Only admin/HR can change department, departments, employeeId, or designation
      if (!['admin', 'hr'].includes(callerRole)) {
        delete updates.department;
        delete updates.departments;
        delete updates.employeeId;
        delete updates.designation;
      } else if (updates.department || updates.departments) {
        // Resolve departments array when admin/hr updates department info
        const targetUser = await storage.getUser(targetUserId);
        const newRole = updates.role ?? targetUser?.role ?? 'staff';
        const depts: string[] = (updates.departments && updates.departments.length > 0)
          ? updates.departments
          : (updates.department ? [updates.department] : undefined) as string[] | undefined ?? [];

        if (depts.length > 0) {
          if (newRole === 'staff' && depts.length > 1) {
            return res.status(400).json({ message: 'Staff can only be assigned to one department' });
          }
          updates.department = depts[0];
          updates.departments = depts;
        }
      }

      // Admin changing other user's password
      if (input.password && callerRole === 'admin' && callerId !== targetUserId) {
        const targetUser = await storage.getUser(targetUserId);
        if (targetUser?.role === 'admin') {
          return res.status(403).json({ message: "Admin cannot change another Admin's password" });
        }
        const pwCheck = validatePasswordStrength(input.password);
        if (!pwCheck.valid) {
          return res.status(400).json({ message: pwCheck.message });
        }
        updates.password = await hashPassword(input.password);
      } else if (input.password) {
        if (callerId !== targetUserId) {
          return res.status(403).json({ message: "Unauthorized password change" });
        }
        const pwCheck = validatePasswordStrength(input.password);
        if (!pwCheck.valid) {
          return res.status(400).json({ message: pwCheck.message });
        }
        updates.password = await hashPassword(input.password);
      }

      const user = await storage.updateUser(targetUserId, updates);
      await storage.createLog({ userId: callerId, action: `Updated user ${user.email}` });
      res.json(safeUser(user));
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      throw err;
    }
  });

  app.put('/api/users/:id/email', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: 'Only Admin can change email addresses' });
      }
      const targetId = Number(req.params.id);
      const emailSchema = z.string().email("Invalid email format");
      const parsed = emailSchema.safeParse(req.body.email);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.errors[0].message });
      }
      const newEmail = parsed.data.trim().toLowerCase();
      const target = await storage.getUser(targetId);
      if (!target) return res.status(404).json({ message: 'User not found' });
      if (target.email.toLowerCase() === newEmail) {
        return res.status(400).json({ message: 'New email is the same as the current email' });
      }
      const allUsers = await storage.getUsers();
      if (allUsers.find(u => u.email.toLowerCase() === newEmail)) {
        return res.status(409).json({ message: 'Email already in use by another account' });
      }
      const oldEmail = target.email;
      const updated = await storage.updateUser(targetId, { email: newEmail });
      await storage.createLog({ userId: req.user!.id, action: `Changed email of ${target.name} from ${oldEmail} to ${newEmail}` });
      emitToUser(targetId, 'notification', {
        type: 'info',
        title: 'Email Updated',
        message: 'Your email address has been updated by Admin.',
        link: '/profile',
      });
      res.json({ message: 'Email updated successfully', user: updated });
    } catch (err) {
      console.error('[PUT /api/users/:id/email]', err);
      res.status(500).json({ message: 'Failed to update email' });
    }
  });

  app.post("/api/user/change-password", requireAuth, async (req, res) => {
    try {
      const schema = z.object({
        currentPassword: z.string().min(1, "Current password is required"),
        newPassword: z.string().min(8, "New password must be at least 8 characters"),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.errors[0].message });
      }

      const { currentPassword, newPassword } = parsed.data;

      // Enforce strong password policy
      const pwCheck = validatePasswordStrength(newPassword);
      if (!pwCheck.valid) {
        return res.status(400).json({ message: pwCheck.message });
      }

      const user = await storage.getUser(req.user!.id);
      if (!user) return res.status(404).json({ message: "User not found" });

      const isCurrentPasswordValid = await comparePasswords(currentPassword, user.password);
      if (!isCurrentPasswordValid) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }

      if (currentPassword === newPassword) {
        return res.status(400).json({ message: "New password must be different from the current password" });
      }

      const hashedPassword = await hashPassword(newPassword);
      await storage.updateUser(user.id, { password: hashedPassword });
      await storage.createLog({ userId: user.id, action: "Changed own password" });

      res.json({ message: "Password updated successfully" });
    } catch (err) {
      console.error("[POST /api/user/change-password] Error:", err);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // GET /api/tasks/assignees — role-filtered list of users this requester can assign tasks to.
  // Used by the task creation form to avoid unauthorised /api/users calls for non-admin/hr roles.
  app.get('/api/tasks/assignees', requireAuth, async (req, res) => {
    try {
      const { role, id: userId } = req.user!;

      const allUsers = await storage.getUsers();
      const active = allUsers.filter(u => u.status === 'active');

      let assignable: typeof active;

      if (role === 'staff') {
        // Staff can assign only to same-department staff (not themselves)
        const me = await storage.getUser(userId);
        const myDept = me?.department ?? 'General';
        assignable = active.filter(u => u.role === 'staff' && u.department === myDept && u.id !== userId);
      } else if (role === 'admin' || role === 'director') {
        // Can assign to any active user except themselves
        assignable = active.filter(u => u.id !== userId);
      } else if (role === 'hr') {
        // Can assign to staff and managers only
        assignable = active.filter(u => ['staff', 'manager'].includes(u.role));
      } else if (role === 'manager') {
        // Can assign to staff in own departments only
        const me = await storage.getUser(userId);
        const myDepts = getUserDepts(me);
        assignable = active.filter(
          u => u.role === 'staff' && myDepts.includes(u.department ?? '')
        );
      } else {
        assignable = [];
      }

      res.json(assignable.map(safeUser));
    } catch (err) {
      console.error('[GET /api/tasks/assignees]', err);
      res.status(500).json({ message: 'Failed to fetch assignable users' });
    }
  });

  // GET /api/dashboard/task-summary — task health counts for the dashboard widgets.
  // Role-filtered to match GET /api/tasks visibility.
  app.get('/api/dashboard/task-summary', requireAuth, async (req, res) => {
    try {
      const { role, id: userId } = req.user!;

      // Build a WHERE clause fragment that limits the task scope per role
      let scopeClause: string;
      let scopeParams: any[];

      if (role === 'director') {
        // Director sees all tasks
        scopeClause = '1=1';
        scopeParams = [];
      } else if (role === 'manager') {
        // Tasks created by this manager OR assigned to/from them OR in their departments
        const me = await storage.getUser(userId);
        const myDepts = getUserDepts(me);
        if (myDepts.length === 0) {
          scopeClause = '(t.assigned_by = $1 OR t.assigned_to = $1)';
          scopeParams = [userId];
        } else {
          scopeClause = '(t.assigned_by = $1 OR t.assigned_to = $1 OR u.department = ANY($2::text[]))';
          scopeParams = [userId, myDepts];
        }
      } else if (role === 'admin' || role === 'hr') {
        // Admin/HR: only tasks they created or are assigned to
        scopeClause = '(t.assigned_by = $1 OR t.assigned_to = $1)';
        scopeParams = [userId];
      } else {
        // staff — tasks assigned to or created by them
        scopeClause = '(t.assigned_to = $1 OR t.assigned_by = $1)';
        scopeParams = [userId];
      }

      const { rows } = await pool.query(
        `SELECT
           COUNT(*) FILTER (
             WHERE t.due_date < NOW()
               AND t.status NOT IN ('completed','cancelled')
           ) AS overdue,
           COUNT(*) FILTER (
             WHERE t.due_date::date = CURRENT_DATE
               AND t.status NOT IN ('completed','cancelled')
           ) AS "dueToday",
           COUNT(*) FILTER (
             WHERE t.due_date > NOW()
               AND t.due_date <= NOW() + INTERVAL '2 days'
               AND t.status NOT IN ('completed','cancelled')
           ) AS "dueSoon",
           COUNT(*) FILTER (
             WHERE t.is_escalated = TRUE
               AND t.status NOT IN ('completed','cancelled')
           ) AS escalated
         FROM tasks t
         LEFT JOIN users u ON u.id = t.assigned_to
         WHERE ${scopeClause}`,
        scopeParams,
      );

      const row = rows[0] ?? {};
      res.json({
        overdue:  parseInt(row.overdue  ?? '0', 10),
        dueToday: parseInt(row.dueToday ?? '0', 10),
        dueSoon:  parseInt(row.dueSoon  ?? '0', 10),
        escalated:parseInt(row.escalated ?? '0', 10),
      });
    } catch (err) {
      console.error('[GET /api/dashboard/task-summary]', err);
      res.status(500).json({ message: 'Failed to fetch task summary' });
    }
  });

  app.get(api.tasks.list.path, requireAuth, async (req, res) => {
    try {
      const userId = req.user!.id;
      const role = req.user!.role;

      // Director: sees all tasks
      if (role === 'director') {
        return res.json(await storage.getTasks());
      }

      // Manager: tasks they created, tasks assigned to them, and tasks in their departments
      if (role === 'manager') {
        const allTasks = await storage.getTasks();
        const me = await storage.getUser(userId);
        const myDepts = getUserDepts(me);
        const filtered = allTasks.filter(t =>
          t.assignedBy === userId ||
          t.assignedTo === userId ||
          myDepts.includes((t as any).assignee?.department ?? '')
        );
        return res.json(filtered);
      }

      // Admin/HR: only tasks assigned to or created by them
      if (role === 'admin' || role === 'hr') {
        return res.json(await storage.getTasks(userId));
      }

      // Staff: tasks assigned to or created by them
      res.json(await storage.getTasks(userId));
    } catch (err) {
      console.error("[GET /api/tasks] Error:", err);
      res.status(500).json({ message: "Failed to fetch tasks" });
    }
  });

  app.post(api.tasks.create.path, requireAuth, async (req, res) => {
    // All authenticated users can create tasks; specific role restrictions enforced below
    try {
      console.log("[POST /api/tasks] body:", JSON.stringify(req.body));
      // Always inject assignedBy from the authenticated session before schema parsing
      const input = api.tasks.create.input.parse({
        ...req.body,
        assignedBy: req.user!.id,
      });
      console.log("[POST /api/tasks] parsed input:", JSON.stringify(input));

      // ── Staff: can only assign to same-department staff ───────────────────
      if (req.user!.role === 'staff') {
        const assignee = await storage.getUser(input.assignedTo);
        const me = await storage.getUser(req.user!.id);
        if (!assignee || assignee.role !== 'staff') {
          return res.status(403).json({ message: "Staff can only assign tasks to other staff members" });
        }
        if (assignee.id === req.user!.id) {
          return res.status(403).json({ message: "Cannot assign a task to yourself" });
        }
        const myDept = me?.department ?? 'General';
        if (assignee.department !== myDept) {
          return res.status(403).json({ message: "Staff can only assign tasks to staff in their own department" });
        }
      }

      // ── Manager can only assign to staff in their own department ──────────
      if (req.user!.role === 'manager') {
        const assignee = await storage.getUser(input.assignedTo);
        const managerUser = await storage.getUser(req.user!.id);
        if (!assignee || assignee.role !== 'staff') {
          return res.status(403).json({ message: "Managers can only assign tasks to staff members" });
        }
        const managerDepts = managerUser?.departments ?? (managerUser?.department ? [managerUser.department] : ['General']);
        if (!managerDepts.includes(assignee.department)) {
          return res.status(403).json({ message: "Managers can only assign tasks to staff in their department" });
        }
      }

      // ── HR can only assign to managers and staff ──────────────────────────
      if (req.user!.role === 'hr') {
        const assignee = await storage.getUser(input.assignedTo);
        if (!assignee || !['staff', 'manager'].includes(assignee.role)) {
          return res.status(403).json({ message: "HR can only assign tasks to managers and staff" });
        }
      }

      const task = await storage.createTask(input);
      await storage.createLog({ userId: req.user!.id, action: `Created task: ${task.title}` });

      // Trigger the full notification workflow (in-app + email + reminder scheduling)
      notifyTaskAssigned({
        id: task.id,
        title: task.title,
        description: task.description,
        priority: task.priority,
        dueDate: task.dueDate ?? null,
        assignedTo: task.assignedTo,
        assignedBy: task.assignedBy,
      }).catch((err) => console.error("[routes] notifyTaskAssigned failed:", err));

      res.status(201).json(task);
    } catch (err) {
      if (err instanceof z.ZodError) {
        console.error("[POST /api/tasks] Zod validation error:", JSON.stringify(err.errors));
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      console.error("[POST /api/tasks] Error:", err);
      res.status(500).json({ message: "Failed to create task" });
    }
  });

  app.patch(api.tasks.update.path, requireAuth, async (req, res) => {
    try {
      const existing = await storage.getTask(Number(req.params.id));
      if (!existing) return res.status(404).json({ message: "Task not found" });

      const role   = req.user!.role;
      const userId = req.user!.id;

      const isAdminOrHR   = role === 'admin' || role === 'hr';
      const isCreator     = existing.assignedBy === userId;
      const isAssignee    = existing.assignedTo === userId;
      const isDirector    = role === 'director';
      let isManagerAccess = false;
      if (role === 'manager') {
        const assignee = await storage.getUser(existing.assignedTo);
        const me = await storage.getUser(userId);
        const myDepts = getUserDepts(me);
        isManagerAccess = myDepts.includes(assignee?.department ?? '');
      }
      const input = api.tasks.update.input.parse(req.body);

      if (!isAdminOrHR && !isCreator && !isAssignee && !isDirector && !isManagerAccess) {
        return res.status(403).json({ message: "You do not have permission to update this task" });
      }

      // Assignee who is not creator/manager/director/admin can only update status
      if (isAssignee && !isCreator && !isAdminOrHR && !isDirector && !isManagerAccess) {
        const allowedFields = new Set(['status', 'completionFile']);
        const bodyKeys = Object.keys(req.body);
        const forbidden = bodyKeys.filter(k => !allowedFields.has(k));
        if (forbidden.length > 0) {
          return res.status(403).json({ message: "You can only update the task status" });
        }
      }

      const task = await storage.updateTask(Number(req.params.id), input);
      await storage.createLog({ userId: req.user!.id, action: `Updated task: ${task.title}` });
      // Notify task creator when assignee updates status
      if (input.status && existing && existing.assignedBy !== req.user!.id) {
        emitToUser(existing.assignedBy, "notification", {
          id: randomUUID(),
          type: "task_updated",
          message: `${req.user!.name} updated task "${task.title}" → ${input.status}`,
          timestamp: new Date().toISOString(),
          link: "/tasks",
          read: false,
        });
      }
      res.json(task);
    } catch (err) {
      if (err instanceof z.ZodError) {
        console.error("[PATCH /api/tasks/:id] Zod error:", JSON.stringify(err.errors));
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      console.error("[PATCH /api/tasks/:id] Error:", err);
      res.status(500).json({ message: "Failed to update task" });
    }
  });

  // Delete task — creator, admin, director, or manager of assignee's department
  app.delete('/api/tasks/:id', requireAuth, async (req, res) => {
    try {
      const task = await storage.getTask(Number(req.params.id));
      if (!task) return res.status(404).json({ message: "Task not found" });
      const role       = req.user!.role;
      const userId     = req.user!.id;
      const isCreator  = task.assignedBy === userId;
      const isAdmin    = role === 'admin';
      const isDirector = role === 'director';
      let isManagerAccess = false;
      if (role === 'manager') {
        const assignee = await storage.getUser(task.assignedTo);
        const me = await storage.getUser(userId);
        const myDepts = getUserDepts(me);
        isManagerAccess = myDepts.includes(assignee?.department ?? '');
      }
      if (!isCreator && !isAdmin && !isDirector && !isManagerAccess) {
        return res.status(403).json({ message: "You do not have permission to delete this task" });
      }
      await storage.deleteTask(task.id);
      await storage.createLog({ userId: req.user!.id, action: `Deleted task: ${task.title}` });
      emitToUser(task.assignedTo, "notification", {
        id: randomUUID(),
        type: "task_deleted",
        message: `${req.user!.name} deleted task "${task.title}"`,
        timestamp: new Date().toISOString(),
        link: "/tasks",
        read: false,
      });
      res.json({ message: "Task deleted" });
    } catch (err) {
      console.error("[DELETE /api/tasks/:id] Error:", err);
      res.status(500).json({ message: "Failed to delete task" });
    }
  });

  // GET /api/tasks/:id/remarks — fetch all remarks for a task
  app.get('/api/tasks/:id/remarks', requireAuth, async (req, res) => {
    try {
      const taskId = Number(req.params.id);
      const task = await storage.getTask(taskId);
      if (!task) return res.status(404).json({ message: "Task not found" });
      const remarks = await storage.getTaskRemarks(taskId);
      res.json(remarks);
    } catch (err) {
      console.error("[GET /api/tasks/:id/remarks] Error:", err);
      res.status(500).json({ message: "Failed to fetch remarks" });
    }
  });

  // POST /api/tasks/:id/remarks — add a remark to a task
  app.post('/api/tasks/:id/remarks', requireAuth, async (req, res) => {
    try {
      const taskId = Number(req.params.id);
      const { message } = req.body;
      if (!message || !String(message).trim()) {
        return res.status(400).json({ message: "Message is required" });
      }
      const task = await storage.getTask(taskId);
      if (!task) return res.status(404).json({ message: "Task not found" });
      const remark = await storage.createTaskRemark({
        taskId,
        userId: req.user!.id,
        message: String(message).trim(),
      });
      // Notify relevant parties about the new remark
      const notifyIds = new Set<number>([task.assignedBy, task.assignedTo]);
      notifyIds.delete(req.user!.id);
      for (const uid of notifyIds) {
        emitToUser(uid, "notification", {
          id: randomUUID(),
          type: "task_remark",
          message: `${req.user!.name} added a remark on task "${task.title}"`,
          timestamp: new Date().toISOString(),
          link: "/tasks",
          read: false,
        });
      }
      res.status(201).json(remark);
    } catch (err) {
      console.error("[POST /api/tasks/:id/remarks] Error:", err);
      res.status(500).json({ message: "Failed to add remark" });
    }
  });

  // HR/Admin manual leave adjustment
  app.post('/api/leave/adjust', requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    if (!['hr', 'admin'].includes(req.user!.role)) {
      return res.status(403).json({ message: "Only HR or Admin can adjust leave balances" });
    }
    const { employeeId, leaveType, days, reason } = req.body;
    if (!employeeId || !leaveType || !days || !reason?.trim()) {
      return res.status(400).json({ message: "employeeId, leaveType, days, and reason are required" });
    }
    const daysNum = Number(days);
    if (isNaN(daysNum) || daysNum <= 0) {
      return res.status(400).json({ message: "Days must be a positive number" });
    }
    try {
      const employee = await storage.getUser(Number(employeeId));
      if (!employee) return res.status(404).json({ message: "Employee not found" });
      // Prevent going negative
      const currentBalance =
        leaveType === 'CL' ? (employee.casualLeave ?? 0) :
        leaveType === 'SL' ? (employee.sickLeave ?? 0) :
        (employee.compOff ?? 0);
      if (currentBalance < daysNum) {
        return res.status(400).json({ message: `Insufficient balance. Current ${leaveType}: ${currentBalance} day(s)` });
      }
      const updates: Record<string, number> =
        leaveType === 'CL' ? { casualLeave: currentBalance - daysNum } :
        leaveType === 'SL' ? { sickLeave: currentBalance - daysNum } :
        { compOff: currentBalance - daysNum };
      await storage.updateUser(employee.id, updates as any);
      // Audit log
      await storage.createLog({
        userId: req.user!.id,
        action: `LEAVE_ADJUST | Employee: ${employee.name} | Type: ${leaveType} | -${daysNum} day(s) | Reason: ${reason} | By: ${req.user!.name}`,
      });
      // Notify employee
      emitToUser(employee.id, "notification", {
        id: randomUUID(),
        type: "leave_adjusted",
        message: `HR deducted ${daysNum} day(s) of ${leaveType} leave. Reason: ${reason}`,
        timestamp: new Date().toISOString(),
        link: "/dashboard",
        read: false,
      });
      res.json({ message: `Deducted ${daysNum} day(s) of ${leaveType} from ${employee.name}` });
    } catch (err) {
      console.error("[POST /api/leave/adjust] Error:", err);
      res.status(500).json({ message: "Failed to adjust leave balance" });
    }
  });

  app.get(api.messages.list.path, requireAuth, async (req, res) => {
    const userId = req.user!.id;
    const role   = req.user!.role;
    const all    = await storage.getMessages();

    // Admin and HR may see all messages for moderation/support.
    // All other roles see only messages they sent or received.
    const visible = (role === 'admin' || role === 'hr')
      ? all
      : all.filter(m => m.senderId === userId || m.receiverId === userId || m.isBroadcast);

    res.json(visible);
  });

  // Unread message counts per sender for current user
  app.get('/api/messages/unread-counts', requireAuth, async (req, res) => {
    const counts = await storage.getUnreadCounts(req.user!.id);
    res.json(counts);
  });

  // Mark messages from a specific sender as read
  app.post('/api/messages/mark-read', requireAuth, async (req, res) => {
    const { senderId } = req.body;
    if (!senderId || typeof senderId !== 'number') {
      return res.status(400).json({ message: 'senderId required' });
    }
    const seenIds = await storage.markMessagesRead(req.user!.id, senderId);
    // Notify the original sender that their messages have been seen
    if (seenIds.length > 0) {
      emitToUser(senderId, "message_seen", {
        messageIds: seenIds,
        seenBy: req.user!.id,
      });
    }
    res.json({ ok: true });
  });

  app.post(api.messages.create.path, requireAuth, async (req, res) => {
    try {
      const input = api.messages.create.input.parse({
        ...req.body,
        // Always derive senderId from authenticated session — never trust client
        senderId: req.user!.id,
      });
      let message = await storage.createMessage(input);
      const notif = {
        id: randomUUID(),
        type: "message_received" as const,
        message: `You have a new message from ${req.user!.name}`,
        senderName: req.user!.name,
        senderRole: req.user!.role,
        timestamp: new Date().toISOString(),
        link: "/messages",
        read: false,
      };
      if (message.isBroadcast) {
        emitToAll("notification", notif);
      } else if (message.receiverId) {
        // If receiver is currently online, upgrade status to 'delivered'
        const receiverId = message.receiverId;
        const onlineIds = getOnlineUserIds();
        if (onlineIds.includes(receiverId)) {
          await storage.setMessageDelivered(message.id);
          message = { ...message, messageStatus: "delivered" };
        }
        emitToUser(receiverId, "notification", notif);
        // Deliver the message via socket so receiver sees it in real-time
        emitToUser(receiverId, "new_message", message);
        // Send email notification to receiver (non-blocking)
        const receiver = await storage.getUser(receiverId);
        if (receiver?.email && receiver.emailNotifications) {
          sendMessageReceivedEmail(receiver.email, receiver.name, req.user!.name);
        }
      }
      res.status(201).json(message);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      throw err;
    }
  });

  app.get(api.attendance.list.path, requireAuth, async (req, res) => {
    const all = await storage.getAttendance();
    const role = req.user!.role;
    if (['manager', 'director'].includes(role)) {
      const me = await storage.getUser(req.user!.id);
      const myDepts = getUserDepts(me);
      return res.json(all.filter(r => myDepts.includes((r as any).staff?.department ?? '')));
    }
    if (role === 'staff') {
      return res.json(all.filter(r => r.staffId === req.user!.id));
    }
    res.json(all);
  });

  app.post(api.attendance.mark.path, requireAuth, async (req, res) => {
    try {
      const input = api.attendance.mark.input.parse(req.body);
      const record = await storage.createAttendance(input);
      res.status(201).json(record);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      throw err;
    }
  });

  app.get(api.leaveRequests.list.path, requireAuth, async (req, res) => {
    const all = await storage.getLeaveRequests();
    const role = req.user!.role;
    if (['manager', 'director'].includes(role)) {
      const me = await storage.getUser(req.user!.id);
      const myDepts = getUserDepts(me);
      return res.json(all.filter(r => myDepts.includes((r as any).staff?.department ?? '')));
    }
    if (role === 'staff') {
      return res.json(all.filter(r => r.staffId === req.user!.id));
    }
    res.json(all);
  });

  app.post(api.leaveRequests.create.path, requireAuth, async (req, res) => {
    try {
      const input = api.leaveRequests.create.input.parse({
        ...req.body,
        // Always derive staffId from authenticated session — never trust client
        staffId: req.user!.id,
      });
      // Always start with pending_manager regardless of what client sent
      input.status = 'pending_manager';

      // Validate leave balance
      const applicant = await storage.getUser(req.user!.id);
      if (applicant) {
        const leaveType = input.leaveType || 'casual_leave';
        if (leaveType === 'casual_leave' && (applicant.casualLeave ?? 0) <= 0) {
          return res.status(400).json({ message: 'No Casual Leave balance remaining' });
        }
        if (leaveType === 'sick_leave' && (applicant.sickLeave ?? 0) <= 0) {
          return res.status(400).json({ message: 'No Sick Leave balance remaining' });
        }
        if (leaveType === 'comp_off' && (applicant.compOff ?? 0) <= 0) {
          return res.status(400).json({ message: 'No Comp Off balance remaining' });
        }
      }

      // HR leave routes to Director; everyone else to Manager
      if (applicant?.role === 'hr') {
        input.status = 'pending_director';
      } else {
        input.status = 'pending_manager';
      }

      const request = await storage.createLeaveRequest(input);

      // Notify relevant approvers (socket + email)
      try {
        if (applicant) {
          const allUsers = await storage.getUsers();
          if (applicant.role === 'hr') {
            // Notify all directors
            const directors = allUsers.filter(u => u.role === 'director');
            for (const dir of directors) {
              emitToUser(dir.id, 'notification', {
                id: randomUUID(),
                type: 'leave_status_changed',
                message: `${applicant.name} (HR) applied for leave — awaiting your approval`,
                timestamp: new Date().toISOString(),
                link: '/leaves',
                read: false,
              });
              sendLeaveSubmittedEmail(
                dir.email, dir.name, applicant.name,
                input.leaveType ?? 'casual_leave',
                String(input.startDate), String(input.endDate),
                input.reason,
              );
            }
          } else {
            // Notify managers whose departments include the applicant's department
            const managers = allUsers.filter(u => {
              if (u.role !== 'manager') return false;
              const mgrDepts = getUserDepts(u);
              return mgrDepts.includes(applicant.department ?? '');
            });
            for (const mgr of managers) {
              emitToUser(mgr.id, 'notification', {
                id: randomUUID(),
                type: 'leave_status_changed',
                message: `${applicant.name} applied for leave — awaiting your approval`,
                timestamp: new Date().toISOString(),
                link: '/leaves',
                read: false,
              });
              sendLeaveSubmittedEmail(
                mgr.email, mgr.name, applicant.name,
                input.leaveType ?? 'casual_leave',
                String(input.startDate), String(input.endDate),
                input.reason,
              );
            }
          }
        }
      } catch (_) { /* non-critical */ }

      res.status(201).json(request);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      throw err;
    }
  });

  app.get('/api/leaves/department', requireAuth, async (req, res) => {
    if (!['manager', 'director'].includes(req.user!.role)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    try {
      const managerUser = await storage.getUser(req.user!.id);
      const depts = getUserDepts(managerUser);
      const { rows } = await pool.query(
        `SELECT
          lr.id, lr.staff_id as "staffId", lr.start_date as "startDate",
          lr.end_date as "endDate", lr.reason, lr.status,
          u.id as "u_id", u.name as "u_name", u.email as "u_email",
          u.role as "u_role", u.department as "u_department", u.status as "u_status"
         FROM leave_requests lr
         JOIN users u ON u.id = lr.staff_id
         WHERE u.department = ANY($1::text[]) AND u.id != $2
         ORDER BY lr.id DESC`,
        [depts, req.user!.id]
      );
      const formatted = rows.map((r: any) => ({
        id: r.id,
        staffId: r.staffId,
        startDate: r.startDate,
        endDate: r.endDate,
        reason: r.reason,
        status: r.status,
        staff: {
          id: r.u_id, name: r.u_name, email: r.u_email,
          role: r.u_role, department: r.u_department, status: r.u_status, password: '',
        },
      }));
      res.json(formatted);
    } catch (err) {
      console.error('[GET /api/leaves/department]', err);
      res.status(500).json({ message: 'Failed to fetch department leaves' });
    }
  });

  app.patch(api.leaveRequests.updateStatus.path, requireAuth, async (req, res) => {
    try {
      const { status } = api.leaveRequests.updateStatus.input.parse(req.body);
      const leaveId = Number(req.params.id);
      const actorRole = req.user!.role;

      // Fetch current leave + staff info for validation
      const { rows: current } = await pool.query(
        `SELECT lr.*, u.department as staff_dept FROM leave_requests lr
         JOIN users u ON u.id = lr.staff_id WHERE lr.id = $1`,
        [leaveId]
      );
      if (!current.length) return res.status(404).json({ message: 'Leave request not found' });
      const currentLeave = current[0];
      const currentStatus: string = currentLeave.status;

      // ── Director enforcement ────────────────────────────────────────────
      if (actorRole === 'director') {
        if (currentStatus !== 'pending_director') {
          return res.status(400).json({ message: 'Director can only act on leaves pending director approval' });
        }
        if (status !== 'approved' && status !== 'rejected') {
          return res.status(400).json({ message: 'Director can only approve or reject leave requests' });
        }
        const directorUser = await storage.getUser(req.user!.id);
        const dirDepts = getUserDepts(directorUser);
        if (!dirDepts.includes(currentLeave.staff_dept)) {
          return res.status(403).json({ message: 'Access denied: staff is not in your department' });
        }
      }

      // ── Manager enforcement ─────────────────────────────────────────────
      if (actorRole === 'manager') {
        const managerUser = await storage.getUser(req.user!.id);
        // Cannot approve own leave
        if (currentLeave.staff_id === req.user!.id) {
          return res.status(403).json({ message: 'You cannot approve your own leave' });
        }
        // Must be in manager's departments array
        const mgrDepts = getUserDepts(managerUser);
        if (!mgrDepts.includes(currentLeave.staff_dept)) {
          return res.status(403).json({ message: 'Access denied: different department' });
        }
        // Manager can only transition: pending_manager → pending_hr or rejected
        if (status === 'pending_hr' && currentStatus !== 'pending_manager') {
          return res.status(400).json({ message: 'Can only forward leaves that are pending manager approval' });
        }
        if (status !== 'pending_hr' && status !== 'rejected') {
          return res.status(400).json({ message: 'Manager can only forward to HR or reject' });
        }
      }

      // ── HR enforcement ──────────────────────────────────────────────────
      if (actorRole === 'hr') {
        if (status === 'approved' && currentStatus !== 'pending_hr') {
          return res.status(400).json({ message: 'Cannot approve: leave is still waiting for manager approval' });
        }
      }

      const request = await storage.updateLeaveRequest(leaveId, status);
      await storage.createLog({ userId: req.user!.id, action: `Updated leave request ${request.id} to ${status}` });

      // Deduct leave balance when HR finally approves
      if (status === 'approved') {
        try {
          const leaveType = (currentLeave.leave_type as string) || 'casual_leave';
          await storage.deductLeaveBalance(currentLeave.staff_id, leaveType);
        } catch (_) { /* non-critical */ }
      }

      // Notification message per status
      const statusMessages: Record<string, string> = {
        pending_hr: 'Your leave request has been approved by your manager and sent to HR',
        pending_director: 'Your leave request is pending Director approval',
        approved: 'Your leave request has been approved',
        rejected: 'Your leave request has been rejected',
      };
      const notifMessage = statusMessages[status] ?? `Your leave request status changed to ${status}`;

      emitToUser(request.staffId, 'notification', {
        id: randomUUID(),
        type: 'leave_status_changed',
        message: notifMessage,
        timestamp: new Date().toISOString(),
        link: '/leaves',
        read: false,
      });

      // Email staff about their leave status change
      try {
        const staffUser = await storage.getUser(currentLeave.staff_id);
        if (staffUser) {
          sendLeaveStatusEmail(
            staffUser.email, staffUser.name, status,
            currentLeave.leave_type,
            String(currentLeave.start_date), String(currentLeave.end_date),
            req.user!.name,
          );
        }
      } catch (_) { /* non-critical */ }

      // When manager forwards to HR, notify HR users (socket + email)
      if (status === 'pending_hr') {
        try {
          const allUsers = await storage.getUsers();
          const hrUsers = allUsers.filter(u => u.role === 'hr');
          const staffForHR = await storage.getUser(currentLeave.staff_id);
          for (const hr of hrUsers) {
            emitToUser(hr.id, 'notification', {
              id: randomUUID(),
              type: 'leave_status_changed',
              message: `A leave request is awaiting your final approval`,
              timestamp: new Date().toISOString(),
              link: '/leaves',
              read: false,
            });
            if (staffForHR) {
              sendLeaveForwardedToHREmail(
                hr.email, hr.name, staffForHR.name,
                currentLeave.leave_type,
                String(currentLeave.start_date), String(currentLeave.end_date),
              );
            }
          }
        } catch (_) { /* non-critical */ }
      }

      res.json(request);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message, field: err.errors[0].path.join('.') });
      }
      throw err;
    }
  });

  app.get(api.logs.list.path, requireAuth, requireRole('admin'), async (req, res) => {
    if (req.user!.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied — admin only' });
    }
    const logs = await storage.getLogs();
    // Strip password from embedded user objects
    const safeLogs = logs.map((log: any) => ({
      ...log,
      user: log.user ? safeUser(log.user) : null,
    }));
    res.json(safeLogs);
  });

  // ─── Announcement routes ────────────────────────────────────────────────────

  const ALLOWED_ANN_MIMETYPES = new Set([
    'application/pdf',
    'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
  ]);

  const annStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = 'uploads/announcements';
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, `${randomUUID()}${ext}`);
    },
  });

  const annUpload = multer({
    storage: annStorage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_ANN_MIMETYPES.has(file.mimetype)) cb(null, true);
      else cb(new Error('Only images, PDF, and DOCX files are allowed'));
    },
  });

  app.post('/api/announcements/upload', requireAuth, (req, res) => {
    annUpload.single('file')(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message || 'Upload failed' });
      if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
      res.json({ url: `/api/uploads/announcements/${req.file.filename}`, originalName: req.file.originalname });
    });
  });

  app.get('/api/announcements', requireAuth, async (req, res) => {
    try {
      const list = await storage.getAnnouncements(req.user!.id);
      res.json(list);
    } catch (err) {
      console.error('[GET /api/announcements]', err);
      res.status(500).json({ message: 'Failed to fetch announcements' });
    }
  });

  app.post('/api/announcements', requireAuth, async (req, res) => {
    try {
      const { content, attachmentUrl, isPinned } = req.body;
      if (!content || typeof content !== 'string' || !content.trim()) {
        return res.status(400).json({ message: 'Content is required' });
      }
      const ann = await storage.createAnnouncement({
        userId: req.user!.id,
        content: content.trim(),
        attachmentUrl: attachmentUrl ?? null,
        isPinned: isPinned ?? false,
      });
      await storage.createLog({ userId: req.user!.id, action: `Posted announcement #${ann.id}` });
      emitToAll('notification', {
        id: randomUUID(),
        type: 'announcement',
        message: `${req.user!.name} posted a new announcement`,
        userName: req.user!.name,
        timestamp: new Date().toISOString(),
        link: '/announcements',
        read: false,
      });
      // Bulk email to all users with emailNotifications enabled (non-blocking)
      const posterName = req.user!.name;
      const posterUserId = req.user!.id;
      const preview = ann.content;
      storage.getUsers().then(allUsers => {
        allUsers.forEach(u => {
          if (u.id !== posterUserId && u.email && u.emailNotifications) {
            sendAnnouncementEmail(u.email, u.name, posterName, preview);
          }
        });
      }).catch(err => console.error('[email] Failed to fetch users for announcement emails:', err));
      res.status(201).json(ann);
    } catch (err) {
      console.error('[POST /api/announcements]', err);
      res.status(500).json({ message: 'Failed to create announcement' });
    }
  });

  app.post('/api/announcements/:id/like', requireAuth, async (req, res) => {
    try {
      const result = await storage.toggleLike(Number(req.params.id), req.user!.id);
      res.json(result);
    } catch (err) {
      console.error('[POST /api/announcements/:id/like]', err);
      res.status(500).json({ message: 'Failed to toggle like' });
    }
  });

  app.post('/api/announcements/:id/comment', requireAuth, async (req, res) => {
    try {
      const { content, parentCommentId } = req.body;
      if (!content || typeof content !== 'string' || !content.trim()) {
        return res.status(400).json({ message: 'Comment content is required' });
      }
      const comment = await storage.addComment({
        announcementId: Number(req.params.id),
        userId: req.user!.id,
        content: content.trim(),
        parentCommentId: parentCommentId ?? null,
      });
      res.status(201).json(comment);
    } catch (err) {
      console.error('[POST /api/announcements/:id/comment]', err);
      res.status(500).json({ message: 'Failed to add comment' });
    }
  });

  app.get('/api/announcements/:id/comments', requireAuth, async (req, res) => {
    try {
      const comments = await storage.getComments(Number(req.params.id));
      res.json(comments);
    } catch (err) {
      console.error('[GET /api/announcements/:id/comments]', err);
      res.status(500).json({ message: 'Failed to fetch comments' });
    }
  });

  app.patch('/api/announcements/:id/pin', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ message: 'Only admins can pin announcements' });
      }
      const announcements = await storage.getAnnouncements(req.user!.id);
      const ann = announcements.find(a => a.id === Number(req.params.id));
      if (!ann) return res.status(404).json({ message: 'Announcement not found' });
      const updated = await storage.pinAnnouncement(Number(req.params.id), !ann.isPinned);
      res.json(updated);
    } catch (err) {
      console.error('[PATCH /api/announcements/:id/pin]', err);
      res.status(500).json({ message: 'Failed to update pin' });
    }
  });

  // ───────────────────────────────────────────────────────────────────────────

  // Task-specific file upload (PDF, images, DOCX, XLSX → /uploads/tasks/)
  app.post('/api/tasks/upload', requireAuth, (req, res) => {
    taskUpload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: err.message || "File upload failed" });
      }
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      const fileUrl = `/api/uploads/tasks/${req.file.filename}`;
      res.json({ url: fileUrl, originalName: req.file.originalname, size: req.file.size });
    });
  });

  // General file uploads (images/PDF only, 5 MB max)
  app.post('/api/upload', requireAuth, (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: err.message || "File upload failed" });
      }
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }
      const fileUrl = `/api/uploads/${req.file.filename}`;
      res.json({ url: fileUrl });
    });
  });

  // ─── Leave balance ────────────────────────────────────────────────────────────

  app.get('/api/leave-balance', requireAuth, async (req, res) => {
    try {
      const user = await storage.getUser(req.user!.id);
      if (!user) return res.status(404).json({ message: 'User not found' });
      res.json({
        casualLeave: user.casualLeave ?? 12,
        sickLeave: user.sickLeave ?? 12,
        compOff: user.compOff ?? 0,
      });
    } catch (err) {
      console.error('[GET /api/leave-balance]', err);
      res.status(500).json({ message: 'Failed to fetch leave balance' });
    }
  });

  // ─── Comp Off Requests ───────────────────────────────────────────────────────

  app.get('/api/comp-off-requests', requireAuth, async (req, res) => {
    try {
      const actorRole = req.user!.role;
      if (actorRole === 'hr' || actorRole === 'admin') {
        const requests = await storage.getCompOffRequests();
        return res.json(requests);
      }
      // Staff / manager see only their own
      const requests = await storage.getMyCompOffRequests(req.user!.id);
      res.json(requests);
    } catch (err) {
      console.error('[GET /api/comp-off-requests]', err);
      res.status(500).json({ message: 'Failed to fetch comp off requests' });
    }
  });

  app.post('/api/comp-off-requests', requireAuth, async (req, res) => {
    try {
      const schema = z.object({ reason: z.string().min(1, 'Reason is required') });
      const { reason } = schema.parse(req.body);
      const request = await storage.createCompOffRequest({
        userId: req.user!.id,
        reason,
        status: 'pending',
      });
      await storage.createLog({ userId: req.user!.id, action: `Applied for comp off` });
      // Notify HR
      try {
        const allUsers = await storage.getUsers();
        const hrUsers = allUsers.filter(u => u.role === 'hr');
        for (const hr of hrUsers) {
          emitToUser(hr.id, 'notification', {
            id: randomUUID(),
            type: 'leave_status_changed',
            message: `${req.user!.name} applied for a Comp Off`,
            timestamp: new Date().toISOString(),
            link: '/leaves',
            read: false,
          });
        }
      } catch (_) { /* non-critical */ }
      res.status(201).json(request);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error('[POST /api/comp-off-requests]', err);
      res.status(500).json({ message: 'Failed to submit comp off request' });
    }
  });

  app.patch('/api/comp-off-requests/:id/status', requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    try {
      if (!['hr', 'admin'].includes(req.user!.role)) {
        return res.status(403).json({ message: 'Only HR or Admin can manage comp off requests' });
      }
      const schema = z.object({ status: z.enum(['approved', 'rejected']) });
      const { status } = schema.parse(req.body);
      const request = await storage.updateCompOffRequest(Number(req.params.id), status);
      await storage.createLog({ userId: req.user!.id, action: `Comp off request ${request.id} ${status}` });

      // If approved, increase comp_off balance by 1
      if (status === 'approved') {
        try {
          const { pool } = await import('./db');
          await pool.query(
            `UPDATE users SET comp_off = comp_off + 1 WHERE id = $1`,
            [request.userId]
          );
        } catch (_) { /* non-critical */ }
      }

      // Notify the user
      emitToUser(request.userId, 'notification', {
        id: randomUUID(),
        type: 'leave_status_changed',
        message: status === 'approved'
          ? 'Your Comp Off request has been approved! Balance updated.'
          : 'Your Comp Off request has been rejected.',
        timestamp: new Date().toISOString(),
        link: '/leaves',
        read: false,
      });

      res.json(request);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error('[PATCH /api/comp-off-requests/:id/status]', err);
      res.status(500).json({ message: 'Failed to update comp off request' });
    }
  });

  // ─────────────────────────────────────────────────────────────────────────────

  // ─── Personal File Storage ─────────────────────────────────────────────────

  const ALLOWED_FILE_MIMETYPES = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/msword',
    'application/vnd.ms-excel',
    'image/jpeg', 'image/jpg', 'image/png',
    'text/plain',
  ]);

  const STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GB per user

  const userFileStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = 'uploads/user-files';
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, `${randomUUID()}${ext}`);
    },
  });

  const userFileUpload = multer({
    storage: userFileStorage,
    limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_FILE_MIMETYPES.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Only PDF, DOCX, XLSX, JPG, PNG, and TXT files are allowed'));
      }
    },
  });

  // Upload a file
  app.post('/api/files/upload', requireAuth, userFileUpload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
      }
      // Check storage limit before saving record
      const usedBytes = await storage.getUserStorageUsed(req.user!.id);
      if (usedBytes + req.file.size > STORAGE_LIMIT_BYTES) {
        // Remove the already-saved temp file from disk
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        return res.status(400).json({ message: 'Storage limit exceeded. Please delete some files.' });
      }
      const file = await storage.createUserFile({
        userId: req.user!.id,
        fileName: req.file.originalname,
        filePath: req.file.path,
        fileSize: req.file.size,
      });
      res.status(201).json(file);
    } catch (err: any) {
      res.status(400).json({ message: err.message || 'Upload failed' });
    }
  });

  // Storage usage info for logged-in user
  app.get('/api/files/storage', requireAuth, async (req, res) => {
    const used = await storage.getUserStorageUsed(req.user!.id);
    res.json({
      used,
      limit: STORAGE_LIMIT_BYTES,
      remaining: Math.max(0, STORAGE_LIMIT_BYTES - used),
    });
  });

  // Get all files for logged-in user
  app.get('/api/files', requireAuth, async (req, res) => {
    const files = await storage.getUserFiles(req.user!.id);
    res.json(files);
  });

  // Delete a file (only owner can delete)
  app.delete('/api/files/:id', requireAuth, async (req, res) => {
    const id = parseInt(req.params.id as string);
    const file = await storage.getUserFile(id);
    if (!file) return res.status(404).json({ message: 'File not found' });
    if (file.userId !== req.user!.id) return res.status(403).json({ message: 'Forbidden' });
    // Remove from disk
    if (fs.existsSync(file.filePath)) fs.unlinkSync(file.filePath);
    await storage.deleteUserFile(id);
    res.json({ message: 'File deleted' });
  });

  // ── Employee Performance Dashboard ─────────────────────────────────────────

  app.get('/api/performance', requireAuth, requireRole('admin', 'hr', 'manager', 'director'), async (req, res) => {
    const role = req.user!.role;
    if (!['admin', 'hr', 'manager', 'director'].includes(role)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    try {
      let query: string;
      let params: unknown[];

      const baseSelect = `
        SELECT
          u.id,
          u.name,
          u.role,
          u.department,
          u.status,
          COUNT(t.id)::int                                                  AS total_tasks,
          COUNT(CASE WHEN t.status = 'completed'   THEN 1 END)::int        AS completed_tasks,
          COUNT(CASE WHEN t.status = 'in progress' THEN 1 END)::int        AS in_progress_tasks,
          COUNT(CASE WHEN t.status = 'pending'     THEN 1 END)::int        AS pending_tasks,
          COUNT(lr.id)::int                                                 AS leaves_taken
        FROM users u
        LEFT JOIN tasks t  ON t.assigned_to  = u.id
        LEFT JOIN leave_requests lr ON lr.staff_id = u.id AND lr.status = 'approved'
        WHERE u.status = 'active'
      `;

      if (['manager', 'director'].includes(role)) {
        const me = await storage.getUser(req.user!.id);
        const depts = getUserDepts(me);
        query = `${baseSelect} AND u.department = ANY($1::text[]) AND u.id != $2 GROUP BY u.id, u.name, u.role, u.department, u.status ORDER BY u.name`;
        params = [depts, req.user!.id];
      } else {
        // admin, hr — all users
        query = `${baseSelect} GROUP BY u.id, u.name, u.role, u.department, u.status ORDER BY u.name`;
        params = [];
      }

      const { rows } = await pool.query(query, params);

      const result = rows.map((r: any) => ({
        id: r.id,
        name: r.name,
        role: r.role,
        department: r.department,
        status: r.status,
        totalTasks: r.total_tasks,
        completedTasks: r.completed_tasks,
        inProgressTasks: r.in_progress_tasks,
        pendingTasks: r.pending_tasks,
        leavesTaken: r.leaves_taken,
        completionRate: r.total_tasks > 0
          ? Math.round((r.completed_tasks / r.total_tasks) * 100)
          : 0,
      }));

      res.json(result);
    } catch (err) {
      console.error('[GET /api/performance]', err);
      res.status(500).json({ message: 'Failed to fetch performance data' });
    }
  });

  // ── Admin Analytics ─────────────────────────────────────────────────────────

  app.get('/api/admin/analytics', requireAuth, requireRole('admin'), async (req, res) => {
    if (req.user!.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied — admin only' });
    }
    try {
      const [
        usersRes,
        activeUsersRes,
        tasksRes,
        completedTasksRes,
        inProgressTasksRes,
        leavesRes,
        leavesByStatusRes,
        tasksByPriorityRes,
        messagesRes,
        announcementsRes,
      ] = await Promise.all([
        pool.query('SELECT COUNT(*) FROM users'),
        pool.query("SELECT COUNT(*) FROM users WHERE status = 'active'"),
        pool.query('SELECT COUNT(*) FROM tasks'),
        pool.query("SELECT COUNT(*) FROM tasks WHERE status = 'completed'"),
        pool.query("SELECT COUNT(*) FROM tasks WHERE status = 'in progress'"),
        pool.query('SELECT COUNT(*) FROM leave_requests'),
        pool.query("SELECT status, COUNT(*) as count FROM leave_requests GROUP BY status ORDER BY count DESC"),
        pool.query("SELECT priority, COUNT(*) as count FROM tasks GROUP BY priority ORDER BY count DESC"),
        pool.query('SELECT COUNT(*) FROM messages WHERE is_broadcast = FALSE'),
        pool.query('SELECT COUNT(*) FROM announcements'),
      ]);

      const totalUsers = parseInt(usersRes.rows[0].count);
      const activeUsers = parseInt(activeUsersRes.rows[0].count);
      const totalTasks = parseInt(tasksRes.rows[0].count);
      const completedTasks = parseInt(completedTasksRes.rows[0].count);
      const inProgressTasks = parseInt(inProgressTasksRes.rows[0].count);
      const pendingTasks = totalTasks - completedTasks - inProgressTasks;
      const totalLeaves = parseInt(leavesRes.rows[0].count);

      res.json({
        totalUsers,
        activeUsers,
        totalTasks,
        completedTasks,
        inProgressTasks,
        pendingTasks,
        totalLeaves,
        totalMessages: parseInt(messagesRes.rows[0].count),
        totalAnnouncements: parseInt(announcementsRes.rows[0].count),
        completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        leavesByStatus: leavesByStatusRes.rows.map((r: any) => ({ status: r.status, count: parseInt(r.count) })),
        tasksByPriority: tasksByPriorityRes.rows.map((r: any) => ({ priority: r.priority, count: parseInt(r.count) })),
      });
    } catch (err) {
      console.error('[GET /api/admin/analytics]', err);
      res.status(500).json({ message: 'Failed to fetch analytics' });
    }
  });

  // ─── Task Notification Routes ─────────────────────────────────────────────

  // GET /api/task-notifications — fetch persisted notifications for the current user
  app.get('/api/task-notifications', requireAuth, async (req, res) => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string || '50', 10), 100);
      const { rows } = await pool.query(
        `SELECT
           tn.id, tn.task_id as "taskId", tn.recipient_id as "recipientId",
           tn.type, tn.channel, tn.status, tn.is_read as "isRead",
           tn.message, tn.sent_at as "sentAt",
           t.title as "taskTitle", t.status as "taskStatus",
           t.priority as "taskPriority", t.due_date as "taskDueDate"
         FROM task_notifications tn
         JOIN tasks t ON t.id = tn.task_id
         WHERE tn.recipient_id = $1
         ORDER BY tn.sent_at DESC
         LIMIT $2`,
        [req.user!.id, limit]
      );
      res.json(rows);
    } catch (err) {
      console.error('[GET /api/task-notifications]', err);
      res.status(500).json({ message: 'Failed to fetch notifications' });
    }
  });

  // GET /api/task-notifications/unread-count
  app.get('/api/task-notifications/unread-count', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT COUNT(*)::int as count FROM task_notifications
         WHERE recipient_id = $1 AND is_read = FALSE`,
        [req.user!.id]
      );
      res.json({ count: rows[0]?.count ?? 0 });
    } catch (err) {
      res.status(500).json({ message: 'Failed to fetch unread count' });
    }
  });

  // PATCH /api/task-notifications/:id/read — mark single notification as read
  app.patch('/api/task-notifications/:id/read', requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const { rows } = await pool.query(
        `UPDATE task_notifications SET is_read = TRUE
         WHERE id = $1 AND recipient_id = $2
         RETURNING id`,
        [id, req.user!.id]
      );
      if (!rows.length) return res.status(404).json({ message: 'Notification not found' });
      res.json({ message: 'Marked as read' });
    } catch (err) {
      res.status(500).json({ message: 'Failed to mark notification as read' });
    }
  });

  // PATCH /api/task-notifications/read-all — mark all as read for current user
  app.patch('/api/task-notifications/read-all', requireAuth, async (req, res) => {
    try {
      await pool.query(
        `UPDATE task_notifications SET is_read = TRUE
         WHERE recipient_id = $1 AND is_read = FALSE`,
        [req.user!.id]
      );
      res.json({ message: 'All notifications marked as read' });
    } catch (err) {
      res.status(500).json({ message: 'Failed to mark all as read' });
    }
  });

  // GET /api/overdue-tasks — admin/manager/director can see overdue escalated tasks
  app.get('/api/overdue-tasks', requireAuth, requireRole('admin', 'hr', 'manager', 'director'), async (req, res) => {
    try {
      const role = req.user!.role;
      let query: string;
      let params: unknown[];

      if (role === 'admin' || role === 'hr') {
        query = `
          SELECT t.id, t.title, t.status, t.priority, t.due_date as "dueDate",
                 t.is_escalated as "isEscalated", t.escalated_at as "escalatedAt",
                 a.name as "assigneeName", a.department as "assigneeDepartment",
                 b.name as "assignerName"
          FROM tasks t
          JOIN users a ON a.id = t.assigned_to
          JOIN users b ON b.id = t.assigned_by
          WHERE t.status NOT IN ('completed', 'cancelled')
            AND t.due_date < NOW()
          ORDER BY t.due_date ASC`;
        params = [];
      } else {
        const me = await storage.getUser(req.user!.id);
        const depts = getUserDepts(me);
        query = `
          SELECT t.id, t.title, t.status, t.priority, t.due_date as "dueDate",
                 t.is_escalated as "isEscalated", t.escalated_at as "escalatedAt",
                 a.name as "assigneeName", a.department as "assigneeDepartment",
                 b.name as "assignerName"
          FROM tasks t
          JOIN users a ON a.id = t.assigned_to
          JOIN users b ON b.id = t.assigned_by
          WHERE t.status NOT IN ('completed', 'cancelled')
            AND t.due_date < NOW()
            AND (a.department = ANY($1::text[]) OR a.departments && $1::text[])
          ORDER BY t.due_date ASC`;
        params = [depts];
      }

      const { rows } = await pool.query(query, params);
      res.json(rows);
    } catch (err) {
      console.error('[GET /api/overdue-tasks]', err);
      res.status(500).json({ message: 'Failed to fetch overdue tasks' });
    }
  });

  // ── Holiday multer (memory) for CSV import ────────────────────────────────────
  const holidayImportUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

  // GET /api/holidays — all holidays sorted by date
  app.get('/api/holidays', requireAuth, async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, TO_CHAR(holiday_date, 'YYYY-MM-DD') as "holidayDate", holiday_name as "holidayName",
                holiday_day as "holidayDay", source, reminder_sent as "reminderSent",
                created_at as "createdAt"
         FROM holidays ORDER BY holiday_date ASC`
      );
      res.json(rows);
    } catch (err) {
      console.error('[GET /api/holidays]', err);
      res.status(500).json({ message: 'Failed to fetch holidays' });
    }
  });

  // GET /api/holidays/upcoming — next 5 upcoming holidays
  app.get('/api/holidays/upcoming', requireAuth, async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, TO_CHAR(holiday_date, 'YYYY-MM-DD') as "holidayDate", holiday_name as "holidayName",
                holiday_day as "holidayDay", source
         FROM holidays
         WHERE holiday_date >= CURRENT_DATE
         ORDER BY holiday_date ASC
         LIMIT 5`
      );
      res.json(rows);
    } catch (err) {
      console.error('[GET /api/holidays/upcoming]', err);
      res.status(500).json({ message: 'Failed to fetch upcoming holidays' });
    }
  });

  // GET /api/holidays/check-date?date=YYYY-MM-DD — check if a date is a holiday
  app.get('/api/holidays/check-date', requireAuth, async (req, res) => {
    const { date } = req.query;
    if (!date || typeof date !== 'string') return res.json({ isHoliday: false });
    try {
      const { rows } = await pool.query(
        `SELECT id, holiday_name as "holidayName" FROM holidays WHERE holiday_date = $1`,
        [date]
      );
      res.json({ isHoliday: rows.length > 0, holiday: rows[0] || null });
    } catch (err) {
      res.json({ isHoliday: false });
    }
  });

  // POST /api/holidays — admin/hr add holiday
  app.post('/api/holidays', requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    try {
      const { holidayDate, holidayName, holidayDay } = req.body;
      if (!holidayDate || !holidayName?.trim()) {
        return res.status(400).json({ message: 'holidayDate and holidayName are required' });
      }
      const { rows } = await pool.query(
        `INSERT INTO holidays (holiday_date, holiday_name, holiday_day, source)
         VALUES ($1, $2, $3, 'manual')
         ON CONFLICT (holiday_date, holiday_name) DO NOTHING
         RETURNING id, TO_CHAR(holiday_date, 'YYYY-MM-DD') as "holidayDate", holiday_name as "holidayName",
                   holiday_day as "holidayDay", source`,
        [holidayDate, holidayName.trim(), holidayDay || null]
      );
      if (rows.length === 0) {
        return res.status(409).json({ message: 'A holiday with this date and name already exists' });
      }
      await storage.createLog({ userId: req.user!.id, action: `Added holiday: ${holidayName} on ${holidayDate}` });
      res.status(201).json(rows[0]);
    } catch (err) {
      console.error('[POST /api/holidays]', err);
      res.status(500).json({ message: 'Failed to add holiday' });
    }
  });

  // PUT /api/holidays/:id — admin/hr edit holiday
  app.put('/api/holidays/:id', requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const { holidayDate, holidayName, holidayDay } = req.body;
      if (!holidayDate || !holidayName?.trim()) {
        return res.status(400).json({ message: 'holidayDate and holidayName are required' });
      }
      const { rows } = await pool.query(
        `UPDATE holidays
         SET holiday_date = $1, holiday_name = $2, holiday_day = $3,
             reminder_sent = FALSE, updated_at = NOW()
         WHERE id = $4
         RETURNING id, TO_CHAR(holiday_date, 'YYYY-MM-DD') as "holidayDate", holiday_name as "holidayName",
                   holiday_day as "holidayDay", source`,
        [holidayDate, holidayName.trim(), holidayDay || null, id]
      );
      if (rows.length === 0) return res.status(404).json({ message: 'Holiday not found' });
      await storage.createLog({ userId: req.user!.id, action: `Updated holiday #${id}: ${holidayName}` });
      res.json(rows[0]);
    } catch (err) {
      console.error('[PUT /api/holidays/:id]', err);
      res.status(500).json({ message: 'Failed to update holiday' });
    }
  });

  // DELETE /api/holidays/:id — admin/hr delete holiday
  app.delete('/api/holidays/:id', requireAuth, requireRole('admin', 'hr'), async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const { rows } = await pool.query(
        `DELETE FROM holidays WHERE id = $1 RETURNING holiday_name as "holidayName"`, [id]
      );
      if (rows.length === 0) return res.status(404).json({ message: 'Holiday not found' });
      await storage.createLog({ userId: req.user!.id, action: `Deleted holiday #${id}: ${rows[0].holidayName}` });
      res.json({ message: 'Deleted successfully' });
    } catch (err) {
      console.error('[DELETE /api/holidays/:id]', err);
      res.status(500).json({ message: 'Failed to delete holiday' });
    }
  });

  // POST /api/holidays/import — admin/hr bulk import (CSV or JSON)
  app.post('/api/holidays/import', requireAuth, requireRole('admin', 'hr'),
    holidayImportUpload.single('file'),
    async (req, res) => {
      try {
        type HolidayRow = { holidayDate: string; holidayName: string; holidayDay?: string };
        let rows: HolidayRow[] = [];

        if (req.file) {
          const content = req.file.buffer.toString('utf-8');
          const ext = (req.file.originalname || '').toLowerCase();

          if (ext.endsWith('.csv') || req.file.mimetype === 'text/csv') {
            const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
            for (const line of lines.slice(1)) {
              const parts = line.split(',').map(p => p.trim().replace(/^"|"$/g, ''));
              if (parts.length >= 2 && parts[0] && parts[1]) {
                rows.push({ holidayDate: parts[0], holidayName: parts[1], holidayDay: parts[2] || undefined });
              }
            }
          } else {
            return res.status(400).json({ message: 'Only CSV files supported. Please upload a .csv file.' });
          }
        } else if (req.body.holidays && Array.isArray(req.body.holidays)) {
          rows = req.body.holidays;
        } else {
          return res.status(400).json({ message: 'Provide a CSV file or a JSON body with a holidays array' });
        }

        let imported = 0, skipped = 0, failed = 0;
        const errors: string[] = [];

        for (const row of rows) {
          if (!row.holidayDate || !row.holidayName) { failed++; continue; }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(row.holidayDate)) {
            errors.push(`Invalid date format: ${row.holidayDate} (expected YYYY-MM-DD)`);
            failed++; continue;
          }
          try {
            const r = await pool.query(
              `INSERT INTO holidays (holiday_date, holiday_name, holiday_day, source)
               VALUES ($1, $2, $3, 'csv-import')
               ON CONFLICT (holiday_date, holiday_name) DO NOTHING`,
              [row.holidayDate, row.holidayName.trim(), row.holidayDay || null]
            );
            r.rowCount > 0 ? imported++ : skipped++;
          } catch { failed++; }
        }

        await storage.createLog({
          userId: req.user!.id,
          action: `Holiday import: ${imported} imported, ${skipped} skipped, ${failed} failed`,
        });
        res.json({ total: rows.length, imported, skipped, failed, errors: errors.slice(0, 10) });
      } catch (err) {
        console.error('[POST /api/holidays/import]', err);
        res.status(500).json({ message: 'Import failed' });
      }
    }
  );

  // ───────────────────────────────────────────────────────────────────────────

  // Seed DB with the default users if they don't exist
  seedDatabase().catch(console.error);

  // ── Birthday scheduler ───────────────────────────────────────────────────────
  // Track which user birthdays have already been broadcast today (dedup across restarts)
  const birthdaysSentToday = new Set<string>();
  let birthdayLastCheckedDate = '';

  async function checkBirthdays() {
    try {
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      // Reset dedup set at the start of each new calendar day
      if (todayKey !== birthdayLastCheckedDate) {
        birthdaysSentToday.clear();
        birthdayLastCheckedDate = todayKey;
      }

      const month = now.getMonth() + 1;
      const day = now.getDate();
      const allUsers = await storage.getUsers();
      for (const user of allUsers) {
        if (!user.dateOfBirth) continue;
        const parts = user.dateOfBirth.split('-');
        if (parts.length < 3) continue;
        const dobMonth = parseInt(parts[1], 10);
        const dobDay = parseInt(parts[2], 10);
        if (dobMonth === month && dobDay === day) {
          const dedupKey = `${user.id}-${todayKey}`;
          if (birthdaysSentToday.has(dedupKey)) continue; // already sent today
          birthdaysSentToday.add(dedupKey);

          const notif = {
            id: `birthday-${user.id}-${todayKey}`,
            type: 'birthday' as const,
            message: `🎂 Today is ${user.name}'s birthday! Wish them well!`,
            timestamp: new Date().toISOString(),
            link: '/dashboard',
            read: false,
            birthdayUserName: user.name,
          };
          for (const other of allUsers) {
            if (other.id !== user.id && other.status === 'active') {
              emitToUser(other.id, 'notification', notif);
              sendBirthdayEmail(other.email, other.name, user.name);
            }
          }
          console.log(`[Birthday] Notified users about ${user.name}'s birthday.`);
        }
      }
    } catch (err) {
      console.error('[Birthday scheduler]', err);
    }
  }
  // Run immediately on start, then every 24 hours
  checkBirthdays();
  setInterval(checkBirthdays, 24 * 60 * 60 * 1000);

  // ── Holiday reminder scheduler ────────────────────────────────────────────────
  // Sends email + socket notification 1 day before each holiday (deduped by date)
  async function checkHolidayReminders() {
    try {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowStr = tomorrow.toISOString().slice(0, 10);

      const { rows: upcoming } = await pool.query(
        `SELECT id, TO_CHAR(holiday_date, 'YYYY-MM-DD') as "holidayDate", holiday_name as "holidayName"
         FROM holidays
         WHERE holiday_date = $1 AND reminder_sent = FALSE`,
        [tomorrowStr]
      );

      if (upcoming.length === 0) return;

      const allUsers = await storage.getUsers();
      const activeUsers = allUsers.filter(u => u.status === 'active');

      for (const holiday of upcoming) {
        console.log(`[Holiday] Sending reminders for "${holiday.holidayName}" on ${holiday.holidayDate}`);
        for (const user of activeUsers) {
          emitToUser(user.id, 'notification', {
            id: `holiday-${holiday.id}-${tomorrowStr}`,
            type: 'holiday_reminder',
            message: `📅 Tomorrow is ${holiday.holidayName} — office closed!`,
            timestamp: new Date().toISOString(),
            link: '/holidays',
            read: false,
          });
          sendHolidayReminderEmail(user.email, user.name, holiday.holidayName, holiday.holidayDate, false);
        }
        // Mark reminder as sent
        await pool.query(`UPDATE holidays SET reminder_sent = TRUE WHERE id = $1`, [holiday.id]);
        console.log(`[Holiday] Reminders sent for "${holiday.holidayName}"`);
      }
    } catch (err) {
      console.error('[Holiday reminder scheduler]', err);
    }
  }
  // Run on start, then every 12 hours
  checkHolidayReminders();
  setInterval(checkHolidayReminders, 12 * 60 * 60 * 1000);
  // ─────────────────────────────────────────────────────────────────────────────

  return httpServer;
}

async function seedDatabase() {
  const users = await storage.getUsers();
  if (users.length === 0) {
    type SeedEntry = { name: string; email: string; password: string; role: 'admin' | 'hr' | 'staff' | 'director' | 'manager' };
    const candidates: Array<SeedEntry | null> = [
      process.env.DEFAULT_ADMIN_EMAIL && process.env.DEFAULT_ADMIN_PASSWORD
        ? { name: 'Admin User', email: process.env.DEFAULT_ADMIN_EMAIL, password: process.env.DEFAULT_ADMIN_PASSWORD, role: 'admin' }
        : null,
      process.env.DEFAULT_HR_EMAIL && process.env.DEFAULT_HR_PASSWORD
        ? { name: 'HR Manager', email: process.env.DEFAULT_HR_EMAIL, password: process.env.DEFAULT_HR_PASSWORD, role: 'hr' }
        : null,
      process.env.DEFAULT_STAFF_EMAIL && process.env.DEFAULT_STAFF_PASSWORD
        ? { name: 'Staff Member', email: process.env.DEFAULT_STAFF_EMAIL, password: process.env.DEFAULT_STAFF_PASSWORD, role: 'staff' }
        : null,
      process.env.DEFAULT_DIRECTOR_EMAIL && process.env.DEFAULT_DIRECTOR_PASSWORD
        ? { name: 'Company Director', email: process.env.DEFAULT_DIRECTOR_EMAIL, password: process.env.DEFAULT_DIRECTOR_PASSWORD, role: 'director' }
        : null,
      process.env.DEFAULT_MANAGER_EMAIL && process.env.DEFAULT_MANAGER_PASSWORD
        ? { name: 'Department Manager', email: process.env.DEFAULT_MANAGER_EMAIL, password: process.env.DEFAULT_MANAGER_PASSWORD, role: 'manager' }
        : null,
    ];
    const seeds = candidates.filter((c): c is SeedEntry => c !== null);
    if (seeds.length === 0) {
      console.warn('[seed] No DEFAULT_*_EMAIL / DEFAULT_*_PASSWORD environment variables set. No default users created.');
      return;
    }
    for (const seed of seeds) {
      const pwd = await hashPassword(seed.password);
      await storage.createUser({ ...seed, password: pwd });
    }
    console.log(`[seed] Seeded database with ${seeds.length} default user(s).`);
  }
}
