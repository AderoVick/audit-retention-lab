// Fictional recorder migration. Every number below is a design choice.
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export function makeCase(seed = 12) {
  // Lehmer generator, with exact integer products below 2^53.
  let state = seed
  const draw = (a,b) => {
    state = state * 48271 % 2147483647
    return a + Math.floor(state / 2147483647 * (b - a + 1))
  }
  const groups = ['A','B','C','D','E'].map(id => ({
    id: 'Bay ' + id, choices: ['Dawn','Noon','Dusk']
  }))
  const scopes = ['Pressure','Temperature','Vibration'].map(id => ({
    id, limitBps: 800, minChecks: 90
  }))
  // In each bay the order of two recorder channels was lost. No information
  // links the five bays, so both orders per bay give 2^5 possible histories.
  const channels = groups.map(() => [0,1].map(() =>
    [0,1,2].map(() => scopes.map(() => {
      const n = draw(16,26)
      return [draw(0,4), n]
    }))
  ))
  const scenarios = Array.from({length:2 ** groups.length}, (_, i) => {
    const id = i.toString(2).padStart(groups.length,'0')
    return {id, counts: groups.map((_, g) => channels[g][Number(id[g])])}
  })
  return {
    title: 'Five bays, one archive',
    policy: {
      unit: 'Keep exactly one shift log per bay, shared across all three checks.',
      check: 'One comparable reading in a log with a reference value.',
      miss: 'A comparable reading outside its predeclared instrument tolerance.',
      decision: 'Pool counts within each scope. Meet minChecks and do not exceed limitBps per 10000 checks. Every scope must pass.',
      interpretation: 'Synthetic scenarios are alternatives without assigned probabilities.'
    }, groups, scopes, scenarios
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = makeCase()
  // Compact counts, readable policy and one scenario per line.
  const {scenarios, ...rest} = data
  const header = JSON.stringify(rest, null, 2).slice(0, -2)
  writeFileSync(new URL('../docs/case.json', import.meta.url),
    header + ',\n  "scenarios": [\n    ' + scenarios.map(x => JSON.stringify(x)).join(',\n    ') + '\n  ]\n}\n')
}
