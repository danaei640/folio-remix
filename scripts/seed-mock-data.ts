#!/usr/bin/env tsx
import { spawnSync } from 'child_process';
import path from 'path';

const serverFile = path.resolve(process.cwd(), 'server.ts');
console.log('🌱 Seeding development test and mock data into ./data/folio.db...');
const result = spawnSync('npx', ['tsx', serverFile, '--mock', '--seed-only'], {
  stdio: 'inherit',
  env: { ...process.env, FOLIO_MOCK_DATA: 'true' },
});

if (result.status !== 0) {
  process.exit(result.status || 1);
}
