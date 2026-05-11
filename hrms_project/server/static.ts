import express, { type Express, Request, Response } from "express";
import fs from "fs";
import path from "path";

export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(express.static(distPath));

  // Return a proper 404 JSON for any /api/* route that wasn't matched above.
  // Without this, the SPA fallback below would return index.html for unregistered
  // API paths, making debugging very confusing.
  app.use("/api/{*path}", (_req: Request, res: Response) => {
    res.status(404).json({ message: "API endpoint not found" });
  });

  // SPA fallback — serve index.html for all non-API routes so that client-side
  // routing (e.g. /dashboard, /tasks) works after a hard refresh.
  app.use("/{*path}", (_req: Request, res: Response) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
