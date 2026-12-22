import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:4000'),
  JWT_SECRET: z.string().min(8).default('dev-only-change-me-in-production-use-long-random-secret'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ADMIN_EMAIL: z.string().email().default('admin@krikbuzz.live'),
  ADMIN_PASSWORD: z.string().min(6).default('Admin@12345'),
  DEMO_FAN_EMAIL: z.string().email().default('fan@krikbuzz.live'),
  DEMO_FAN_PASSWORD: z.string().min(6).default('Fan@12345'),
  DATABASE_URL: z.string().default('sqlite:./data/krikbuzz.db'),
  SIMULATOR_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v.toLowerCase() !== 'false' && v !== '0'),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(200).max(3000).default(2500),
  DEMO_MAX_OVERS: z.coerce.number().int().min(2).max(20).default(6),
  REDIS_URL: z.string().optional().default(''),
  AI_PROVIDER: z
    .enum(['auto', 'gemini', 'groq', 'openrouter', 'openai', 'custom', 'none'])
    .default('auto'),
  AI_MODEL: z.string().optional().default(''),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(20000).default(10000),
  GEMINI_API_KEY: z.string().optional().default(''),
  GROQ_API_KEY: z.string().optional().default(''),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  AI_BASE_URL: z.string().optional().default(''),
  AI_API_KEY: z.string().optional().default(''),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz.live'),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  const parsed = envSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    const formatted = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  const cfg = parsed.data;
  if (cfg.NODE_ENV === 'production' && cfg.JWT_SECRET.startsWith('dev-only-')) {
    console.warn('[SECURITY] Using default JWT_SECRET in production. Set a strong JWT_SECRET env var!');
  }
  return cfg;
}
