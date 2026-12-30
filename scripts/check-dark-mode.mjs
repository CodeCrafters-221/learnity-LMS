#!/usr/bin/env node
/**
 * Detects common Tailwind dark-mode regressions (hardcoded light gradients,
 * unadapted pastel status backgrounds, hardcoded disabled light pills).
 *
 * Usage:
 *   node scripts/check-dark-mode.mjs [paths...]
 * Defaults to scanning `app/admin` and `components/admin`.
 */

import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_TARGETS = ['app/admin', 'components/admin'];
const EXTENSIONS = new Set(['.tsx', '.ts', '.jsx', '.js']);

function isLightHex(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.72;
}

const RULES = [
  {
    id: 'light-gradient-without-dark',
    description:
      'Dégradé clair codé en dur sans variante `dark:` (reste blanc/pastel en mode sombre)',
    test: (line) => {
      if (/\bdark:(?:from-|to-|bg-)/.test(line)) return false;
      if (/\b(?:to-white|from-white)\b/.test(line)) return true;
      const matches = line.matchAll(/\b(?:from|to|via)-\[#([0-9A-Fa-f]{6})\]/g);
      for (const m of matches) {
        if (isLightHex(m[1])) return true;
      }
      return false;
    },
  },
  {
    id: 'pastel-bg-without-dark',
    description:
      'Fond pastel Tailwind (`bg-*-50` / `bg-*-100`) sans variante `dark:` (préférer `bg-success-subtle`, `bg-warning-subtle`, `bg-danger-subtle`, `bg-info-subtle`)',
    test: (line) => {
      if (/\bdark:bg-/.test(line)) return false;
      return /(?<!hover:|dark:|focus:)\bbg-(?:rose|red|emerald|green|amber|yellow|blue|indigo|purple|orange|slate|gray|zinc|stone)-(?:50|100)\b/.test(
        line
      );
    },
  },
  {
    id: 'disabled-light-hex',
    description:
      'État désactivé codé en dur en hexadécimal clair (préférer `disabled:bg-muted disabled:text-muted-foreground`)',
    test: (line) => {
      if (/\bdark:disabled:bg-/.test(line)) return false;
      return /\bdisabled:bg-\[#[A-Fa-f0-9]{6}\]/.test(line);
    },
  },
];

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  const stat = fs.statSync(dir);
  if (stat.isFile()) {
    if (EXTENSIONS.has(path.extname(dir))) files.push(dir);
    return files;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (EXTENSIONS.has(path.extname(entry.name))) files.push(full);
  }
  return files;
}

const targets = process.argv.slice(2);
const scanRoots = targets.length > 0 ? targets : DEFAULT_TARGETS;
const files = scanRoots.flatMap((root) => walk(path.resolve(root)));

const findings = [];
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (!rule.test(line)) continue;
      findings.push({
        file: path.relative(process.cwd(), file),
        line: index + 1,
        rule: rule.id,
        description: rule.description,
        snippet: line.trim().slice(0, 120),
      });
    }
  });
}

if (findings.length === 0) {
  console.log(
    `[check-dark-mode] OK: aucune régression dark-mode détectée sur ${files.length} fichier(s) (${scanRoots.join(', ')}).`
  );
  process.exit(0);
}

console.error(
  `[check-dark-mode] ${findings.length} problème(s) potentiel(s) détecté(s) :`
);
for (const f of findings) {
  console.error(`  - ${f.file}:${f.line} [${f.rule}] ${f.description}`);
  console.error(`    ${f.snippet}`);
}
process.exit(1);
