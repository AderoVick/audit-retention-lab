#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs, stripVTControlCharacters } from 'node:util';
import { solve } from '../docs/solver.mjs';

const usage = 'Usage  node bin/audit.mjs [path-to-case.json] [--json]';
const example = new URL('../docs/case.json', import.meta.url);

function summarize(data) {
  const result = solve(data);
  return {
    scenarioCount: data.scenarios.length,
    totalPlans: result.totalPlans,
    fixed: result.fixed,
    adaptive: result.adaptive,
    separate: result.separate,
    universal: result.universal,
    scopeConflicts: result.separate - result.adaptive,
    bestPlan: data.groups.map(({ id, choices }, g) => ({
      group: id, choice: choices[result.bestPlan[g]],
    })),
    scenarios: data.scenarios.map(({ id }, i) => ({
      id, passing: result.scenarios[i].passing,
    })),
  };
}

// Keep labels from local files on one line when printed in a terminal.
function label(text) {
  return stripVTControlCharacters(String(text)).replace(/[\p{Cc}\p{Cf}]/gu, ' ');
}

function report(s) {
  const count = n => `${n}/${s.scenarioCount}`;
  return [
    `Evaluated ${s.totalPlans} plans across ${s.scenarioCount} scenarios`,
    '',
    'Scenarios covered',
    `  Best fixed plan                ${count(s.fixed)}`,
    `  One plan per scenario          ${count(s.adaptive)}`,
    `  Separate plans per scope       ${count(s.separate)}`,
    `  Every plan passes              ${count(s.universal)}`,
    '',
    `Scenarios lost when scopes must share a plan  ${s.scopeConflicts}`,
    '',
    'Best fixed plan',
    ...s.bestPlan.map(p => `  ${label(p.group)} → ${label(p.choice)}`),
    '',
    'Passing plans by scenario',
    ...s.scenarios.map(row => `  ${label(row.id)}  ${row.passing}/${s.totalPlans}`),
  ].join('\n');
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) {
    console.log(usage);
    console.log('Read a local case file or run the bundled example if no file is given.');
    console.log('  --json      Print a machine-readable summary');
    console.log('  -h, --help  Show this help');
    return;
  }
  if (positionals.length > 1) throw new Error('Supply only one case file.');
  const text = await readFile(positionals[0] ?? example, 'utf8');
  const summary = summarize(JSON.parse(text.replace(/^\uFEFF/, '')));
  console.log(values.json ? JSON.stringify(summary, null, 2) : report(summary));
}

try {
  await main();
} catch (error) {
  console.error(`Audit failed. ${label(error.message)}\n${usage}`);
  process.exitCode = 1;
}
