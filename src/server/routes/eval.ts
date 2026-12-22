import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createBearerToken, createUser } from '../lib/auth.js';

export const evalRouter = Router();

const evalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().default('nonveg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default('Bengaluru'),
  budget: z.number().positive().optional().default(500),
  address: z.string().optional(),
  name: z.string().optional(),
});

/**
 * REQUIRED CONTRACT for automated evaluation:
 * POST /api/eval/token
 * Creates a fresh isolated user with the requested profile and returns { token, user }.
 */
evalRouter.post('/token', async (req, res, next) => {
  try {
    const parsed = evalTokenSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid eval profile payload',
      });
      return;
    }

    const nonce = crypto.randomBytes(6).toString('hex');
    const user = await createUser({
      email: `eval-${nonce}@twiggy-eval.local`,
      password: crypto.randomBytes(16).toString('hex'),
      name: parsed.data.name || `Eval User ${nonce.slice(0, 4)}`,
      city: parsed.data.city,
      address: parsed.data.address,
      diet: parsed.data.diet,
      allergens: parsed.data.allergens,
      budget: parsed.data.budget,
      is_eval: true,
    });

    const token = await createBearerToken(user.id, 'eval-token', 7);
    res.status(201).json({
      token,
      user: {
        id: user.id,
        city: user.city,
        address: user.address,
        diet: user.diet,
        allergens: user.allergens,
        budget: user.budget,
      },
    });
  } catch (err) {
    next(err);
  }
});
