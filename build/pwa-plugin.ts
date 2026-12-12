import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { HtmlTagDescriptor, Plugin, ResolvedConfig } from 'vite';
import { cspString } from './csp.ts';
import { renderIcon } from './icon.ts';
import { ICONS, THEME_COLOR, webManifest } from './manifest.ts';
import { encodePng } from './png.ts';
import { buildServiceWorker, cacheVersion } from './sw.ts';

/** Every generated file the app needs to be installable: icons and manifest. */
export function generatedAssets(): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  for (const icon of ICONS) {
    files.set(icon.file, encodePng(icon.size, icon.size, renderIcon(icon.size, { maskable: icon.maskable })));
  }
  files.set('manifest.webmanifest', new TextEncoder().encode(JSON.stringify(webManifest(), null, 2)));
  return files;
}

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  webmanifest: 'application/manifest+json',
};

function headTags(): HtmlTagDescriptor[] {
  return [
    { tag: 'meta', attrs: { name: 'theme-color', content: THEME_COLOR }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'icon', type: 'image/png', sizes: '32x32', href: './icons/favicon-32.png' }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './icons/apple-touch-icon.png' }, injectTo: 'head' },
  ];
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

const CHARSET = /<meta charset="UTF-8"\s*\/?>/i;

export function insertCsp(html: string): string {
  if (!CHARSET.test(html)) throw new Error('clap:pwa-build: index.html must contain <meta charset="UTF-8">');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${cspString()}" />`;
  return html.replace(CHARSET, (m) => `${m}\n    ${meta}`);
}

export function clapPwa(): Plugin[] {
  let assets: Map<string, Uint8Array> | undefined;
  const getAssets = (): Map<string, Uint8Array> => (assets ??= generatedAssets());
  let config: ResolvedConfig | undefined;

  return [
    {
      name: 'clap:pwa-assets',
      transformIndexHtml: () => headTags(),
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? '').split('?')[0]?.replace(/^\//, '') ?? '';
          const file = getAssets().get(path);
          if (!file) return next();
          res.setHeader('Content-Type', CONTENT_TYPES[path.split('.').pop() ?? ''] ?? 'application/octet-stream');
          res.end(file);
        });
      },
      generateBundle() {
        for (const [fileName, source] of getAssets()) this.emitFile({ type: 'asset', fileName, source });
      },
    },
    {
      name: 'clap:pwa-build',
      apply: 'build',
      configResolved(resolved) {
        config = resolved;
      },
      // The CSP goes right after <meta charset>, before any script or style.
      transformIndexHtml: (html) => insertCsp(html),
      writeBundle: {
        order: 'post',
        handler() {
          if (!config) throw new Error('clap:pwa-build: config not resolved');
          const outDir = resolve(config.root, config.build.outDir);
          const files = listFiles(outDir)
            .map((full) => ({ path: relative(outDir, full).split(sep).join('/'), full }))
            .filter((f) => f.path !== 'sw.js')
            .map((f) => ({ path: f.path, bytes: new Uint8Array(readFileSync(f.full)) }));
          const version = cacheVersion(files);
          writeFileSync(join(outDir, 'sw.js'), buildServiceWorker(files.map((f) => f.path), version));
        },
      },
    },
  ];
}
