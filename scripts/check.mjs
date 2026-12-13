import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const scriptsDir = join(root, 'scripts');

let failures = 0;

console.log("=== Syntax Validation ===");
for (const file of readdirSync(scriptsDir)) {
  const path = join(scriptsDir, file);
  if (file.endsWith('.mjs') || file.endsWith('.cjs')) {
    try {
      execFileSync(process.execPath, ['--check', path], { stdio: 'inherit' });
      console.log(`OK  node --check ${file}`);
    } catch {
      failures++;
    }
  }
  if (file.endsWith('.sh')) {
    const bash = spawnSync('bash', ['-n', path], { stdio: 'pipe' });
    if (bash.status === null) {
      console.log(`SKIP  ${file} (bash not available)`);
    } else if (bash.status === 0) {
      console.log(`OK  bash -n ${file}`);
    } else {
      console.error(`FAIL  bash -n ${file}`);
      process.stdout.write(bash.stderr);
      failures++;
    }
  }
}

if (failures > 0) {
  console.error(`Syntax check failed with ${failures} error(s)`);
  process.exit(1);
}

console.log("\n=== Semantic, Schema & Contract Validation ===");
try {
  execFileSync(process.execPath, [join(scriptsDir, 'validate-deep.mjs')], { stdio: 'inherit' });
} catch {
  failures++;
}

process.exit(failures ? 1 : 0);
