import "dotenv/config";
import express, { type Request, Response, NextFunction } from "express";
import helmet from "helmet";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { setupSocket } from "./socket";
import { runMigrations } from "./migrate";
import { sanitizeBody } from "./security";
import { startNotificationScheduler } from "./notifications";

const app = express();
const httpServer = createServer(app);
setupSocket(httpServer);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

// ── Security headers (helmet) ────────────────────────────────────────────────
const isProduction = process.env.NODE_ENV === "production";
app.use(
  helmet({
    // CSP is off in development (Vite hot-reload injects inline scripts).
    // In production the built bundle has no inline scripts so CSP can be strict.
    contentSecurityPolicy: isProduction
      ? {
          directives: {
            defaultSrc:    ["'self'"],
            scriptSrc:     ["'self'"],
            styleSrc:      ["'self'", "'unsafe-inline'"], // Tailwind injects styles at runtime
            imgSrc:        ["'self'", "data:", "blob:"],
            connectSrc:    ["'self'", "wss:", "ws:"],     // Socket.io WebSocket
            fontSrc:       ["'self'", "data:"],
            objectSrc:     ["'none'"],
            // Allow framing from same origin — needed for Replit preview iframe.
            // We use SAMEORIGIN (not DENY) so the Replit preview pane can embed
            // the app on the same replit.dev domain without CSP violations.
            frameAncestors:["'self'"],
          },
        }
      : false,
    // Disable COEP — required for Replit WebSocket + dev-mode compatibility
    crossOriginEmbedderPolicy: false,
    // SAMEORIGIN is set via CSP frameAncestors above; disable the legacy header
    // to avoid conflicts (helmet sets DENY by default which breaks iframe preview).
    frameguard: false,
  }),
);

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
    limit: "2mb",
  }),
);

app.use(express.urlencoded({ extended: false, limit: "2mb" }));

// ── Global input sanitisation (strips null bytes + HTML tags from req.body) ──
app.use(sanitizeBody);

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

// ── Request logging (method + path + status + duration only) ─────────────────
// We deliberately do NOT log response bodies to avoid leaking sensitive data
// (passwords, tokens, user PII). Errors are logged separately via the error handler.
const SENSITIVE_PATHS = new Set(["/api/login", "/api/me", "/api/logout"]);

app.use((req, res, next) => {
  const start = Date.now();
  const reqPath = req.path;
  let statusCode = 200;

  const originalJson = res.json.bind(res);
  res.json = function (body: any, ...args: any[]) {
    statusCode = res.statusCode;
    return originalJson(body, ...args);
  };

  res.on("finish", () => {
    if (!reqPath.startsWith("/api")) return;
    const duration = Date.now() - start;
    const isSensitive = SENSITIVE_PATHS.has(reqPath);
    const isError = res.statusCode >= 400;

    let logLine = `${req.method} ${reqPath} ${res.statusCode} in ${duration}ms`;

    // Only log short error messages for debugging — never log success response bodies
    // to prevent PII (user data, tokens, etc.) from appearing in server logs.
    if (isError && !isSensitive) {
      logLine += ` [error response omitted — check error handler for details]`;
    }

    log(logLine);
  });

  next();
});

(async () => {
  await runMigrations();
  await registerRoutes(httpServer, app);

  // ── Start the task notification scheduler ──────────────────────────────────
  startNotificationScheduler();

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    // Log full error for debugging, but never log req.body in production
    // to avoid leaking passwords or tokens in crash reports.
    if (isProduction) {
      console.error(`[error] ${status} — ${message}`);
    } else {
      console.error("Internal Server Error:", err);
    }

    if (res.headersSent) {
      return next(err);
    }

    return res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
    },
  );
})();
