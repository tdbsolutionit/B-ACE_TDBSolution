import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthService } from '../src/auth/auth.service';

test('COOKIE_SECURE overrides WEB_ORIGIN when setting cookie Secure', () => {
  const originalCookieSecure = process.env.COOKIE_SECURE;
  const originalWebOrigin = process.env.WEB_ORIGIN;
  const service = new AuthService({} as any, {} as any);
  const getSecureOption = () => (service as any).getCookieOptions('/').secure;

  try {
    process.env.COOKIE_SECURE = 'false';
    process.env.WEB_ORIGIN = 'https://crm.example.test';
    assert.equal(getSecureOption(), false);

    process.env.COOKIE_SECURE = 'true';
    process.env.WEB_ORIGIN = 'http://192.168.103.8:3000';
    assert.equal(getSecureOption(), true);

    delete process.env.COOKIE_SECURE;
    process.env.WEB_ORIGIN = 'https://crm.example.test';
    assert.equal(getSecureOption(), true);

    process.env.WEB_ORIGIN = 'http://192.168.103.8:3000';
    assert.equal(getSecureOption(), false);
  } finally {
    if (originalCookieSecure === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = originalCookieSecure;

    if (originalWebOrigin === undefined) delete process.env.WEB_ORIGIN;
    else process.env.WEB_ORIGIN = originalWebOrigin;
  }
});
