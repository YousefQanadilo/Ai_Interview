import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import test from 'node:test';
import { createOwnerIdentity, OWNER_COOKIE, ownerSecretFromEnv, verifyOwnerCookie } from './ownerIdentity';

const SECRET = 'test-secret-that-is-at-least-32-characters-long';

async function withApp(run: (url: string) => Promise<void>) {
  const app = express();
  app.use(createOwnerIdentity({ secret: SECRET, secureCookie: true }));
  app.get('/whoami', (_request, response) => { response.json({ ownerId: response.locals.ownerId }); });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start');
  try {
    await run(`http://127.0.0.1:${address.port}/whoami`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const cookieValue = (setCookie: string) => setCookie.split(';')[0].split('=').slice(1).join('=');

test('new visitors get a signed, HttpOnly, Secure owner cookie', async () => {
  await withApp(async (url) => {
    const response = await fetch(url);
    const setCookie = response.headers.get('set-cookie') ?? '';
    assert.match(setCookie, new RegExp(`^${OWNER_COOKIE}=`));
    for (const flag of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/api']) assert.ok(setCookie.includes(flag), flag);
    const { ownerId } = await response.json() as { ownerId: string };
    assert.equal(verifyOwnerCookie(decodeURIComponent(cookieValue(setCookie)), SECRET), ownerId);
  });
});

test('a valid cookie keeps the same owner and a forged one is replaced', async () => {
  await withApp(async (url) => {
    const first = await fetch(url);
    const cookie = `${OWNER_COOKIE}=${cookieValue(first.headers.get('set-cookie') ?? '')}`;
    const { ownerId } = await first.json() as { ownerId: string };

    const again = await fetch(url, { headers: { cookie } });
    assert.equal((await again.json() as { ownerId: string }).ownerId, ownerId);
    assert.equal(again.headers.get('set-cookie'), null);

    const forged = await fetch(url, { headers: { cookie: `${OWNER_COOKIE}=${encodeURIComponent(`${ownerId}.not-a-real-signature`)}` } });
    assert.notEqual((await forged.json() as { ownerId: string }).ownerId, ownerId);

    const otherOwner = await fetch(url, { headers: { cookie: `${OWNER_COOKIE}=${encodeURIComponent(`someone-else.${cookie.split('.').pop()}`)}` } });
    assert.notEqual((await otherOwner.json() as { ownerId: string }).ownerId, 'someone-else');
  });
});

test('production refuses to start without SESSION_SECRET, and short secrets are rejected', () => {
  assert.throws(() => ownerSecretFromEnv({ NODE_ENV: 'production' }), /SESSION_SECRET is required/);
  assert.equal(ownerSecretFromEnv({ NODE_ENV: 'production', SESSION_SECRET: SECRET }), SECRET);
  assert.throws(() => createOwnerIdentity({ secret: 'short', secureCookie: false }), /at least 32/);
});
