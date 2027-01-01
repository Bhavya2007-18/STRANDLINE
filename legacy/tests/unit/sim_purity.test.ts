import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PURE_ROOTS = [
  path.resolve(process.cwd(), 'src/game/core'),
  path.resolve(process.cwd(), 'src/game/sim'),
];

const FORBIDDEN_IMPORT_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'Three.js import', regex: /\bfrom\s+['"]three(?:\/[^'"]*)?['"]/ },
  { label: 'React import', regex: /\bfrom\s+['"]react(?:-dom)?(?:\/[^'"]*)?['"]/ },
  {
    label: 'Presentation/Platform/UI/Audio import',
    regex:
      /\bfrom\s+['"][^'"]*(?:\/presentation\/|\/platform\/|\/components\/|\/audio(?:\.ts)?$|\/engine(?:\.ts)?$|\/worldBuilder(?:\.ts)?$|\/entityBuilder(?:\.ts)?$|\/textures(?:\.ts)?$|\/shaders(?:\.ts)?$|\/vfxSystem(?:\.ts)?$|\/input(?:\.ts)?$|\/storage(?:\.ts)?$)['"]/,
  },
];

const FORBIDDEN_GLOBAL_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'Math.random()', regex: /\bMath\s*\.\s*random\s*\(/ },
  { label: 'Date API', regex: /\bDate\b/ },
  { label: 'performance.now()', regex: /\bperformance\s*\.\s*now\s*\(/ },
  { label: 'DOM window', regex: /\bwindow\b/ },
  { label: 'DOM document', regex: /\bdocument\b/ },
  { label: 'Web Audio AudioContext', regex: /\b(?:webkit)?AudioContext\b/ },
];

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

/** Strips single-line and block comments while preserving string literals cleanly. */
function stripComments(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = source[i];
        out += c;
        if (c === '\\') {
          i++;
          if (i < n) out += source[i];
        } else if (c === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

test('Simulation and Core layers remain 100% pure (zero Three.js, DOM, React, Web Audio, Math.random, Date, or performance.now)', () => {
  const files = PURE_ROOTS.flatMap(collectTsFiles);
  assert.ok(files.length >= 15, `Expected core + sim source files, found ${files.length}`);

  const violations: string[] = [];

  for (const file of files) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    const stripped = stripComments(fs.readFileSync(file, 'utf8'));

    for (const rule of FORBIDDEN_IMPORT_PATTERNS) {
      if (rule.regex.test(stripped)) {
        violations.push(`${rel}: forbidden ${rule.label}`);
      }
    }
    for (const rule of FORBIDDEN_GLOBAL_PATTERNS) {
      if (rule.regex.test(stripped)) {
        violations.push(`${rel}: forbidden ${rule.label}`);
      }
    }
  }

  assert.deepEqual(violations, [], `Purity violations in core/sim:\n${violations.join('\n')}`);
});
