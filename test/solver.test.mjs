import test from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../docs/solver.mjs';

// Each row lists the evidence for two alternative exports from one station.
function twoExports(rows, scopes = [{ id: 'Flow', limitBps: 1000, minChecks: 1 }]) {
  return {
    groups: [{ id: 'Station', choices: ['x', 'y'] }],
    scopes,
    scenarios: rows.map((row, i) => ({ id: 'S' + i, counts: [row] })),
  };
}

function totals(result) {
  const { universal, fixed, adaptive, separate } = result;
  return { universal, fixed, adaptive, separate };
}

test('the limit is inclusive and a rounded percentage cannot turn a miss into a pass', () => {
  const result = solve(twoExports([[[[1, 10]], [[101, 1009]]]]));
  assert.equal(result.scenarios[0].passing, 1);
  assert.deepEqual(result.bestPlan, [0]);
  assert.equal(result.universal, 0);
});

test('pool the counts before testing rates and minimum coverage', () => {
  const result = solve({
    groups: [
      { id: 'East', choices: ['short', 'empty'] },
      { id: 'West', choices: ['clean', 'noisy'] },
    ],
    scopes: [{ id: 'Flow', limitBps: 1000, minChecks: 10 }],
    scenarios: [{ id: 'S', counts: [
      [[[1, 1]], [[0, 0]]],
      [[[0, 9]], [[1, 9]]],
    ] }],
  });
  // East's short export alone misses 100%. The pooled rate is exactly 10%.
  // Dropping that check would give 0/9, below the required ten checks.
  assert.equal(result.scenarios[0].passing, 1);
  assert.deepEqual(result.bestPlan, [0, 0]);
});

test('no evidence fails even with a 100% miss allowance', () => {
  const result = solve(twoExports([[[[0, 0]], [[1, 1]]]], [
    { id: 'Flow', limitBps: 10000, minChecks: 1 },
  ]));
  assert.equal(result.scenarios[0].passing, 1);
  assert.deepEqual(result.bestPlan, [1]);
});

test('using one plan across scenarios differs from choosing after resolution or by scope', () => {
  const pass = [0, 1], fail = [1, 1];
  const result = solve(twoExports([
    [[pass, pass], [pass, pass]], // both exports work
    [[pass, pass], [fail, pass]], // only x
    [[pass, fail], [pass, pass]], // only y
    [[pass, fail], [fail, pass]], // incompatible across scopes
    [[fail, pass], [fail, pass]], // Flow is impossible
  ], ['Flow', 'Pressure'].map(id => ({ id, limitBps: 0, minChecks: 1 }))));
  assert.deepEqual(totals(result), { universal: 1, fixed: 2, adaptive: 3, separate: 4 });
  assert.deepEqual(result.scenarios.map(s => s.passing), [2, 1, 1, 0, 0]);
  assert.deepEqual(result.bestPlan, [0], 'ties use the earliest input choice');
});

test('every pair of scopes can pass even when the three together cannot', () => {
  const pass = [0, 1], fail = [1, 1];
  const input = {
    groups: [{ id: 'East', choices: ['a', 'b', 'c'] }],
    scopes: ['Flow', 'Pressure', 'Heat'].map(id => ({ id, limitBps: 0, minChecks: 1 })),
    scenarios: [{ id: 'S', counts: [[
      [fail, pass, pass], [pass, fail, pass], [pass, pass, fail],
    ]] }],
  };
  const result = solve(input);
  assert.deepEqual(totals(result), { universal: 0, fixed: 0, adaptive: 0, separate: 1 });
  assert.deepEqual(result.bestPlan, [0]);
  for (let i = 0; i < 3; i++) {
    const pair = structuredClone(input);
    pair.scopes.splice(i, 1);
    for (const exportCounts of pair.scenarios[0].counts[0]) exportCounts.splice(i, 1);
    assert.equal(solve(pair).adaptive, 1);
  }
});

