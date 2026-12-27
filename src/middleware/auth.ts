// src/middleware/auth.ts
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    fullName: string;
    role: string;
    organizationId: number | null;
    branchId: number | null;
    credentials: string;
    phone: string;
  };
}

export const AUTH_REQUIRED = process.env['REQUIRE_AUTH'] === 'true';

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    if (!AUTH_REQUIRED) {
      next();
      return;
    }
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    if (!AUTH_REQUIRED) {
      next();
      return;
    }
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
    return;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : 'auth/invalid-token';
    console.error('Error verifying Firebase ID token:', code);
    res.status(401).json({
      error:
        code === 'auth/id-token-expired'
          ? 'Session token expired. Please sign in again.'
          : 'Unauthorized: Invalid or expired token',
      code,
    });
    return;
  }
};
