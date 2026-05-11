import { Request, Response, NextFunction } from "express";

// ─────────────────────────────────────────────────────────────────────────────
// Login attempt tracking (in-memory, per IP + per email)
// ─────────────────────────────────────────────────────────────────────────────

interface AttemptRecord {
  count: number;
  blockedUntil: number | null;
  lastAttempt: number;
}

const ipAttempts = new Map<string, AttemptRecord>();
const emailAttempts = new Map<string, AttemptRecord>();

export const MAX_ATTEMPTS = 5;
const BLOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const WINDOW_MS = 10 * 60 * 1000;         // 10-minute rolling window

function getOrInit(map: Map<string, AttemptRecord>, key: string): AttemptRecord {
  const now = Date.now();
  let rec = map.get(key);
  if (!rec) {
    rec = { count: 0, blockedUntil: null, lastAttempt: now };
    map.set(key, rec);
  }
  // Auto-reset counter when outside the rolling window AND not currently blocked
  if (!rec.blockedUntil && now - rec.lastAttempt > WINDOW_MS) {
    rec.count = 0;
  }
  return rec;
}

/** Call after a failed login attempt. Returns whether the account is now blocked. */
export function recordFailedAttempt(
  ip: string,
  email: string,
): { blocked: boolean; remaining: number; retryAfterMs: number } {
  const now = Date.now();
  const ipRec = getOrInit(ipAttempts, ip);
  const emailRec = getOrInit(emailAttempts, email.toLowerCase());

  ipRec.count++;
  ipRec.lastAttempt = now;
  emailRec.count++;
  emailRec.lastAttempt = now;

  if (ipRec.count >= MAX_ATTEMPTS && !ipRec.blockedUntil) {
    ipRec.blockedUntil = now + BLOCK_DURATION_MS;
  }
  if (emailRec.count >= MAX_ATTEMPTS && !emailRec.blockedUntil) {
    emailRec.blockedUntil = now + BLOCK_DURATION_MS;
  }

  const blocked = !!(
    (ipRec.blockedUntil && ipRec.blockedUntil > now) ||
    (emailRec.blockedUntil && emailRec.blockedUntil > now)
  );
  const retryAfterMs = Math.max(
    ipRec.blockedUntil && ipRec.blockedUntil > now ? ipRec.blockedUntil - now : 0,
    emailRec.blockedUntil && emailRec.blockedUntil > now ? emailRec.blockedUntil - now : 0,
  );
  const remaining = Math.max(0, MAX_ATTEMPTS - Math.max(ipRec.count, emailRec.count));

  return { blocked, remaining, retryAfterMs };
}

/** Check whether IP or email is currently blocked. */
export function checkBlocked(
  ip: string,
  email: string,
): { blocked: boolean; retryAfterMs: number } {
  const now = Date.now();
  const ipRec = ipAttempts.get(ip);
  const emailRec = emailAttempts.get(email.toLowerCase());

  const ipBlocked = !!(ipRec?.blockedUntil && ipRec.blockedUntil > now);
  const emailBlocked = !!(emailRec?.blockedUntil && emailRec.blockedUntil > now);

  if (ipBlocked || emailBlocked) {
    const retryAfterMs = Math.max(
      ipRec?.blockedUntil && ipRec.blockedUntil > now ? ipRec.blockedUntil - now : 0,
      emailRec?.blockedUntil && emailRec.blockedUntil > now ? emailRec.blockedUntil - now : 0,
    );
    return { blocked: true, retryAfterMs };
  }

  return { blocked: false, retryAfterMs: 0 };
}

/** Clear attempts after a successful login. */
export function clearAttempts(ip: string, email: string): void {
  const emailRec = emailAttempts.get(email.toLowerCase());
  const ipRec = ipAttempts.get(ip);
  if (emailRec) { emailRec.count = 0; emailRec.blockedUntil = null; }
  if (ipRec)    { ipRec.count = 0;    ipRec.blockedUntil = null; }
}

// ─────────────────────────────────────────────────────────────────────────────
// Simple sliding-window rate limiter (login endpoint: 10 req / 60 s per IP)
// ─────────────────────────────────────────────────────────────────────────────

const loginTimestamps = new Map<string, number[]>();
const LOGIN_RATE_WINDOW_MS = 60_000; // 1 minute
const LOGIN_RATE_MAX = 10;           // max 10 requests per window

export function loginRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = (req.ip ?? req.socket.remoteAddress ?? 'unknown').replace(/^::ffff:/, '');
  const now = Date.now();

  const times = (loginTimestamps.get(ip) ?? []).filter(t => now - t < LOGIN_RATE_WINDOW_MS);
  times.push(now);
  loginTimestamps.set(ip, times);

  if (times.length > LOGIN_RATE_MAX) {
    res.status(429).json({
      message: `Too many login requests. Please wait ${Math.ceil(LOGIN_RATE_WINDOW_MS / 1000)} seconds before trying again.`,
    });
    return;
  }
  next();
}

// ─────────────────────────────────────────────────────────────────────────────
// Input sanitisation helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Strip null bytes and HTML tags from a string, then trim whitespace.
 * NOTE: Does NOT strip quotes or special chars — those are safe via
 * parameterised queries (Drizzle ORM) and are needed in passwords/names.
 */
export function sanitizeString(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\0/g, "")       // remove null bytes
    .replace(/<[^>]*>/g, "")  // strip HTML tags (XSS prevention)
    .trim();
}

/**
 * Sanitise every string field on req.body in-place, skipping password fields
 * so legitimate password characters are preserved.
 */
export function sanitizeBody(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === "object") {
    const SKIP_KEYS = new Set(["password", "currentPassword", "newPassword", "confirmPassword"]);
    for (const key of Object.keys(req.body)) {
      if (!SKIP_KEYS.has(key) && typeof req.body[key] === "string") {
        req.body[key] = sanitizeString(req.body[key]);
      }
    }
  }
  next();
}

// ─────────────────────────────────────────────────────────────────────────────
// Password strength validation
// ─────────────────────────────────────────────────────────────────────────────

export function validatePasswordStrength(password: string): { valid: boolean; message: string } {
  if (password.length < 8) {
    return { valid: false, message: "Password must be at least 8 characters long" };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: "Password must contain at least one uppercase letter" };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: "Password must contain at least one lowercase letter" };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, message: "Password must contain at least one number" };
  }
  if (!/[!@#$%^&*()\-_=+\[\]{};:'",.<>/?\\|`~]/.test(password)) {
    return { valid: false, message: "Password must contain at least one special character (e.g. !@#$%)" };
  }
  return { valid: true, message: "" };
}
