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
  email_verified: number;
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
    email_verified: Boolean(row.email_verified),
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

export function deleteAllSessionsForUser(userId: string): void {
  getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

function hashOtp(otp: string): string {
  return crypto.createHash('sha256').update(otp.trim()).digest('hex');
}

export function getUserByEmail(email: string): UserProfile | null {
  const row = getDb()
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as UserRow | undefined;
  return row ? toUserProfile(row) : null;
}

/**
 * Create a single-use, hashed, expiring 6-digit OTP for email verification or password reset.
 * Invalidates prior unused OTPs for the same user + purpose.
 */
export function createEmailOtp(
  userId: string,
  email: string,
  purpose: 'verify_email' | 'reset_password',
): { otp: string; expiresAt: string } {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const otp = String(crypto.randomInt(100000, 1000000));
  const id = `otp_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.otpTtlMinutes * 60 * 1000).toISOString();

  db.prepare(
    'UPDATE email_otps SET consumed_at = ? WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL',
  ).run(now.toISOString(), userId, purpose);

  db.prepare(
    `INSERT INTO email_otps (id, user_id, email, purpose, otp_hash, attempts, expires_at, consumed_at, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, NULL, ?)`,
  ).run(id, userId, normalizedEmail, purpose, hashOtp(otp), expiresAt, now.toISOString());

  return { otp, expiresAt };
}

/**
 * Verify a 6-digit OTP (checks expiry, single-use, max 5 attempts, timing-safe hash compare).
 */
export function verifyEmailOtp(
  email: string,
  otp: string,
  purpose: 'verify_email' | 'reset_password',
): { ok: true; userId: string } | { ok: false; error: string; code: string } {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT id, user_id, otp_hash, attempts, expires_at, consumed_at
       FROM email_otps
       WHERE email = ? AND purpose = ? AND consumed_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(normalizedEmail, purpose) as
    | {
        id: string;
        user_id: string;
        otp_hash: string;
        attempts: number;
        expires_at: string;
        consumed_at: string | null;
      }
    | undefined;

  if (!row) {
    return { ok: false, error: 'No active OTP found. Please request a new code.', code: 'OTP_NOT_FOUND' };
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return { ok: false, error: 'This OTP has expired. Please request a new code.', code: 'OTP_EXPIRED' };
  }
  if (row.attempts >= 5) {
    return { ok: false, error: 'Too many invalid attempts. Please request a new OTP.', code: 'OTP_LOCKED' };
  }

  const providedHash = Buffer.from(hashOtp(otp), 'hex');
  const expectedHash = Buffer.from(row.otp_hash, 'hex');
  const matches =
    providedHash.length === expectedHash.length &&
    crypto.timingSafeEqual(providedHash, expectedHash);

  if (!matches) {
    db.prepare('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    return { ok: false, error: 'Invalid OTP code. Please check and try again.', code: 'OTP_INVALID' };
  }

  db.prepare('UPDATE email_otps SET consumed_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
  return { ok: true, userId: row.user_id };
}

export function markEmailVerified(userId: string): UserProfile | null {
  getDb().prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(userId);
  return getUserById(userId);
}

export function setUserPassword(userId: string, newPassword: string): void {
  getDb().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), userId);
  // Security best practice: revoke all old sessions after password reset
  deleteAllSessionsForUser(userId);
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
  emailVerified?: boolean;
}): { user: UserProfile; token: string } {
  const db = getDb();
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const center = getCityCenter(params.city);
  const address = params.address?.trim() || center.defaultAddress;
  const allergens = normalizeAllergens(params.allergens);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, diet, allergens_json, city, address, lat, lng, budget, is_eval, email_verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    params.emailVerified === false ? 0 : 1,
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
