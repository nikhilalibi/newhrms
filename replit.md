# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## HRMS Application

A full-stack HR Management System located at `hrms_project/`. It runs as a standalone Express app with:

- **Frontend**: React + Vite (served by Express in dev mode)
- **Backend**: Express 5 + Passport.js (local auth) + Socket.io
- **Database**: PostgreSQL (shared Replit DB via DATABASE_URL)
- **Dev command**: `cd hrms_project && npm run dev`

### Workflow
The HRMS app is configured as the **"HRMS Application"** workflow running on port 5000.

### Features
- User management with role-based access (admin, hr, staff, director, manager)
- Task management with notifications
- Attendance tracking
- Leave management
- Real-time messaging with Socket.io
- Announcements
- Performance analytics

### Default Users (seeded on first run)
When the database is empty the app creates default users from environment variables.
Set the following secrets before running the seed so credentials are never stored in source code:

| Variable | Purpose |
|---|---|
| `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_PASSWORD` | Admin account |
| `DEFAULT_HR_EMAIL` / `DEFAULT_HR_PASSWORD` | HR account |
| `DEFAULT_STAFF_EMAIL` / `DEFAULT_STAFF_PASSWORD` | Staff account |
| `DEFAULT_DIRECTOR_EMAIL` / `DEFAULT_DIRECTOR_PASSWORD` | Director account |
| `DEFAULT_MANAGER_EMAIL` / `DEFAULT_MANAGER_PASSWORD` | Manager account |

If any pair is absent that user is simply not created. No plaintext fallback credentials exist in the codebase.

### Environment Variables
- `DATABASE_URL` — PostgreSQL connection (auto-provisioned by Replit)
- `SESSION_SECRET` — Session signing key (configured in Replit Secrets)
- `EMAIL_USER` / `EMAIL_PASS` / `EMAIL_HOST` / `EMAIL_PORT` — Optional SMTP for notifications

## Key Commands (workspace-level)

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
