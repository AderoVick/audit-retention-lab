// Run with node study/sensitivity.mjs. Each seed is one case, not eight
// independent samples. Only the common miss-rate ceiling changes within it.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { makeCase } from './generate.mjs'
import { solve } from '../docs/solver.mjs'

const coverage = ['fixed', 'adaptive', 'separate', 'universal']
const metrics = [...coverage, 'adaptive_minus_fixed', 'separate_minus_adaptive']
const ceilings = Array.from({ length: 8 }, (_, i) => 5 + i)
const replicates = []

// Spread out the starting states. Consecutive small seeds give an identical
// first reading count. Keep the interactive example outside this series.
for (let i = 1; i <= 100; i++) {
  const seed = 104729 * i
  const data = makeCase(seed)
  assert.equal(data.scopes.length, 3)
  let previous
  for (const ceiling_pct of ceilings) {
    const scopes = data.scopes.map(scope => ({ ...scope, limitBps: ceiling_pct * 100 }))
    const result = solve({ ...data, scopes })
    const { fixed, adaptive, separate, universal, plans, scenarios } = result
    const context = 'seed ' + seed + ', ceiling ' + ceiling_pct + '%'
    for (const key of coverage) {
      assert(Number.isSafeInteger(result[key]), context + ': invalid ' + key)
      if (previous) assert(result[key] >= previous[key], context + ': decrease in ' + key)
    }
    assert(0 <= universal && universal <= fixed && fixed <= adaptive &&
      adaptive <= separate && separate <= data.scenarios.length, context)
    assert.equal(fixed, Math.max(...plans.map(p => p.covered)), context)
    // Count the same valid scenario-plan pairs along each axis of the table.
    assert.equal(plans.reduce((sum, p) => sum + p.covered, 0),
      scenarios.reduce((sum, s) => sum + s.passing, 0), context)
    replicates.push({
      seed, ceiling_pct, fixed, adaptive, separate, universal,
      adaptive_minus_fixed: adaptive - fixed,
      separate_minus_adaptive: separate - adaptive,
    })
    previous = result
  }
}

const summary = ceilings.map(ceiling_pct => {
  const rows = replicates.filter(r => r.ceiling_pct === ceiling_pct)
  const seeds = rows.length
  assert.equal(seeds, 100)
  const means = Object.fromEntries(metrics.map(key =>
    ['mean_' + key, rows.reduce((sum, row) => sum + row[key], 0) / seeds]))
  const gaps = rows.map(r => r.adaptive_minus_fixed).sort((a, b) => a - b)
  return {
    ceiling_pct, seeds, ...means,
    median_adaptive_minus_fixed: (gaps[seeds / 2 - 1] + gaps[seeds / 2]) / 2,
    seeds_adaptive_gt_fixed: gaps.filter(gap => gap > 0).length,
    seeds_separate_gt_adaptive: rows.filter(r => r.separate_minus_adaptive > 0).length,
  }
})

// All output fields are numeric. No locale-specific formatting or rounding.
const dir = new URL('../results/', import.meta.url)
mkdirSync(dir, { recursive: true })
function writeTable(filename, rows) {
  const columns = Object.keys(rows[0])
  const values = rows.map(row => columns.map(key => row[key]).join(','))
  writeFileSync(new URL(filename, dir), [columns.join(','), ...values, ''].join('\n'))
}
writeTable('replicates.csv', replicates)
writeTable('sensitivity.csv', summary)
