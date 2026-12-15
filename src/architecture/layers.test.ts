import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function extractImportSpecifiers(content: string): string[] {
  const specs: string[] = [];
  const regex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    specs.push(match[1]);
  }
  return specs;
}

const SRC_ROOT = path.resolve(process.cwd(), 'src');

describe('Architecture / Logic / UI layer boundaries', () => {
  it('Layer 1 (src/architecture) has zero React, UI, or component imports', () => {
    const files = collectSourceFiles(path.join(SRC_ROOT, 'architecture'));
    expect(files.length).toBeGreaterThanOrEqual(4);

    for (const file of files) {
      expect(file.endsWith('.tsx')).toBe(false);
      const specs = extractImportSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import React`).not.toMatch(
          /^react($|\/)/
        );
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import UI layer`).not.toMatch(
          /(^|\/)(ui|components)(\/|$)/
        );
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import Logic layer`).not.toMatch(
          /(^|\/)logic(\/|$)/
        );
      }
    }
  });

  it('Layer 2 Domain (src/logic/domain) is pure TypeScript with zero React, UI, or concrete architecture adapters', () => {
    const files = collectSourceFiles(path.join(SRC_ROOT, 'logic/domain'));
    expect(files.length).toBeGreaterThanOrEqual(5);

    for (const file of files) {
      expect(file.endsWith('.tsx')).toBe(false);
      const specs = extractImportSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import React`).not.toMatch(
          /^react($|\/)/
        );
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import UI`).not.toMatch(
          /(^|\/)(ui|components)(\/|$)/
        );
        expect(
          spec,
          `${path.relative(SRC_ROOT, file)} must not import concrete architecture adapters`
        ).not.toMatch(/architecture\/(browserAdapter|httpClient|repositories)/);
      }
    }
  });

  it('Layer 2 Services (src/logic/services) depend only on architecture ports and domain logic (zero React, UI, or concrete adapters)', () => {
    const files = collectSourceFiles(path.join(SRC_ROOT, 'logic/services'));
    expect(files.length).toBeGreaterThanOrEqual(1);

    for (const file of files) {
      expect(file.endsWith('.tsx')).toBe(false);
      const specs = extractImportSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import React`).not.toMatch(
          /^react($|\/)/
        );
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import UI`).not.toMatch(
          /(^|\/)(ui|components)(\/|$)/
        );
        expect(
          spec,
          `${path.relative(SRC_ROOT, file)} must not import concrete architecture adapters`
        ).not.toMatch(/architecture\/(browserAdapter|httpClient|repositories)/);
      }
    }
  });

  it('Layer 2 Controllers (src/logic/controllers) are headless (.ts only) with zero UI or component imports', () => {
    const files = collectSourceFiles(path.join(SRC_ROOT, 'logic/controllers'));
    expect(files.length).toBeGreaterThanOrEqual(3);

    for (const file of files) {
      expect(file.endsWith('.tsx')).toBe(false);
      const specs = extractImportSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        expect(spec, `${path.relative(SRC_ROOT, file)} must not import UI or components`).not.toMatch(
          /(^|\/)(ui|components)(\/|$)/
        );
      }
    }
  });

  it('src/App.tsx is a thin composition root free of direct fetch, DOM, or storage calls', () => {
    const appSource = fs.readFileSync(path.join(SRC_ROOT, 'App.tsx'), 'utf8');
    expect(appSource).not.toContain('apiFetch');
    expect(appSource).not.toContain('localStorage');
    expect(appSource).not.toContain('window.history');
    expect(appSource).toContain('useWorkspaceController');
    expect(appSource).toContain('AppShell');
  });
});
