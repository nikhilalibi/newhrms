import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { Express } from "express";
import session from "express-session";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { storage } from "./storage";
import { User as SelectUser } from "@shared/schema";
import connectPg from "connect-pg-simple";
import { pool } from "./db";

/** Strip sensitive fields from any user object before sending to client. */
export function safeUser(user: Record<string, unknown> | SelectUser): Omit<SelectUser, "password"> {
  const { password: _pw, ...safe } = user as SelectUser;
  return safe;
}
import {
  loginRateLimiter,
  checkBlocked,
  recordFailedAttempt,
  clearAttempts,
  MAX_ATTEMPTS,
} from "./security";

declare global {
  namespace Express {
    interface User extends SelectUser {}
  }
}

const PostgresStore = connectPg(session);

const scryptAsync = promisify(scrypt);

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string) {
  const [hashed, salt] = stored.split(".");
  const hashedBuf = Buffer.from(hashed, "hex");
  const suppliedBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
  return timingSafeEqual(hashedBuf, suppliedBuf);
}

export function setupAuth(app: Express) {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    if (app.get("env") === "production") {
      throw new Error("SESSION_SECRET environment variable must be set in production. Refusing to start with hardcoded fallback.");
    }
    console.warn("[auth] WARNING: SESSION_SECRET is not set. Using insecure development fallback. Set SESSION_SECRET before deploying to production.");
  }

  const sessionSettings: session.SessionOptions = {
    secret: sessionSecret || "alibi_secret_dev_only",
    resave: false,
    saveUninitialized: false,
    store: new PostgresStore({
      pool,
      createTableIfMissing: true,
    }),
    cookie: {
      secure: app.get("env") === "production",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 8 * 60 * 60 * 1000, // 8 hours
    },
  };

  if (app.get("env") === "production") {
    app.set("trust proxy", 1);
  }

  app.use(session(sessionSettings));
  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy({ usernameField: "email" }, async (email, password, done) => {
      try {
        const user = await storage.getUserByEmail(email);
        if (!user || !(await comparePasswords(password, user.password))) {
          return done(null, false, { message: "Invalid email or password" });
        }
        return done(null, user);
      } catch (err) {
        return done(err);
      }
    }),
  );

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id: number, done) => {
    try {
      const user = await storage.getUser(id);
      done(null, user);
    } catch (err) {
      done(err);
    }
  });

  // ── Login route with rate limiting and attempt tracking ──────────────────
  app.post("/api/login", loginRateLimiter, async (req, res, next) => {
    const ip = (req.ip ?? req.socket.remoteAddress ?? "unknown").replace(/^::ffff:/, "");
    const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";

    // 1. Check if IP or email is currently blocked
    const { blocked, retryAfterMs } = checkBlocked(ip, email);
    if (blocked) {
      const minutes = Math.ceil(retryAfterMs / 60_000);
      console.warn(`[Security] Blocked login attempt from IP ${ip} for email "${email}"`);
      try {
        await storage.createLog({
          userId: 0,
          action: `BLOCKED login attempt for "${email}" from IP ${ip}`,
        });
      } catch (_) {}
      return res.status(429).json({
        message: `Account temporarily locked due to too many failed attempts. Try again in ${minutes} minute${minutes !== 1 ? "s" : ""}.`,
        retryAfterMs,
      });
    }

    // 2. Delegate to passport, intercept success/failure
    passport.authenticate(
      "local",
      async (err: any, user: Express.User | false, info: { message: string } | undefined) => {
        if (err) return next(err);

        if (!user) {
          // Failed login — record attempt
          const result = recordFailedAttempt(ip, email);
          const remaining = result.remaining;

          console.warn(
            `[Security] Failed login for "${email}" from IP ${ip}. ` +
            `Attempts: ${MAX_ATTEMPTS - remaining}/${MAX_ATTEMPTS}`,
          );

          try {
            await storage.createLog({
              userId: 0,
              action: `Failed login attempt for "${email}" from IP ${ip} (${MAX_ATTEMPTS - remaining}/${MAX_ATTEMPTS})`,
            });
          } catch (_) {}

          if (result.blocked) {
            const minutes = Math.ceil(result.retryAfterMs / 60_000);
            console.warn(`[Security] Account locked for "${email}" from IP ${ip}`);
            try {
              await storage.createLog({
                userId: 0,
                action: `ACCOUNT LOCKED for "${email}" from IP ${ip} after ${MAX_ATTEMPTS} failed attempts`,
              });
            } catch (_) {}
            return res.status(429).json({
              message: `Too many failed attempts. Account temporarily locked for ${minutes} minute${minutes !== 1 ? "s" : ""}.`,
              retryAfterMs: result.retryAfterMs,
            });
          }

          const attemptsLeft = remaining;
          const warnMsg = attemptsLeft > 0
            ? ` ${attemptsLeft} attempt${attemptsLeft !== 1 ? "s" : ""} remaining before lockout.`
            : "";
          return res.status(401).json({ message: (info?.message ?? "Invalid credentials") + warnMsg });
        }

        // Successful login — clear attempts and establish session
        clearAttempts(ip, email);
        req.login(user, async (loginErr) => {
          if (loginErr) return next(loginErr);
          try {
            await storage.createLog({
              userId: user.id,
              action: `Successful login from IP ${ip}`,
            });
          } catch (_) {}
          res.status(200).json(safeUser(user));
        });
      },
    )(req, res, next);
  });

  app.post("/api/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      // Fully destroy the server-side session record so it cannot be replayed
      req.session.destroy((destroyErr) => {
        if (destroyErr) {
          console.error("[auth] Session destroy error:", destroyErr);
        }
        // Clear the session cookie on the client regardless of destroy outcome.
        // Use the same name/options as express-session so the browser deletes it.
        res.clearCookie("connect.sid", {
          httpOnly: true,
          sameSite: "lax",
          secure: app.get("env") === "production",
          path: "/",
        });
        res.status(200).json({ message: "Logged out successfully" });
      });
    });
  });

  app.get("/api/me", (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    res.status(200).json(safeUser(req.user as SelectUser));
  });
}

// Add helper exports
export { hashPassword, comparePasswords };
