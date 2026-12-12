import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findForbiddenMedia, isIgnoredDir } from './media-policy.ts';

function walk(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (isIgnoredDir(entry.name, prefix === '')) continue;
      out.push(...walk(join(dir, entry.name), `${prefix}${entry.name}/`));
    } else {
      out.push(`${prefix}${entry.name}`);
    }
  }
  return out;
}

const allowFile = 'docs/media-allowlist.json';
const allowlist = existsSync(allowFile) ? (JSON.parse(readFileSync(allowFile, 'utf8')) as { files: string[] }).files : [];
const files = walk('.');
const bad = findForbiddenMedia(files, allowlist);
if (bad.length > 0) {
  console.error(`Media check failed: ${bad.length} media file(s) in the repository:`);
  for (const f of bad) console.error(`  - ${f}`);
  console.error('Every image, sound and 3D model must be computed by our code.');
  process.exit(1);
}
console.log(`Media check passed: ${files.length} files scanned, no image, sound, video, 3D model or font file.`);
