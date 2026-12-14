#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rawVersion = (process.argv[2] || '').trim().replace(/^v/i, '');

if (!rawVersion || !/^\d+\.\d+(?:\.\d+)?$/.test(rawVersion)) {
  console.error('Usage: node scripts/set-version.mjs <version> (e.g. 5.0 or 5.0.0)');
  process.exit(1);
}

const semver = rawVersion.split('.').length === 2 ? `${rawVersion}.0` : rawVersion;

for (const rel of ['frontend/package.json', 'backend/package.json']) {
  const p = path.join(rootDir, rel);
  if (!fs.existsSync(p)) continue;
  const pkg = JSON.parse(fs.readFileSync(p, 'utf8'));
  pkg.version = semver;
  fs.writeFileSync(p, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log(`Updated ${rel} -> ${semver}`);
}

const appVerPath = path.join(rootDir, 'frontend/src/utils/appVersion.js');
fs.writeFileSync(appVerPath, `export const APP_VERSION = '${semver}';\n`, 'utf8');
console.log(`Updated frontend/src/utils/appVersion.js -> ${semver}`);
