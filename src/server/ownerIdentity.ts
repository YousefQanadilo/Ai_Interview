import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Sprint 3 security fix (McCumber's Cube: Confidentiality + Integrity, Technology).
 *
 * Every browser gets a random owner ID in a signed, HttpOnly cookie. Saved interview
 * sessions are tied to that owner ID, so one user can no longer list, read or overwrite
 * another user's sessions through /api/v1/sessions. This is a stand-in until the app
 * has real student accounts; the routes only depend on `response.locals.ownerId`, so a
 * login system can replace this middleware later without touching them.
 */
export const OWNER_COOKIE = 'interview_owner';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export interface OwnerIdentityOptions {
  /** HMAC key used to sign the cookie. Read from SESSION_SECRET in production. */
  secret: string;
  /** Adds the Secure flag so the cookie is only sent over HTTPS. */
  secureCookie: boolean;
}

function sign(ownerId: string, secret: string): string {
  return createHmac('sha256', secret).update(ownerId).digest('base64url');
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

/** Returns the owner ID if the cookie value was signed with our secret, otherwise null. */
export function verifyOwnerCookie(value: string | undefined, secret: string): string | null {
  if (!value) return null;
  const dot = value.lastIndexOf('.');
  if (dot <= 0) return null;
  const ownerId = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1));
  const expected = Buffer.from(sign(ownerId, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return ownerId;
}

export function createOwnerIdentity({ secret, secureCookie }: OwnerIdentityOptions) {
  if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');

  return (request: Request, response: Response, next: NextFunction): void => {
    let ownerId = verifyOwnerCookie(readCookie(request.headers.cookie, OWNER_COOKIE), secret);
    if (!ownerId) {
      ownerId = randomUUID();
      const value = encodeURIComponent(`${ownerId}.${sign(ownerId, secret)}`);
      const flags = ['Path=/api', 'HttpOnly', 'SameSite=Strict', `Max-Age=${ONE_YEAR_SECONDS}`];
      if (secureCookie) flags.push('Secure');
      response.append('Set-Cookie', `${OWNER_COOKIE}=${value}; ${flags.join('; ')}`);
    }
    response.locals.ownerId = ownerId;
    next();
  };
}

/** Production must provide SESSION_SECRET; local development falls back to a per-process key. */
export function ownerSecretFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET is required in production (see .env.example)');
  }
  console.warn('SESSION_SECRET is not set; using a temporary dev key. Saved history resets on restart.');
  return randomBytes(32).toString('hex');
}
