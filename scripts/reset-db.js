#!/usr/bin/env node
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
const filesToRemove = ['folio.db', 'folio.db-wal', 'folio.db-shm'];

let removed = 0;
for (const file of filesToRemove) {
  const filePath = path.join(dataDir, file);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
      console.log(`✓ Removed data/${file}`);
      removed++;
    } catch (err) {
      console.warn(`! Could not remove ${file}: ${err.message}`);
    }
  }
}

if (removed > 0) {
  console.log('✨ Local SQLite database reset successfully to fresh state.');
} else {
  console.log('ℹ️  No database files found in ./data to remove (already fresh).');
}
console.log("👉 Run 'pnpm dev' for a fresh start (0 posts, 0 tags, clean empty states).");
console.log("👉 Or run 'pnpm dev:mock' to load development test/mock data.");
