import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testDir = path.join(serverDir, 'dist', '__tests__');

// Unit tests run without a .env file in CI; supply throwaway test defaults so
// modules that import config/env.js can load safely.
process.env.NODE_ENV ??= 'test';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/care_crm_unit_test';
process.env.JWT_ALGORITHM ??= 'RS256';
process.env.JWT_SECRET ??= 'unit-test-only-jwt-secret-0123456789abcdef';
process.env.WEBHOOK_SECRET ??= 'unit-test-only-webhook-secret-012345';
process.env.REQUIRE_MFA ??= 'true';

const testFiles = readdirSync(testDir)
  .filter((name) => name.endsWith('.test.js'))
  .sort()
  .map((name) => path.join(testDir, name));

if (testFiles.length === 0) {
  console.error(`No compiled test files found in ${testDir}`);
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...testFiles], {
  cwd: serverDir,
  env: process.env,
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
