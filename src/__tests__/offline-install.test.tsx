// @vitest-environment jsdom
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TutorialOverlay } from '../components/TutorialOverlay';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const ROOT = path.resolve(__dirname, '../..');

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
});

describe('Local / Offline Installation Files, README & Interactive Tutorial Guide', () => {
  it('validates Dockerfile, .dockerignore, nginx.conf, and GitHub Actions workflow', () => {
    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('FROM node:20-alpine');
    expect(dockerfile).toContain('package.json');
    expect(dockerfile).toContain('package-lock.json');
    expect(dockerfile).toContain('npm ci');
    expect(dockerfile).toContain('npm run build');
    expect(dockerfile).toContain('FROM nginxinc/nginx-unprivileged:alpine');
    expect(dockerfile).toContain('USER 101');
    expect(dockerfile).toContain('EXPOSE 8080');
    expect(dockerfile).not.toContain('0.0.0.0');

    const dockerignore = fs.readFileSync(path.join(ROOT, '.dockerignore'), 'utf8');
    expect(dockerignore).toContain('node_modules');
    expect(dockerignore).toContain('dist');
    expect(dockerignore).toContain('.git');
    expect(dockerignore).toContain('.env*');
    expect(dockerignore).toContain('*.log');

    const nginxConf = fs.readFileSync(path.join(ROOT, 'nginx.conf'), 'utf8');
    expect(nginxConf).toContain('listen 8080;');
    expect(nginxConf).toContain('server_tokens off;');
    expect(nginxConf).toContain('root /usr/share/nginx/html;');
    expect(nginxConf).toContain('try_files $uri $uri/ /index.html;');
    expect(nginxConf).toContain("connect-src 'none'");
    expect(nginxConf).toContain('X-Content-Type-Options "nosniff"');
    expect(nginxConf).toContain('Referrer-Policy "no-referrer"');
    expect(nginxConf).toContain('X-Frame-Options "DENY"');
    expect(nginxConf).not.toContain('0.0.0.0');

    const workflow = fs.readFileSync(
      path.join(ROOT, '.github/workflows/pages-and-release.yml'),
      'utf8'
    );
    expect(workflow).toContain('branches:');
    expect(workflow).toContain('- main');
    expect(workflow).toContain("'v*'");
    expect(workflow).toContain('npm ci');
    expect(workflow).toContain('npx tsc --noEmit');
    expect(workflow).toContain('npx vitest run');
    expect(workflow).toContain('npm run build');
    expect(workflow).toContain('actions/deploy-pages@v4');
    expect(workflow).toContain('genevenn2-dist.zip');
  });

  it('includes complete 3-method Local / Offline Installation Guide in README.md', () => {
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('Local / Offline Personal Installation Guide');
    expect(readme).toContain('Why not double-click `index.html`');
    expect(readme).toContain('python3 -m http.server 8000 --bind 127.0.0.1');
    expect(readme).toContain('py -3 -m http.server 8000 --bind 127.0.0.1');
    expect(readme).toContain('conda create -n genevenn -c conda-forge nodejs=20 git -y');
    expect(readme).toContain('npx vite preview --host 127.0.0.1 --port 4173');
    expect(readme).toContain('docker run --rm -p 127.0.0.1:8080:8080 genevenn2:local');
    expect(readme).toContain('podman run --rm -p 127.0.0.1:8080:8080 genevenn2:local');
    expect(readme).toContain('docker save -o genevenn2-local.tar genevenn2:local');
    expect(readme).not.toContain('0.0.0.0');
  });

  it('renders accessible Local / Offline Install section in TutorialOverlay with scrollable code blocks and Copy + aria-live feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);
    act(() => {
      mountedRoot!.render(<TutorialOverlay open={true} onClose={() => {}} />);
    });

    // TOC link and section exist
    expect(mountedContainer.querySelector('a[href="#guide-offline-install"]')).not.toBeNull();
    const section = mountedContainer.querySelector('#guide-offline-install');
    expect(section).not.toBeNull();
    expect(section?.textContent).toContain('Local / Offline Personal Installation');
    expect(section?.textContent).toContain('No Admin Rights');
    expect(section?.textContent).toContain('genevenn2-dist.zip');

    // Every <pre> block uses horizontal scroll for 200% zoom safety
    const preBlocks = Array.from(section!.querySelectorAll('pre'));
    expect(preBlocks.length).toBe(7);
    for (const pre of preBlocks) {
      expect(pre.className).toContain('overflow-x-auto');
    }

    // Every command block has a Copy button; clicking copies command and announces via aria-live="polite"
    const copyButtons = Array.from(
      section!.querySelectorAll<HTMLButtonElement>('button[aria-label^="Copy "]')
    );
    expect(copyButtons.length).toBe(7);

    await act(async () => {
      copyButtons[0].click();
    });

    expect(writeText).toHaveBeenCalledWith(
      'cd genevenn2-dist\npython3 -m http.server 8000 --bind 127.0.0.1'
    );
    const liveRegion = mountedContainer.querySelector('[aria-live="polite"]');
    expect(liveRegion).not.toBeNull();
    expect(liveRegion?.textContent).toContain('Copied command');
  });
});
