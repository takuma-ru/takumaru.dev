import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const testsDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rootDir = resolve(testsDir, '..');
const migrationsDir = resolve(rootDir, 'migrations');
const fixtureSql = readFileSync(resolve(testsDir, 'fixtures/content.sql'), 'utf8');

export const migrationFiles = readdirSync(migrationsDir)
  .filter((file) => file.endsWith('.sql'))
  .sort();

export function applyMigrations(db, { through } = {}) {
  for (const file of migrationFiles) {
    if (through && file > through) break;
    db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }
}

export function seedSyntheticContent(db) {
  db.exec(fixtureSql);
}

export function createFixtureDatabase(DatabaseSync) {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  seedSyntheticContent(db);
  return db;
}
