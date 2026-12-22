import { Router } from 'express';
import { z } from 'zod';
import {
  authenticateUser,
  createBearerToken,
  createUser,
  ensureDemoUser,
  revokeToken,
  updateUserProfile,
} from '../lib/auth.js';
import { getUserPreferences } from '../services/preferences.js';
import { requireAuth, type AuthenticatedRequest } from './middleware.js';

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1).max(80),
  city: z.string().default('Bengaluru'),
  address: z.string().optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).default('veg'),
  allergens: z.array(z.string()).default([]),
  budget: z.number().min(50).max(50000).default(500),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const profileUpdateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().min(1).max(60).optional(),
  address: z.string().min(3).max(240).optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().min(50).max(50000).optional(),
});

authRouter.post('/signup', async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid input' });
      return;
    }
    const user = await createUser(parsed.data);
    const token = await createBearerToken(user.id, 'web-signup');
    res.status(201).json({ user, token });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
      return;
    }
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Valid email and password are required.' });
      return;
    }
    const user = await authenticateUser(parsed.data.email, parsed.data.password);
    if (!user) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
      return;
    }
    const token = await createBearerToken(user.id, 'web-login');
    res.json({ user, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/demo', async (_req, res, next) => {
  try {
    const creds = await ensureDemoUser();
    const user = await authenticateUser(creds.email, creds.password);
    if (!user) {
      res.status(500).json({ error: 'DEMO_ERROR', message: 'Could not initialize demo user.' });
      return;
    }
    const token = await createBearerToken(user.id, 'demo-session');
    res.json({ user, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    if (req.authToken) await revokeToken(req.authToken);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const preferences = await getUserPreferences(req.user!);
    res.json({ user: req.user, preferences });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid profile data' });
      return;
    }
    const user = await updateUserProfile(req.user!.id, parsed.data);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/mcp-token', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const token = await createBearerToken(req.user!.id, 'mcp-client', 30);
    res.json({ token });
  } catch (err) {
    next(err);
  }
});
