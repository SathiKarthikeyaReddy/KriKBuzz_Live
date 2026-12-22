import crypto from 'node:crypto';
import type { AppConfig } from '../config.js';
import type { MatchTeam } from '../types.js';
import type { DatabaseAdapter } from './adapter.js';
import { runMigrations } from './migrations.js';
import { PostgresAdapter } from './postgres.js';
import { SqliteAdapter } from './sqlite.js';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const DEMO_TEAM_A: MatchTeam = {
  code: 'MUM',
  name: 'Mumbai Strikers',
  color: '#38BDF8',
  players: [
    'R. Sharma',
    'I. Kishan',
    'S. Yadav',
    'T. Varma',
    'H. Pandya',
    'T. David',
    'K. Pollard',
    'J. Bumrah',
    'T. Boult',
    'P. Chawla',
    'A. Madhwal',
  ],
};

const DEMO_TEAM_B: MatchTeam = {
  code: 'BLR',
  name: 'Bengaluru Challengers',
  color: '#EF4444',
  players: [
    'V. Kohli',
    'F. du Plessis',
    'R. Patidar',
    'G. Maxwell',
    'C. Green',
    'D. Karthik',
    'M. Lomror',
    'M. Siraj',
    'Y. Dayal',
    'K. Sharma',
    'L. Ferguson',
  ],
};

const MATCH2_TEAM_A: MatchTeam = {
  code: 'CHE',
  name: 'Chennai Kings',
  color: '#F59E0B',
  players: [
    'R. Gaikwad',
    'D. Conway',
    'A. Rahane',
    'S. Dube',
    'R. Jadeja',
    'M.S. Dhoni',
    'M. Ali',
    'D. Chahar',
    'M. Pathirana',
    'T. Deshpande',
    'M. Theekshana',
  ],
};

const MATCH2_TEAM_B: MatchTeam = {
  code: 'KOL',
  name: 'Kolkata Knights',
  color: '#A855F7',
  players: [
    'S. Narine',
    'P. Salt',
    'V. Iyer',
    'S. Iyer',
    'R. Singh',
    'A. Russell',
    'N. Rana',
    'M. Starc',
    'V. Chakravarthy',
    'H. Rana',
    'S. Sharma',
  ],
};

export function createDatabaseAdapter(databaseUrl: string): DatabaseAdapter {
  if (databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://')) {
    return new PostgresAdapter(databaseUrl);
  }
  const filePath = databaseUrl.startsWith('sqlite:')
    ? databaseUrl.slice('sqlite:'.length)
    : databaseUrl || './data/krikbuzz.db';
  return new SqliteAdapter(filePath);
}

export async function initializeDatabase(config: AppConfig): Promise<DatabaseAdapter> {
  const db = createDatabaseAdapter(config.DATABASE_URL);
  await runMigrations(db);
  await seedDatabase(db, config);
  return db;
}

async function seedDatabase(db: DatabaseAdapter, config: AppConfig): Promise<void> {
  const now = new Date().toISOString();

  // Seed admin user idempotently
  const adminCheck = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
    config.ADMIN_EMAIL.toLowerCase(),
  ]);
  if (adminCheck.rowCount === 0) {
    await db.execute(
      'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [
        'user-admin',
        config.ADMIN_EMAIL.toLowerCase(),
        'Match Admin',
        hashPassword(config.ADMIN_PASSWORD),
        'admin',
        now,
      ]
    );
  }

  // Seed demo fan user idempotently
  const fanCheck = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
    config.DEMO_FAN_EMAIL.toLowerCase(),
  ]);
  if (fanCheck.rowCount === 0) {
    await db.execute(
      'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [
        'user-demo-fan',
        config.DEMO_FAN_EMAIL.toLowerCase(),
        'Aarav Fan',
        hashPassword(config.DEMO_FAN_PASSWORD),
        'fan',
        now,
      ]
    );
  }

  // Seed always-live `demo` match (required ID: demo)
  const demoMatch = await db.query<{ id: string }>('SELECT id FROM matches WHERE id = $1', ['demo']);
  if (demoMatch.rowCount === 0) {
    await db.execute(
      `INSERT INTO matches (
        id, title, short_title, venue, format, status, max_overs,
        team_a_json, team_b_json, toss_winner, toss_decision,
        current_cycle, current_innings, target, last_seq, result_text, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [
        'demo',
        'Mumbai Strikers vs Bengaluru Challengers',
        'MUM vs BLR',
        'Wankhede Stadium, Mumbai',
        `T${config.DEMO_MAX_OVERS} Exhibition`,
        'live',
        config.DEMO_MAX_OVERS,
        JSON.stringify(DEMO_TEAM_A),
        JSON.stringify(DEMO_TEAM_B),
        'MUM',
        'bat',
        1,
        1,
        null,
        0,
        null,
        now,
        now,
      ]
    );
  }

  // Seed a second match for match switcher / manual admin simulation
  const match2 = await db.query<{ id: string }>('SELECT id FROM matches WHERE id = $1', [
    'che-vs-kol',
  ]);
  if (match2.rowCount === 0) {
    await db.execute(
      `INSERT INTO matches (
        id, title, short_title, venue, format, status, max_overs,
        team_a_json, team_b_json, toss_winner, toss_decision,
        current_cycle, current_innings, target, last_seq, result_text, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [
        'che-vs-kol',
        'Chennai Kings vs Kolkata Knights',
        'CHE vs KOL',
        'M. A. Chidambaram Stadium, Chennai',
        'T6 Classic',
        'live',
        6,
        JSON.stringify(MATCH2_TEAM_A),
        JSON.stringify(MATCH2_TEAM_B),
        'CHE',
        'bat',
        1,
        1,
        null,
        0,
        null,
        now,
        now,
      ]
    );
  }
}
