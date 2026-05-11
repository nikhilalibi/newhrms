# Work Management Portal

## Overview

A full-stack Work Management Portal built with Express + React + PostgreSQL + Socket.io.

## Stack

- **Frontend**: React 18 + Vite + Tailwind CSS + shadcn/ui (Radix UI)
- **Backend**: Express 5 + TypeScript (tsx for dev)
- **Database**: PostgreSQL + Drizzle ORM
- **Auth**: Passport.js (local strategy) + express-session + connect-pg-simple
- **Real-time**: Socket.io
- **Routing**: Wouter
- **Data fetching**: TanStack Query
- **Validation**: Zod + drizzle-zod
- **File uploads**: Multer

## Project Structure

```text
/
├── client/           # React/Vite frontend
│   └── src/
│       ├── App.tsx
│       ├── pages/    # Page components
│       └── components/
├── server/           # Express backend
│   ├── index.ts      # Server entry point (port 5000)
│   ├── routes.ts     # API routes
│   ├── auth.ts       # Passport.js auth
│   ├── socket.ts     # Socket.io setup
│   ├── migrate.ts    # DB migrations (runs on startup)
│   ├── seed.ts       # DB seed script
│   ├── storage.ts    # DB access layer
│   ├── db.ts         # Drizzle DB connection
│   └── captcha.ts    # reCAPTCHA middleware
├── shared/
│   └── schema.ts     # Drizzle schema (tables + Zod types)
├── uploads/          # File attachment storage
└── drizzle.config.ts # Drizzle Kit config
```

## User Roles

- **admin** — Full system access
- **hr** — HR functions (attendance, leave management)
- **director** — Company director view
- **manager** — Team management
- **staff** — Regular employee

## Seed Credentials

| Role     | Email                 | Password     |
|----------|-----------------------|--------------|
| admin    | admin@alibi.in        | admin123     |
| hr       | hr@alibi.in           | hr123        |
| staff    | staff@alibi.in        | staff@123    |
| director | director@alibi.in     | dir123       |
| manager  | manager@alibi.in      | manager123   |

## Key Features

- Task management (role-scoped assignment, track, complete with file upload)
- Real-time messaging (direct + broadcast via Socket.io)
- Attendance tracking
- Multi-level leave request management (Staff → Manager → HR / HR → Director)
- Leave balance system (CL: 6, SL: 6, Comp Off: 0 per user)
- Leave types: Casual Leave, Sick Leave, Comp Off
- Compensatory leave requests (comp off) with HR approval and balance credit
- Announcements with likes & comments
- Activity logs
- Department-based access control (including Accounts department)
- Role-based access control (admin, hr, director, manager, staff)
- Employee Performance Dashboard (admin/hr/manager/director)
- Admin Analytics Dashboard (recharts)
- Email notifications (nodemailer/Gmail)
- Blue tick read receipts (sent/delivered/seen)
- Full mobile responsiveness

## Task Assignment Role Rules

- **Admin / Director**: Can assign to anyone (except self)
- **HR**: Can assign to managers and staff only (validated backend + frontend)
- **Manager**: Can assign to staff in their OWN department only (validated)
- **Staff**: Cannot create or assign tasks

## Leave System Flow

### Staff / Manager → Manager → HR → Director (N/A):
1. Staff/Manager selects leave type (CL / SL / Comp Off) and applies
2. System validates balance > 0
3. Leave goes to Manager (same department) — status: `pending_manager`
4. Manager approves → goes to HR — status: `pending_hr`
5. HR approves → leave finalized — status: `approved`, balance decremented
6. Manager or HR can reject at any point

### HR → Director:
1. HR applies leave → status: `pending_director`, Director notified via socket
2. Director approves/rejects → status: `approved` or `rejected`, balance decremented

## Departments

General, Cyber Security, Cyber Forensics, Cyber Intelligence, Human Resources, Administration, Operations, **Accounts**

## Comp Off Flow

1. Staff applies for comp off with a reason
2. HR reviews and approves/rejects
3. On approval → user's comp_off balance +1

## Running the App

```bash
npm run dev   # Starts Express + Vite on port 5000
```

## Database

- Uses Replit's built-in PostgreSQL
- Schema pushed via `npm run db:push` (drizzle-kit)
- Migrations run automatically on server startup (server/migrate.ts)
- Tables: users, tasks, messages, attendance, leave_requests, logs, announcements, announcement_likes, announcement_comments
