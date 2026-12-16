const fs = require('fs');
const path = require('path');

const dir = __dirname;

// Core files that MUST exist (original)
const coreFiles = ['config.json', 'dataLoader.js', 'predictionEngine.js', 'index.js', 'lord-shiva-v16.js', 'lord-shiva-v16.1.js'];

// My test/analysis files that are CONFUSING (safe to remove)
const myTestFiles = [
  'real-test.js', 'prompt-test.js', 'audit-and-fix.js',
  'test-all-rules.js', 'test-fast.js', 'test-42-rules.js',
  'cp-deep-test.js', 'cp-rule-finder.js',
  'fix.js', 'fix-typo.js', 'fix-leakage.js',
  'backtest-diagnostic.js', 'make-bundle.js',
  'apply-patch.js', 'apply-patch-v2.js', 'apply-patch-v3.js',
  'apply-simulation-patch.js', 'lord-shiva-bundle.js',
  'stat-test.js', 'check-output.js',
  'inspect-all.js', 'inspect-others.js', 'inspect-titles.js',
  'inspect-detailed.js', 'inspect-panels.js',
  'lord-shiva-v12.js', 'lord-shiva-v13.js', 'lord-shiva-v14.js',
  'step1-parse.js', 'lord-shiva-v14-final.js', 'context.md'
];

console.log('\n' + '='.repeat(70));
console.log('RESTORE — Verify core, remove my test chaos');
console.log('='.repeat(70));

// Step 1: Verify core files exist
console.log('\n[1/4] Core files check:');
let coreOk = true;
for (const f of coreFiles) {
  const p = path.join(dir, f);
  if (fs.existsSync(p)) {
    const size = fs.statSync(p).size;
    console.log(`  ✅ ${f.padEnd(25)} (${(size/1024).toFixed(1)} KB)`);
  } else {
    console.log(`  ❌ ${f.padEnd(25)} MISSING`);
    coreOk = false;
  }
}

if (!coreOk) {
  console.log('\n❌ Core files missing. Cannot restore. Please provide missing files.');
  process.exit(1);
}

// Step 2: Backup core files
console.log('\n[2/4] Backing up core files:');
const backupDir = path.join(dir, '_backup_' + Date.now());
fs.mkdirSync(backupDir);
for (const f of coreFiles) {
  fs.copyFileSync(path.join(dir, f), path.join(backupDir, f));
}
console.log(`  ✅ Backup: ${path.basename(backupDir)}`);

// Step 3: Remove my test files
console.log('\n[3/4] Removing my test/analysis files:');
let removed = 0;
for (const f of myTestFiles) {
  const p = path.join(dir, f);
  if (fs.existsSync(p)) {
    fs.unlinkSync(p);
    console.log(`  🗑️  Removed: ${f}`);
    removed++;
  }
}
console.log(`  Total removed: ${removed}`);

// Step 4: Show what remains
console.log('\n[4/4] Remaining .js and .json files:');
const remaining = fs.readdirSync(dir).filter(f => f.endsWith('.js') || f.endsWith('.json')).sort();
for (const f of remaining) {
  const size = fs.statSync(path.join(dir, f)).size;
  console.log(`  ${f.padEnd(30)} ${(size/1024).toFixed(1)} KB`);
}

console.log('\n' + '='.repeat(70));
console.log('✅ CLEAN STATE');
console.log('='.repeat(70));
console.log('\nCore files restored. My confusing test files removed.');
console.log('\nTo run original engine:');
console.log('  node lord-shiva-v16.js');
console.log('\nTo run with persistence:');
console.log('  node lord-shiva-v16.1.js');
console.log('\nBackup location: ' + backupDir);
console.log('='.repeat(70) + '\n');
