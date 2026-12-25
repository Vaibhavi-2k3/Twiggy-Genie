import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.js';
import { config } from './config.js';
import { getCityCenter, normalizeAllergens } from '../shared/safety.js';
import type { Diet, UserProfile } from '../shared/schemas.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  diet: Diet;
  allergens_json: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  is_eval: number;
  created_at: string;
}

export function toUserProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    diet: row.diet,
    allergens: normalizeAllergens(JSON.parse(row.allergens_json || '[]') as string[]),
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    budget: row.budget,
    created_at: row.created_at,
  };
}

/** Hash passwords using Node's built-in scrypt (zero native dependencies). */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function createSession(userId: string): string {
  const db = getDb();
  const token = `tw_${crypto.randomBytes(24).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.sessionTtlDays * 24 * 60 * 60 * 1000);

  db.prepare(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  ).run(token, userId, now.toISOString(), expiresAt.toISOString());

  return token;
}

export function deleteSession(token: string): void {
  getDb().prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function getUserById(userId: string): UserProfile | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? toUserProfile(row) : null;
}

export function getUserByToken(token: string): UserProfile | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ?`,
    )
    .get(token, new Date().toISOString()) as UserRow | undefined;

  return row ? toUserProfile(row) : null;
}

export function createUser(params: {
  name: string;
  email: string;
  password: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address?: string;
  budget: number;
  isEval?: boolean;
}): { user: UserProfile; token: string } {
  const db = getDb();
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const center = getCityCenter(params.city);
  const address = params.address?.trim() || center.defaultAddress;
  const allergens = normalizeAllergens(params.allergens);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, diet, allergens_json, city, address, lat, lng, budget, is_eval, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.email.toLowerCase(),
    params.name,
    hashPassword(params.password),
    params.diet,
    JSON.stringify(allergens),
    params.city,
    address,
    center.lat,
    center.lng,
    params.budget,
    params.isEval ? 1 : 0,
    now,
  );

  const user = getUserById(id)!;
  const token = createSession(id);
  return { user, token };
}

export function createEvalUser(params: {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}): { user: UserProfile; token: string } {
  const tag = crypto.randomBytes(6).toString('hex');
  return createUser({
    name: `Eval User ${tag}`,
    email: `eval-${tag}@twiggy.local`,
    password: crypto.randomBytes(16).toString('hex'),
    diet: params.diet,
    allergens: params.allergens,
    city: params.city,
    budget: params.budget,
    isEval: true,
  });
}

export function authenticateUser(email: string, password: string): { user: UserProfile; token: string } | null {
  const row = getDb()
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.toLowerCase()) as UserRow | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  const token = createSession(row.id);
  return { user: toUserProfile(row), token };
}

export function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    diet?: Diet;
    allergens?: string[];
    city?: string;
    address?: string;
    budget?: number;
    lat?: number;
    lng?: number;
  },
): UserProfile {
  const current = getUserById(userId);
  if (!current) {
    throw new Error('User not found');
  }

  const nextCity = updates.city ?? current.city;
  const cityChanged = nextCity.toLowerCase() !== current.city.toLowerCase();
  const center = getCityCenter(nextCity);

  const nextLat = updates.lat ?? (cityChanged ? center.lat : current.lat);
  const nextLng = updates.lng ?? (cityChanged ? center.lng : current.lng);
  const nextAddress = updates.address ?? (cityChanged ? center.defaultAddress : current.address);
  const nextAllergens = updates.allergens ? normalizeAllergens(updates.allergens) : current.allergens;

  getDb()
    .prepare(
      `UPDATE users
       SET name = ?, diet = ?, allergens_json = ?, city = ?, address = ?, lat = ?, lng = ?, budget = ?
       WHERE id = ?`,
    )
    .run(
      updates.name ?? current.name,
      updates.diet ?? current.diet,
      JSON.stringify(nextAllergens),
      nextCity,
      nextAddress,
      nextLat,
      nextLng,
      updates.budget ?? current.budget,
      userId,
    );

  return getUserById(userId)!;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && /^Bearer\s+/i.test(header)) {
    return header.replace(/^Bearer\s+/i, '').trim() || null;
  }
  // Support SSE EventSource query token for browser live tracking (where custom headers aren't supported)
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  return null;
}

export interface AuthedRequest extends Request {
  user?: UserProfile;
  token?: string;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Provide Authorization: Bearer <token>.' });
    return;
  }
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired bearer token.' });
    return;
  }
  req.user = user;
  req.token = token;
  next();
}
