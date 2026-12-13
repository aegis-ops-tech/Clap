import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkCc0, findForbiddenMedia, isIgnoredDir, type Cc0Entry } from './media-policy.ts';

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

const cc0File = 'docs/media-cc0.json';
const cc0 = existsSync(cc0File) ? (JSON.parse(readFileSync(cc0File, 'utf8')) as { files: Cc0Entry[] }).files : [];
const cc0Problems = checkCc0(cc0, (path) => (existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null));
if (cc0Problems.length > 0) {
  console.error(`Media check failed: ${cc0Problems.length} problem(s) in ${cc0File}:`);
  for (const p of cc0Problems) console.error(`  - ${p}`);
  process.exit(1);
}

const files = repositoryFiles();
const bad = findForbiddenMedia(files, [...allowlist, ...cc0.map((e) => e.path)]);
if (bad.length > 0) {
  console.error(`Media check failed: ${bad.length} media file(s) in the repository:`);
  for (const f of bad) console.error(`  - ${f}`);
  console.error(`Every image, sound and 3D model must be computed by our code, or be CC0 and listed in ${cc0File}.`);
  process.exit(1);
}
console.log(`Media check passed: ${files.length} files scanned, no image (other than our own test screenshots), sound, video, 3D model or font file outside the lists (${cc0.length} CC0 file(s) listed).`);
