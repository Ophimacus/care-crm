import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertBaaSigned, isBaaSigned } from '../lib/baa.js';
import { signPayload, verifySignature } from '../lib/hmac.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { currentTotp, verifyTotp, verifyTotpStep } from '../lib/totp.js';
import { computeAuditHash } from '../services/auditService.js';

describe('Security & compliance helpers', () => {
  it('hashes and verifies passwords with scrypt', async () => {
    const hash = await hashPassword('Care#Demo2026!');
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(await verifyPassword('Care#Demo2026!', hash), true);
    assert.equal(await verifyPassword('WrongPassword1!', hash), false);
  });

  it('verifies webhook HMAC-SHA256 signatures in constant time', () => {
    const raw = Buffer.from('{"ok":true}', 'utf8');
    const sig = signPayload('secret-1234567890', raw);
    assert.equal(verifySignature('secret-1234567890', raw, sig), true);
    assert.equal(verifySignature('secret-1234567890', raw, '0'.repeat(64)), false);
  });

  it('generates and verifies RFC 6238 TOTP codes with step tracking', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const code = currentTotp(secret);
    assert.match(code, /^\d{6}$/);
    assert.equal(verifyTotp(secret, code), true);
    assert.equal(typeof verifyTotpStep(secret, code), 'number');
    assert.equal(verifyTotp(secret, '000000'), false);
    assert.equal(verifyTotpStep(secret, '000000'), null);
  });

  it('enforces Business Associate Agreement signing', () => {
    assert.equal(isBaaSigned({ baaSignedAt: new Date(Date.now() - 1000) }), true);
    assert.equal(isBaaSigned({ baaSignedAt: null }), false);
    assert.throws(
      () => assertBaaSigned({ baaSignedAt: undefined }),
      /Business Associate Agreement/,
    );
  });

  it('produces deterministic audit chain hashes', () => {
    const base = {
      prevHash: 'GENESIS',
      tenantId: '650000000000000000000001',
      actorId: '650000000000000000000002',
      actorRoles: ['org_admin'],
      action: 'create',
      resourceType: 'patient',
      resourceId: '650000000000000000000003',
      changedFields: ['mrn', 'firstName'],
      outcome: 'success',
    };
    const h1 = computeAuditHash(base);
    const h2 = computeAuditHash({ ...base, changedFields: ['firstName', 'mrn'] });
    assert.equal(h1, h2);
  });
});
