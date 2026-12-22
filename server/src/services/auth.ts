import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { AppConfig } from '../config.js';
import type { DatabaseAdapter } from '../db/adapter.js';
import { hashPassword, verifyPassword } from '../db/index.js';
import type { User, UserRole } from '../types.js';

export interface AuthPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export class AuthError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export class AuthService {
  constructor(
    private db: DatabaseAdapter,
    private config: AppConfig
  ) {}

  signToken(user: User): string {
    const payload: AuthPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };
    return jwt.sign(payload, this.config.JWT_SECRET, {
      expiresIn: this.config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  }

  verifyToken(token: string): AuthPayload {
    const decoded = jwt.verify(token, this.config.JWT_SECRET);
    if (typeof decoded === 'string' || !decoded.sub || !decoded.role) {
      throw new AuthError(401, 'Invalid authentication token');
    }
    return {
      sub: String(decoded.sub),
      email: String(decoded.email),
      name: String(decoded.name),
      role: decoded.role === 'admin' ? 'admin' : 'fan',
    };
  }

  async signup(email: string, password: string, name: string): Promise<{ token: string; user: User }> {
    const normalizedEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    const existing = await this.db.query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1',
      [normalizedEmail]
    );
    if (existing.rowCount > 0) {
      throw new AuthError(409, 'An account with this email already exists');
    }

    const id = `user-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    const passwordHash = hashPassword(password);

    // Server ALWAYS forces 'fan' role on public signup — never trusts client input
    const role: UserRole = 'fan';

    await this.db.execute(
      'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, normalizedEmail, cleanName, passwordHash, role, createdAt]
    );

    const user: User = { id, email: normalizedEmail, name: cleanName, role, createdAt };
    return { token: this.signToken(user), user };
  }

  async login(email: string, password: string): Promise<{ token: string; user: User }> {
    const normalizedEmail = email.trim().toLowerCase();
    const res = await this.db.query<UserRow>(
      'SELECT id, email, name, password_hash, role, created_at FROM users WHERE email = $1',
      [normalizedEmail]
    );
    if (res.rowCount === 0) {
      throw new AuthError(401, 'Invalid email or password');
    }
    const row = res.rows[0];
    if (!verifyPassword(password, row.password_hash)) {
      throw new AuthError(401, 'Invalid email or password');
    }
    const user = toUser(row);
    return { token: this.signToken(user), user };
  }

  async getById(id: string): Promise<User | null> {
    const res = await this.db.query<UserRow>(
      'SELECT id, email, name, password_hash, role, created_at FROM users WHERE id = $1',
      [id]
    );
    return res.rowCount > 0 ? toUser(res.rows[0]) : null;
  }

  requireAuth = (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    try {
      req.user = this.verifyToken(token);
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  };

  optionalAuth = (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      try {
        req.user = this.verifyToken(header.slice('Bearer '.length).trim());
      } catch {
        // Ignore invalid optional token
      }
    }
    next();
  };

  requireRole = (role: UserRole) => {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (req.user.role !== role) {
        res.status(403).json({ error: `Forbidden: requires ${role} role.` });
        return;
      }
      next();
    };
  };
}
