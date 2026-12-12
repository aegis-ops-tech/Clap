import { execFileSync } from 'node:child_process';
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
/**
 * Files that belong to the repository: tracked or addable (not ignored).
 * Build outputs and nested repositories (seen by git as one "dir/" entry)
 * are left out. Without git, the whole tree is walked.
 */
function repositoryFiles(): string[] {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return [...new Set(out.split('\0').filter((f) => f !== '' && !f.endsWith('/') && existsSync(f)))];
  } catch {
    return walk('.');
  }
}

const files = repositoryFiles();
const bad = findForbiddenMedia(files, allowlist);
if (bad.length > 0) {
  console.error(`Media check failed: ${bad.length} media file(s) in the repository:`);
  for (const f of bad) console.error(`  - ${f}`);
  console.error('Every image, sound and 3D model must be computed by our code.');
  process.exit(1);
}
console.log(`Media check passed: ${files.length} files scanned, no image (other than our own test screenshots), sound, video, 3D model or font file.`);
