import type { NextFunction, Request, Response } from "express";

function parseOrigins(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === "") {
    return ["http://localhost:5173"];
  }
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export function createCorsMiddleware(originsEnv?: string) {
  const allowed = new Set(parseOrigins(originsEnv ?? process.env.OPSPILOT_CORS_ORIGINS));

  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (origin !== undefined && allowed.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    next();
  };
}