test('reject invalid policies, identifiers, axes and count pairs', () => {
  const base = twoExports([[[[0, 1]], [[1, 2]]]]);
  const rejects = (label, change) => {
    const input = structuredClone(base);
    change(input);
    assert.throws(() => solve(input), label);
  };
  for (const key of ['groups', 'scopes', 'scenarios']) {
    rejects('empty ' + key, data => { data[key] = []; });
    rejects('duplicate ' + key, data => {
      data[key].push(structuredClone(data[key][0]));
      if (key === 'groups') data.scenarios[0].counts.push(structuredClone(data.scenarios[0].counts[0]));
      if (key === 'scopes') {
        for (const counts of data.scenarios[0].counts[0]) counts.push([0, 1]);
      }
    });
  }
  rejects('empty choices', data => { data.groups[0].choices = []; });
  rejects('invalid limit', data => { data.scopes[0].limitBps = 10001; });
  rejects('fractional limit', data => { data.scopes[0].limitBps = 1.5; });
  rejects('zero minimum', data => { data.scopes[0].minChecks = 0; });
  rejects('missing group', data => { data.scenarios[0].counts.pop(); });
  rejects('missing choice', data => { data.scenarios[0].counts[0].pop(); });
  rejects('missing scope', data => { data.scenarios[0].counts[0][0].pop(); });
  for (const pair of [[0], [0, 1, 2], [-1, 3], [3, 2], [0.5, 3], [0, 2 ** 53]]) {
    rejects('bad count pair ' + pair, data => { data.scenarios[0].counts[0][0][0] = pair; });
  }
});

// Independent reference. Build the full Boolean table, then apply the
// quantifiers directly. BigInt cross-products avoid percentage rounding.
function reference({ groups, scopes, scenarios }) {
  const choices = groups.reduce((prefixes, group) =>
    prefixes.flatMap(prefix => group.choices.map((_, c) => [...prefix, c])), [[]]);
  const table = scenarios.map(scenario => choices.map(choice =>
    scopes.map(({ minChecks, limitBps }, s) => {
      const pairs = choice.map((c, g) => scenario.counts[g][c][s]);
      const sum = index => pairs.reduce((total, pair) => total + BigInt(pair[index]), 0n);
      return sum(1) >= BigInt(minChecks) && sum(0) * 10000n <= sum(1) * BigInt(limitBps);
    })));
  const allPass = flags => flags.every(Boolean);
  const coverage = choices.map((_, p) => table.filter(row => allPass(row[p])).length);
  const fixed = Math.max(...coverage);
  return {
    choices, coverage,
    bestPlan: choices[coverage.indexOf(fixed)],
    passing: table.map(row => row.filter(allPass).length),
    totals: {
      fixed,
      adaptive: table.filter(row => row.some(allPass)).length,
      separate: table.filter(row => scopes.every((_, s) => row.some(flags => flags[s]))).length,
      universal: table.filter(row => row.every(allPass)).length,
    },
  };
}

test('match independent exhaustive enumeration on 64 deterministic small audits', () => {
  let seed = 731;
  const draw = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed * n / 2 ** 32);
  };
  const make = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  for (let trial = 0; trial < 64; trial++) {
    const groups = make(1 + draw(4), g => ({
      id: 'G' + g, choices: make(2 + draw(2), c => 'C' + c),
    }));
    const scopes = make(1 + draw(4), s => ({
      id: 'K' + s, limitBps: draw(11) * 1000, minChecks: 1 + draw(10),
    }));
    const scenarios = make(1 + draw(6), i => ({
      id: 'S' + i,
      counts: groups.map(g => g.choices.map(() => scopes.map(() => {
        const checks = draw(11);
        return [draw(checks + 1), checks];
      }))),
    }));
    const input = { groups, scopes, scenarios };
    const expected = reference(input);
    const actual = solve(input);
    const label = 'trial ' + trial;
    assert.deepEqual(totals(actual), expected.totals, label);
    assert.deepEqual(actual.bestPlan, expected.bestPlan, label);
    assert.deepEqual(actual.scenarios.map(s => s.passing), expected.passing, label);
    assert.equal(actual.totalPlans, expected.choices.length, label);
    assert.equal(actual.plans.length, actual.totalPlans, label);
    const byChoice = new Map(actual.plans.map(p => [p.choice.join(','), p.covered]));
    assert.deepEqual(expected.choices.map(c => byChoice.get(c.join(','))), expected.coverage, label);
  }
});
