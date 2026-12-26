import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/audit.mjs', import.meta.url));
const pass = [1, 10], fail = [2, 10];
const fixture = {
  groups: [{ id: 'East', choices: ['Early', 'Late'] }],
  scopes: ['Flow', 'Pressure'].map(id => ({ id, limitBps: 1000, minChecks: 1 })),
  scenarios: [
    { id: 'A', counts: [[[pass, pass], [fail, pass]]] },
    { id: 'B', counts: [[[pass, pass], [pass, fail]]] },
    { id: 'C', counts: [[[fail, pass], [pass, pass]]] },
    { id: 'Conflict', counts: [[[pass, fail], [fail, pass]]] },
    { id: 'Both', counts: [[[pass, pass], [pass, pass]]] },
  ],
};

function makeRunner(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'audit-case-'));
  const filename = 'small case.json';
  const path = join(cwd, filename);
  writeFileSync(path, '\uFEFF' + JSON.stringify(fixture));
  t.after(() => {
    unlinkSync(path);
    rmdirSync(cwd);
  });
  return {
    filename, path,
    run(...args) {
      const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
      if (result.error) throw result.error;
      return result;
    },
  };
}

test('JSON output counts the shared-plan conflict and resolves choice labels', t => {
  const { run, filename } = makeRunner(t);
  const { status, stdout, stderr } = run(filename, '--json');
  assert.equal(status, 0, stderr);
  assert.equal(stderr, '');
  assert.deepEqual(JSON.parse(stdout), {
    scenarioCount: 5, totalPlans: 2,
    fixed: 3, adaptive: 4, separate: 5, universal: 1, scopeConflicts: 1,
    bestPlan: [{ group: 'East', choice: 'Early' }],
    scenarios: [
      { id: 'A', passing: 1 }, { id: 'B', passing: 1 }, { id: 'C', passing: 1 },
      { id: 'Conflict', passing: 0 }, { id: 'Both', passing: 2 },
    ],
  });
});

test('plain text distinguishes scenarios from plans', t => {
  const { run, filename } = makeRunner(t);
  const { stdout, stderr, status } = run(filename);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Best fixed plan\s+3\/5/);
  assert.match(stdout, /East → Early/);
  assert.match(stdout, /Conflict\s+0\/2/);
});

test('help works from another directory and errors leave stdout empty', t => {
  const { run, filename, path } = makeRunner(t);
  const help = run('--help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--json/);
  writeFileSync(path, '{broken');
  for (const args of [[filename, '--json'], ['missing.json'], ['a', 'b'], ['--bogus']]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Audit failed\..+\nUsage/);
  }
});
