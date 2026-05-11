import nodemailer from "nodemailer";

// ─── Transporter ─────────────────────────────────────────────────────────────

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || "smtp.gmail.com",
  port: Number(process.env.EMAIL_PORT || "587"),
  secure: false, // TLS via STARTTLS
  auth: {
    user: process.env.EMAIL_USER || "",
    pass: process.env.EMAIL_PASS || "",
  },
});

// ─── SMTP Health Check ────────────────────────────────────────────────────────

transporter.verify((error) => {
  if (error) {
    console.error("[email] SMTP ERROR:", error);
  } else {
    console.log("[email] SMTP READY ✅");
  }
});

// ─── Core Send Function ───────────────────────────────────────────────────────

const FROM_ADDRESS =
  process.env.EMAIL_FROM ||
  (process.env.EMAIL_USER ? `HRMS App <${process.env.EMAIL_USER}>` : "");

export async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  if (!process.env.EMAIL_PASS) {
    console.warn("[email] EMAIL_PASS not set — skipping email to:", to);
    return;
  }
  // Sanitise recipient — strip newlines to prevent header injection
  const safeTo = String(to).replace(/[\r\n]/g, "").trim();
  if (!safeTo || !safeTo.includes("@")) {
    console.warn("[email] Invalid recipient address — skipping");
    return;
  }
  try {
    await transporter.sendMail({
      from: FROM_ADDRESS,
      to: safeTo,
      subject,
      html,
    });
    console.log(`[email] Sent "${subject}" → ${safeTo}`);
  } catch (err) {
    console.error(`[email] Failed to send "${subject}" to ${to}:`, (err as Error).message);
  }
}

// ─── HTML Template ────────────────────────────────────────────────────────────

