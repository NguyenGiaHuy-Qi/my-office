import fs from 'node:fs';

const files = [
  'server/index.mjs',
  'server/autonomous/autonomous-api.mjs',
  'server/control/control-api.mjs',
  'server/orchestration/orchestration-api.mjs',
  'server/reliability/reliability-api.mjs',
  'server/trial-monitor/trial-monitor-api.mjs',
  'server/tools/tools-api.mjs'
];

for (const file of files) {
  if (!fs.existsSync(file)) continue;
  const content = fs.readFileSync(file, 'utf8');
  const matches = [...content.matchAll(/pathname\s*(?:===|startsWith\(|==)\s*['"]([^'"]+)['"]/g)].map(m => m[1]);
  console.log(`\n=== ${file} (${matches.length} matches) ===`);
  console.log([...new Set(matches)].sort());
}

