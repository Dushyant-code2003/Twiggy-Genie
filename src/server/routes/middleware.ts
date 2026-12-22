import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '../../shared/types.js';
import { extractBearerToken, getUserByToken } from '../lib/auth.js';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token =
      extractBearerToken(req.headers.authorization) ||
      (typeof req.query.token === 'string' ? req.query.token : null);
    if (!token) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Missing Authorization: Bearer <token> header.',
      });
      return;
    }
    const user = await getUserByToken(token);
    if (!user) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Invalid or expired bearer token.',
      });
      return;
    }
    req.user = user;
    req.authToken = token;
    next();
  } catch (err) {
    next(err);
  }
}