export function emailTemplate(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1e40af 0%,#2563eb 100%);padding:24px 32px;text-align:center;">
            <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:0.5px;">
              🛡️ HRMS App
            </h1>
          </td>
        </tr>

        <!-- Title bar -->
        <tr>
          <td style="background:#eff6ff;padding:16px 32px;border-bottom:1px solid #dbeafe;">
            <h2 style="margin:0;color:#1e40af;font-size:17px;font-weight:600;">${title}</h2>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:28px 32px;color:#374151;font-size:14px;line-height:1.7;">
            ${bodyHtml}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#f8fafc;padding:16px 32px;border-top:1px solid #e2e8f0;text-align:center;">
            <p style="margin:0;font-size:12px;color:#94a3b8;">
              This is an automated notification from HRMS App.<br/>
              Please do not reply to this email.
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Task Detail Row Helper ────────────────────────────────────────────────────

function taskDetailRow(label: string, value: string, bg = "#ffffff"): string {
  return `<tr style="background:${bg};">
    <td style="padding:10px 14px;font-weight:600;color:#64748b;font-size:13px;width:35%;border-top:1px solid #e2e8f0;">${label}</td>
    <td style="padding:10px 14px;color:#1e293b;border-top:1px solid #e2e8f0;">${value}</td>
  </tr>`;
}

function priorityBadge(priority: string): string {
  const colors: Record<string, string> = { high: "#dc2626", medium: "#d97706", low: "#16a34a" };
  const color = colors[priority?.toLowerCase()] || "#374151";
  return `<span style="color:${color};font-weight:700;text-transform:capitalize;">${priority}</span>`;
}

function formatDate(d?: Date | string | null): string {
  if (!d) return "No deadline set";
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

// ─── Assignment Email ──────────────────────────────────────────────────────────

export function sendTaskAssignedEmail(
  to: string,
  assigneeName: string,
  assignerName: string,
  task: { title: string; description: string; priority: string; dueDate?: Date | string | null },
): void {
  const body = `
    <p>Hi <strong>${assigneeName}</strong>,</p>
    <p>You have been assigned a new task by <strong>${assignerName}</strong>.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr style="background:#f8fafc;">
        <td style="padding:10px 14px;font-weight:600;color:#64748b;font-size:13px;width:35%;">Task</td>
        <td style="padding:10px 14px;font-weight:600;color:#1e293b;">${task.title}</td>
      </tr>
      ${taskDetailRow("Description", task.description, "#ffffff")}
      ${taskDetailRow("Priority", priorityBadge(task.priority), "#f8fafc")}
      ${taskDetailRow("Due Date", formatDate(task.dueDate))}
    </table>
    <p style="color:#6b7280;font-size:13px;">Log in to the portal to view your task and get started.</p>
    <p style="margin-top:8px;font-size:12px;color:#94a3b8;">
      ℹ️ You will receive reminders every 2 days until this task is marked complete.
    </p>
  `;

  setImmediate(() => {
    sendEmail(to, "📋 New Task Assigned", emailTemplate("New Task Assigned", body));
  });
}

// ─── Reminder Email ───────────────────────────────────────────────────────────

export function sendTaskReminderEmail(
  to: string,
  assigneeName: string,
  task: { title: string; description: string; priority: string; dueDate?: Date | string | null; status: string; assignerName: string },
): void {
  const isOverdue = task.dueDate && new Date(task.dueDate) < new Date();
  const dueBadge = isOverdue
    ? `<span style="color:#dc2626;font-weight:700;">OVERDUE — ${formatDate(task.dueDate)}</span>`
    : formatDate(task.dueDate);

  const body = `
    <p>Hi <strong>${assigneeName}</strong>,</p>
    <p>This is a reminder that the following task is still pending your completion.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr style="background:#f8fafc;">
        <td style="padding:10px 14px;font-weight:600;color:#64748b;font-size:13px;width:35%;">Task</td>
        <td style="padding:10px 14px;font-weight:600;color:#1e293b;">${task.title}</td>
      </tr>
      ${taskDetailRow("Assigned By", task.assignerName)}
      ${taskDetailRow("Priority", priorityBadge(task.priority), "#f8fafc")}
      ${taskDetailRow("Status", `<span style="text-transform:capitalize;">${task.status}</span>`)}
      ${taskDetailRow("Due Date", dueBadge, "#f8fafc")}
    </table>
    <p style="color:#6b7280;font-size:13px;">Please log in to the portal and update your task progress.</p>
  `;

  setImmediate(() => {
    sendEmail(to, "⏰ Task Reminder — Action Required", emailTemplate("Task Reminder", body));
  });
}

// ─── Escalation Email ─────────────────────────────────────────────────────────

export function sendTaskEscalationEmail(opts: {
  managerEmail: string;
  managerName: string;
  assigneeEmail: string;
  assigneeName: string;
  assignerName: string;
  department: string;
  task: { title: string; description: string; priority: string; dueDate?: Date | string | null; status: string };
}): void {
  const { managerEmail, managerName, assigneeEmail, assigneeName, assignerName, department, task } = opts;

  const body = `
    <p>Hi <strong>${managerName}</strong>,</p>
    <p>An overdue task in the <strong>${department}</strong> department has been automatically escalated to your attention.</p>
    <div style="margin:16px 0;padding:12px 16px;background:#fef2f2;border-left:4px solid #dc2626;border-radius:0 8px 8px 0;">
      <p style="margin:0;color:#991b1b;font-weight:600;">⚠️ This task is past its due date and remains incomplete.</p>
    </div>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr style="background:#f8fafc;">
        <td style="padding:10px 14px;font-weight:600;color:#64748b;font-size:13px;width:35%;">Task</td>
        <td style="padding:10px 14px;font-weight:600;color:#1e293b;">${task.title}</td>
      </tr>
      ${taskDetailRow("Assigned To", assigneeName)}
      ${taskDetailRow("Assigned By", assignerName, "#f8fafc")}
      ${taskDetailRow("Department", department)}
      ${taskDetailRow("Priority", priorityBadge(task.priority), "#f8fafc")}
      ${taskDetailRow("Current Status", `<span style="text-transform:capitalize;">${task.status}</span>`)}
      ${taskDetailRow("Due Date", `<span style="color:#dc2626;font-weight:700;">${formatDate(task.dueDate)}</span>`, "#f8fafc")}
    </table>
    <p style="color:#374151;font-size:13px;">Please follow up with <strong>${assigneeName}</strong> (${assigneeEmail}) and ensure the task is completed or appropriately reassigned.</p>
  `;

  setImmediate(() => {
    sendEmail(managerEmail, "🚨 Task Escalation — Overdue Task", emailTemplate("Task Escalation Alert", body));
  });
}

// ─── Deadline-Approach Reminder Email (sent once, ~2 days before due) ─────────

export function sendTaskDeadlineReminderEmail(
  to: string,
  assigneeName: string,
  task: {
    title: string;
    description: string;
    priority: string;
    dueDate?: Date | string | null;
    status: string;
    assignerName: string;
  },
): void {
  const body = `
    <p>Hi <strong>${assigneeName}</strong>,</p>
    <p>This is a friendly reminder that the following task is due in approximately <strong>2 days</strong>. Please make sure to complete it on time.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr style="background:#fffbeb;">
        <td style="padding:10px 14px;font-weight:600;color:#64748b;font-size:13px;width:35%;">Task</td>
        <td style="padding:10px 14px;font-weight:700;color:#1e293b;">${task.title}</td>
      </tr>
      ${taskDetailRow("Description", task.description, "#ffffff")}
      ${taskDetailRow("Assigned By", task.assignerName, "#f8fafc")}
      ${taskDetailRow("Priority", priorityBadge(task.priority), "#ffffff")}
      ${taskDetailRow("Current Status", `<span style="text-transform:capitalize;">${task.status}</span>`, "#f8fafc")}
      ${taskDetailRow("Due Date", `<span style="color:#d97706;font-weight:700;">⏳ ${formatDate(task.dueDate)}</span>`, "#fffbeb")}
    </table>
    <div style="margin:16px 0;padding:12px 16px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:0 8px 8px 0;">
      <p style="margin:0;color:#92400e;font-weight:600;">⚠️ Only 2 days remaining — please log in to the portal and complete this task before the deadline.</p>
    </div>
    <p style="color:#6b7280;font-size:12px;margin-top:8px;">
      This reminder was sent automatically by HRMS App.
    </p>
  `;

  setImmediate(() => {
    sendEmail(to, `⏳ Task Reminder: "${task.title}" due soon`, emailTemplate("Upcoming Task Deadline", body));
  });
}

// ─── Message Received Email ───────────────────────────────────────────────────

export function sendMessageReceivedEmail(
  to: string,
  receiverName: string,
  senderName: string,
): void {
  const body = `
    <p>Hi <strong>${receiverName}</strong>,</p>
    <p>You have a new message from <strong>${senderName}</strong>.</p>
    <p style="color:#6b7280;font-size:13px;">Log in to the portal to read and reply.</p>
  `;

  setImmediate(() => {
    sendEmail(to, "💬 New Message Received", emailTemplate("New Message Received", body));
  });
}

// ─── Announcement Email ───────────────────────────────────────────────────────

export function sendAnnouncementEmail(
  to: string,
  receiverName: string,
  posterName: string,
  preview: string,
): void {
  const body = `
    <p>Hi <strong>${receiverName}</strong>,</p>
    <p><strong>${posterName}</strong> posted a new announcement:</p>
    <blockquote style="margin:16px 0;padding:12px 16px;background:#eff6ff;border-left:4px solid #2563eb;border-radius:0 8px 8px 0;color:#1e40af;font-style:italic;">
      "${preview.length > 200 ? preview.slice(0, 200) + "…" : preview}"
    </blockquote>
    <p style="color:#6b7280;font-size:13px;">Log in to view the full announcement and join the conversation.</p>
  `;

  setImmediate(() => {
    sendEmail(to, "📢 New Announcement", emailTemplate("New Announcement", body));
  });
}

// ─── Leave Request Submitted Email (to approver) ──────────────────────────────

export function sendLeaveSubmittedEmail(
  to: string,
  approverName: string,
  applicantName: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  reason: string,
): void {
  const typeLabel =
    leaveType === "casual_leave" ? "Casual Leave" :
    leaveType === "sick_leave"   ? "Sick Leave"   :
    leaveType === "comp_off"     ? "Comp Off"     : leaveType;

  const body = `
    <p>Hi <strong>${approverName}</strong>,</p>
    <p><strong>${applicantName}</strong> has submitted a leave request and it is awaiting your review.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr style="background:#f8fafc;">
        <td style="padding:10px 14px;font-weight:600;color:#64748b;font-size:13px;width:35%;">Employee</td>
        <td style="padding:10px 14px;font-weight:600;color:#1e293b;">${applicantName}</td>
      </tr>
      ${taskDetailRow("Leave Type", typeLabel, "#ffffff")}
      ${taskDetailRow("From", formatDate(startDate), "#f8fafc")}
      ${taskDetailRow("To", formatDate(endDate), "#ffffff")}
      ${taskDetailRow("Reason", reason, "#f8fafc")}
    </table>
    <p style="color:#6b7280;font-size:13px;">Please log in to the portal to approve or reject this request.</p>
  `;

  setImmediate(() => {
    sendEmail(to, `🗓️ Leave Request from ${applicantName}`, emailTemplate("Leave Request Submitted", body));
  });
}

// ─── Leave Status Update Email (to staff) ─────────────────────────────────────

export function sendLeaveStatusEmail(
  to: string,
  staffName: string,
  status: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  actorName: string,
): void {
  const typeLabel =
    leaveType === "casual_leave" ? "Casual Leave" :
    leaveType === "sick_leave"   ? "Sick Leave"   :
    leaveType === "comp_off"     ? "Comp Off"     : leaveType;

  const statusMessages: Record<string, { label: string; color: string; icon: string }> = {
    pending_hr:       { label: "Forwarded to HR",           color: "#1e40af", icon: "➡️" },
    pending_director: { label: "Forwarded to Director",     color: "#1e40af", icon: "➡️" },
    approved:         { label: "Approved",                  color: "#15803d", icon: "✅" },
    rejected:         { label: "Rejected",                  color: "#dc2626", icon: "❌" },
  };
  const s = statusMessages[status] ?? { label: status, color: "#374151", icon: "ℹ️" };

  const body = `
    <p>Hi <strong>${staffName}</strong>,</p>
    <p>Your leave request has been updated by <strong>${actorName}</strong>.</p>
    <div style="margin:16px 0;padding:14px 18px;background:#f0fdf4;border-left:4px solid ${s.color};border-radius:0 8px 8px 0;">
      <p style="margin:0;color:${s.color};font-weight:700;font-size:15px;">${s.icon} Status: ${s.label}</p>
    </div>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
      ${taskDetailRow("Leave Type", typeLabel, "#f8fafc")}
      ${taskDetailRow("From", formatDate(startDate), "#ffffff")}
      ${taskDetailRow("To", formatDate(endDate), "#f8fafc")}
    </table>
    <p style="color:#6b7280;font-size:13px;">Log in to the portal to view your leave history.</p>
  `;

  setImmediate(() => {
    sendEmail(to, `${s.icon} Leave Request ${s.label}`, emailTemplate("Leave Request Update", body));
  });
}

// ─── Leave Forwarded to HR Email (to HR users) ───────────────────────────────

export function sendLeaveForwardedToHREmail(
  to: string,
  hrName: string,
  applicantName: string,
  leaveType: string,
  startDate: string,
  endDate: string,
): void {
  const typeLabel =
    leaveType === "casual_leave" ? "Casual Leave" :
    leaveType === "sick_leave"   ? "Sick Leave"   :
    leaveType === "comp_off"     ? "Comp Off"     : leaveType;

  const body = `
    <p>Hi <strong>${hrName}</strong>,</p>
    <p>A leave request from <strong>${applicantName}</strong> has been approved by their manager and is now awaiting your final approval.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr style="background:#f8fafc;">
        <td style="padding:10px 14px;font-weight:600;color:#64748b;font-size:13px;width:35%;">Employee</td>
        <td style="padding:10px 14px;font-weight:600;color:#1e293b;">${applicantName}</td>
      </tr>
      ${taskDetailRow("Leave Type", typeLabel, "#ffffff")}
      ${taskDetailRow("From", formatDate(startDate), "#f8fafc")}
      ${taskDetailRow("To", formatDate(endDate), "#ffffff")}
    </table>
    <p style="color:#6b7280;font-size:13px;">Please log in to the portal to give your final approval or rejection.</p>
  `;

  setImmediate(() => {
    sendEmail(to, `🗓️ Leave Request Awaiting HR Approval — ${applicantName}`, emailTemplate("Leave Awaiting HR Approval", body));
  });
}

// ─── Holiday Reminder Email ───────────────────────────────────────────────────

export function sendHolidayReminderEmail(
  to: string,
  receiverName: string,
  holidayName: string,
  holidayDate: string,
  isToday: boolean,
): void {
  const formattedDate = formatDate(holidayDate);
  const heading = isToday
    ? `Today is ${holidayName}. Happy Holiday!`
    : `Reminder: Tomorrow is ${holidayName}`;
  const subLine = isToday
    ? `Wishing everyone a wonderful holiday. Enjoy your day off! 🎉`
    : `Please plan accordingly — the office will be closed tomorrow.`;

  const body = `
    <p>Dear <strong>${receiverName}</strong>,</p>
    <div style="margin:16px 0;padding:20px 24px;background:linear-gradient(135deg,#eff6ff,#dbeafe);border-radius:12px;text-align:center;">
      <p style="font-size:32px;margin:0;">📅</p>
      <p style="margin:8px 0 0;font-size:18px;font-weight:700;color:#1e40af;">${heading}</p>
      <p style="margin:6px 0 0;font-size:13px;color:#3b82f6;">${formattedDate}</p>
    </div>
    <p style="color:#374151;">${subLine}</p>
    <p style="color:#6b7280;font-size:13px;">Log in to the portal to view the full holiday calendar.</p>
  `;

  setImmediate(() => {
    sendEmail(
      to,
      `📅 Holiday Reminder — ${holidayName} ${isToday ? "Today" : "Tomorrow"}`,
      emailTemplate(`Holiday Reminder: ${holidayName}`, body),
    );
  });
}

// ─── Birthday Email ───────────────────────────────────────────────────────────

export function sendBirthdayEmail(
  to: string,
  receiverName: string,
  birthdayPersonName: string,
): void {
  const body = `
    <p>Hi <strong>${receiverName}</strong>,</p>
    <div style="margin:16px 0;padding:20px 24px;background:linear-gradient(135deg,#fdf4ff,#fce7f3);border-radius:12px;text-align:center;">
      <p style="font-size:36px;margin:0;">🎂</p>
      <p style="margin:8px 0 0;font-size:18px;font-weight:700;color:#9333ea;">
        Today is <span style="color:#db2777;">${birthdayPersonName}</span>'s Birthday!
      </p>
    </div>
    <p style="color:#374151;">Take a moment to wish <strong>${birthdayPersonName}</strong> a wonderful birthday! 🎉</p>
    <p style="color:#6b7280;font-size:13px;">Log in to the portal to send your wishes.</p>
  `;

  setImmediate(() => {
    sendEmail(to, `🎂 It's ${birthdayPersonName}'s Birthday Today!`, emailTemplate("Birthday Celebration", body));
  });
}
