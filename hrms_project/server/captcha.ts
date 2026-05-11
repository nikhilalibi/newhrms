import { Request, Response, NextFunction } from "express";

export async function verifyCaptcha(
  _req: Request,
  _res: Response,
  next: NextFunction
) {
  next();
}
