import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  PALETTES,
  compositeColorsOverBackground,
  getAccessibleInkColor,
  getContrastRatio,
} from '../utils/palettes';

const ROOT = path.resolve(__dirname, '../..');

function readAllSourceFiles(dir: string): Array<{ file: string; content: string }> {
  const results: Array<{ file: string; content: string }> = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.git', '__tests__'].includes(entry.name)) continue;
      results.push(...readAllSourceFiles(full));
    } else if (/\.(ts|tsx|html|css)$/.test(entry.name)) {
      results.push({ file: path.relative(ROOT, full), content: fs.readFileSync(full, 'utf8') });
    }
  }
  return results;
}

describe('Privacy, Zero-Network, Branding, Repo Metadata & WCAG 2.1 AA Audit', () => {
  const sourceFiles = [
    ...readAllSourceFiles(path.join(ROOT, 'src')),
    { file: 'index.html', content: fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8') },
  ];

  it('contains zero network APIs, cookies, analytics, external font CDNs, or dangerouslySetInnerHTML', () => {
    const bannedPatterns: Array<{ name: string; regex: RegExp }> = [
      { name: 'fetch(', regex: /\bfetch\s*\(/ },
      { name: 'XMLHttpRequest', regex: /\bXMLHttpRequest\b/ },
      { name: 'WebSocket', regex: /\bWebSocket\b/ },
      { name: 'sendBeacon', regex: /\bsendBeacon\b/ },
      { name: 'document.cookie', regex: /\bdocument\.cookie\b/ },
      { name: 'Google Fonts CDN', regex: /fonts\.googleapis\.com|fonts\.gstatic\.com/i },
      { name: 'Google Analytics', regex: /google-analytics\.com|googletagmanager\.com|\bgtag\(/i },
      { name: 'dangerouslySetInnerHTML', regex: /\bdangerouslySetInnerHTML\b/ },
    ];

    for (const { file, content } of sourceFiles) {
      for (const bp of bannedPatterns) {
        expect(bp.regex.test(content), `Found banned "${bp.name}" in ${file}`).toBe(false);
      }
    }
  });

  it('contains zero NIH/NEI logos or .gov branding in UI/assets', () => {
    for (const { file, content } of sourceFiles) {
      // Passive outbound NCBI links go to ncbi.nlm.nih.gov strictly inside src/utils/links.ts
      if (file === 'src/utils/links.ts') continue;
      expect(/\.gov\b/i.test(content), `Unexpected .gov reference in ${file}`).toBe(false);
      expect(/\bNIH\b|\bNEI\b|\bHHS\b/.test(content), `Unexpected agency branding in ${file}`).toBe(false);
    }
  });

  it('enforces strict CSP in index.html, base: "./" in vite.config.ts, and valid LICENSE/CITATION.cff/README.md', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(indexHtml).toContain("Content-Security-Policy");
    expect(indexHtml).toContain("connect-src 'none'");
    expect(indexHtml).toContain("default-src 'self'");

    const viteConfig = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteConfig).toMatch(/base:\s*['"]\.\/['"]/);

    const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
    expect(license).toContain('17 U.S.C.');
    expect(license).toContain('GNU GPL');

    const citation = fs.readFileSync(path.join(ROOT, 'CITATION.cff'), 'utf8');
    expect(citation).toContain('cff-version: 1.2.0');
    expect(citation).toContain('10.6026/97320630001420');

    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('genevenn.github.io');
    expect(readme).toContain("base: './'");
  });

  it('meets WCAG 2.1 AA contrast ratios (>= 4.5:1 text, >= 3:1 UI) for Okabe-Ito labels, light mode, and dark slide preview', () => {
    const okabe = PALETTES['okabe-ito'].colors;

    // Light & dark slide mode label ink contrast over every single & pairwise Okabe-Ito region
    for (const bg of ['white', 'dark'] as const) {
      for (let i = 0; i < 6; i++) {
        const singleBg = compositeColorsOverBackground([okabe[i]], 0.32, bg);
        const { contrast } = getAccessibleInkColor(singleBg);
        expect(contrast, `Low contrast on ${bg} single region ${i}`).toBeGreaterThanOrEqual(4.5);

        const pairBg = compositeColorsOverBackground([okabe[i], okabe[(i + 1) % 6]], 0.32, bg);
        const pairRes = getAccessibleInkColor(pairBg);
        expect(pairRes.contrast, `Low contrast on ${bg} pair region ${i}`).toBeGreaterThanOrEqual(4.5);
      }
    }

    // Primary UI button (#1D4ED8 blue-700 with white text #FFFFFF)
    expect(getContrastRatio('#1D4ED8', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    // Primary body text (#0F172A slate-900 on #FFFFFF and #F8FAFC)
    expect(getContrastRatio('#0F172A', '#FFFFFF')).toBeGreaterThanOrEqual(15);
    expect(getContrastRatio('#334155', '#F8FAFC')).toBeGreaterThanOrEqual(7);
  });

  it('verifies Section 508 landmarks, skip link, aria-live, table semantics, SVG accessibility, and Escape modal handling', () => {
    const allSrc = sourceFiles.map((s) => s.content).join('\n');
    expect(allSrc).toContain('Skip to Main Content');
    expect(allSrc).toContain('<header');
    expect(allSrc).toContain('<nav');
    expect(allSrc).toContain('<aside');
    expect(allSrc).toContain('<main');
    expect(allSrc).toContain('<footer');
    expect(allSrc).toContain('aria-live="polite"');
    expect(allSrc).toContain('htmlFor=');
    expect(allSrc).toContain('role="img"');
    expect(allSrc).toContain('<title>');
    expect(allSrc).toContain('<desc>');
    expect(allSrc).toContain('<caption');
    expect(allSrc).toContain('scope="col"');
    expect(allSrc).toContain('scope="row"');
    expect(allSrc).toContain('prefers-reduced-motion');
    expect(allSrc).toContain("e.key === 'Escape'");
    expect(allSrc).toContain('rel="noopener noreferrer"');
  });
});
