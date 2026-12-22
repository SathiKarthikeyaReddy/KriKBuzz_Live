import { Router } from 'express';
import { z } from 'zod';
import { AuthError, type AuthService } from '../services/auth.js';

const signupSchema = z.object({
  email: z.string().email('Please provide a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
});

const loginSchema = z.object({
  email: z.string().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export function createAuthRouter(auth: AuthService): Router {
  const router = Router();

  router.post('/auth/signup', async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid signup payload' });
      return;
    }
    try {
      const result = await auth.signup(parsed.data.email, parsed.data.password, parsed.data.name);
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      console.error('[Auth signup error]', err);
      res.status(500).json({ error: 'Unable to create account' });
    }
  });

  router.post('/auth/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login payload' });
      return;
    }
    try {
      const result = await auth.login(parsed.data.email, parsed.data.password);
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      console.error('[Auth login error]', err);
      res.status(500).json({ error: 'Unable to sign in' });
    }
  });

  router.get('/auth/me', auth.requireAuth, async (req, res) => {
    const user = await auth.getById(req.user!.sub);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user });
  });

  return router;
}
