import crypto from 'node:crypto';
import type { DietType, UserProfile } from '../../shared/types.js';
import { boolVal, getDb } from '../db/index.js';
import { getCityDefaults, normalizeCity } from './geo.js';
import { normalizeAllergens, normalizeDiet } from './guardrails.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string;
  budget: number;
  is_eval: number | boolean;
  created_at: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(key, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function rowToProfile(row: UserRow): UserProfile {
  let allergens: string[] = [];
  try {
    allergens = JSON.parse(row.allergens || '[]');
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    address: row.address,
    city: row.city,
    lat: Number(row.lat),
    lng: Number(row.lng),
    diet: normalizeDiet(row.diet),
    allergens: normalizeAllergens(allergens),
    budget: Number(row.budget),
    is_eval: boolVal(row.is_eval),
    created_at: row.created_at,
  };
}

export async function createBearerToken(userId: string, label = 'session', ttlDays = 30): Promise<string> {
  const db = await getDb();
  const rawToken = `twg_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  await db.execute(
    `INSERT INTO auth_tokens (token_hash, user_id, label, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [tokenHash, userId, label, now.toISOString(), expires.toISOString()],
  );
  return rawToken;
}

export async function getUserByToken(rawToken: string): Promise<UserProfile | null> {
  if (!rawToken) return null;
  const db = await getDb();
  const tokenHash = hashToken(rawToken.trim());
  const tokenRow = await db.queryOne<{ user_id: string; expires_at: string }>(
    'SELECT user_id, expires_at FROM auth_tokens WHERE token_hash = ?',
    [tokenHash],
  );
  if (!tokenRow) return null;
  if (new Date(tokenRow.expires_at).getTime() < Date.now()) {
    await db.execute('DELETE FROM auth_tokens WHERE token_hash = ?', [tokenHash]);
    return null;
  }
  const userRow = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [tokenRow.user_id]);
  return userRow ? rowToProfile(userRow) : null;
}

export async function revokeToken(rawToken: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM auth_tokens WHERE token_hash = ?', [hashToken(rawToken.trim())]);
}

export async function createUser(input: {
  email: string;
  password: string;
  name: string;
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  diet?: DietType | string;
  allergens?: string[];
  budget?: number;
  is_eval?: boolean;
}): Promise<UserProfile> {
  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  const city = normalizeCity(input.city);
  const cityDefaults = getCityDefaults(city);
  const id = `u_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const budget = Math.max(50, Math.round(Number(input.budget ?? 500)));

  await db.execute(
    `INSERT INTO users (id, email, password_hash, name, address, city, lat, lng, diet, allergens, budget, is_eval, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      email,
      hashPassword(input.password),
      input.name.trim(),
      (input.address || cityDefaults.defaultAddress).trim(),
      city,
      Number(input.lat ?? cityDefaults.lat),
      Number(input.lng ?? cityDefaults.lng),
      diet,
      JSON.stringify(allergens),
      budget,
      Boolean(input.is_eval),
      now,
    ],
  );

  const row = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [id]);
  if (!row) throw new Error('Failed to create user');
  return rowToProfile(row);
}

export async function authenticateUser(email: string, password: string): Promise<UserProfile | null> {
  const db = await getDb();
  const row = await db.queryOne<UserRow>('SELECT * FROM users WHERE email = ?', [
    email.trim().toLowerCase(),
  ]);
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return rowToProfile(row);
}

export async function updateUserProfile(
  userId: string,
  updates: Partial<Pick<UserProfile, 'name' | 'address' | 'city' | 'lat' | 'lng' | 'diet' | 'allergens' | 'budget'>>,
): Promise<UserProfile> {
  const db = await getDb();
  const current = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
  if (!current) throw new Error('User not found');

  const city = updates.city ? normalizeCity(updates.city) : current.city;
  const cityDefaults = getCityDefaults(city);
  const cityChanged = city !== current.city;

  const nextName = updates.name?.trim() || current.name;
  const nextAddress =
    updates.address?.trim() || (cityChanged ? cityDefaults.defaultAddress : current.address);
  const nextLat = updates.lat ?? (cityChanged ? cityDefaults.lat : Number(current.lat));
  const nextLng = updates.lng ?? (cityChanged ? cityDefaults.lng : Number(current.lng));
  const nextDiet = updates.diet ? normalizeDiet(updates.diet) : normalizeDiet(current.diet);
  const nextAllergens =
    updates.allergens !== undefined
      ? normalizeAllergens(updates.allergens)
      : normalizeAllergens(JSON.parse(current.allergens || '[]'));
  const nextBudget =
    updates.budget !== undefined
      ? Math.max(50, Math.round(Number(updates.budget)))
      : Number(current.budget);

  await db.execute(
    `UPDATE users SET name = ?, address = ?, city = ?, lat = ?, lng = ?, diet = ?, allergens = ?, budget = ? WHERE id = ?`,
    [
      nextName,
      nextAddress,
      city,
      nextLat,
      nextLng,
      nextDiet,
      JSON.stringify(nextAllergens),
      nextBudget,
      userId,
    ],
  );

  const updated = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
  return rowToProfile(updated!);
}

export function extractBearerToken(authHeader?: string | string[]): string | null {
  if (!authHeader) return null;
  const val = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  const match = /^Bearer\s+(.+)$/i.exec(val.trim());
  return match ? match[1].trim() : null;
}

export async function ensureDemoUser(): Promise<{ email: string; password: string }> {
  const db = await getDb();
  const demoEmail = 'demo@twiggygenie.app';
  const existing = await db.queryOne<UserRow>('SELECT * FROM users WHERE email = ?', [demoEmail]);
  if (!existing) {
    await createUser({
      email: demoEmail,
      password: 'Password123!',
      name: 'Aarav Sharma',
      city: 'Bengaluru',
      address: '100 Feet Road, Indiranagar, Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      budget: 500,
    });
  }
  return { email: demoEmail, password: 'Password123!' };
}
