// Exact finite-scenario analysis. Everything here also runs in an offline browser.
function requireThat(ok, message) {
  if (!ok) throw new TypeError(message)
}

function uniqueList(items, label, getId = x => x.id) {
  requireThat(Array.isArray(items) && items.length > 0, label + ' must be a nonempty array')
  const seen = new Set()
  for (const item of items) {
    const id = item != null && getId(item)
    requireThat(typeof id === 'string' && id.trim() === id && id.length > 0 && !seen.has(id),
      label + ' requires unique nonempty names without outer spaces')
    seen.add(id)
  }
}

function validate({ groups, scopes, scenarios }) {
  uniqueList(groups, 'groups')
  uniqueList(scopes, 'scopes')
  uniqueList(scenarios, 'scenarios')
  let size = 1
  for (const group of groups) {
    uniqueList(group.choices, group.id + ' choices', x => x)
    size *= group.choices.length
  }
  // Guard both allocations and the search. Fail loudly instead of sampling a subset.
  requireThat(size <= 100000 && size * scenarios.length * groups.length * scopes.length <= 25000000,
    'Case exceeds exact search budget. Reduce plans, groups, scopes or scenarios.')
  for (const {id, limitBps, minChecks} of scopes) {
    requireThat(Number.isInteger(limitBps) && limitBps >= 0 && limitBps <= 10000,
      id + ' limitBps must be an integer between 0 and 10000')
    requireThat(Number.isSafeInteger(minChecks) && minChecks >= 1, id + ' minChecks must be a positive integer')
  }
  const cap = Math.floor(Number.MAX_SAFE_INTEGER / 10000 / groups.length)
  const dim = (row, n, where) => requireThat(Array.isArray(row) && row.length === n,
    where + ' must be an array of length ' + n)
  for (const {id, counts} of scenarios) {
    dim(counts, groups.length, id)
    groups.forEach(({choices}, g) => {
      dim(counts[g], choices.length, id + ' group ' + g)
      choices.forEach((_, c) => {
        dim(counts[g][c], scopes.length, id + ' choice ' + c)
        for (const pair of counts[g][c]) {
          dim(pair, 2, id + ' [misses, checks]')
          const [m, n] = pair
          requireThat(Number.isSafeInteger(m) && Number.isSafeInteger(n) && m >= 0 && m <= n && n <= cap,
            id + ' counts must be nonnegative integers with misses <= checks <= ' + cap)
        }
      })
    })
  }
  return size
}

// A scope with too few checks fails even if the observed count of misses is zero.
function passes(m, n, policy) {
  return n >= policy.minChecks && m * 10000 <= n * policy.limitBps
}

function totals(scenario, choice, scope) {
  let m = 0, n = 0
  for (let g = 0; g < choice.length; g++) {
    const pair = scenario.counts[g][choice[g]][scope]
    m += pair[0]
    n += pair[1]
  }
  return [m, n]
}

// Explain one cell of a validated case in the same units as the input.
export function inspect(data, choice, scenarioIndex) {
  requireThat(Array.isArray(choice) && choice.length === data.groups.length &&
    data.groups.every((group, g) => Number.isInteger(choice[g]) && choice[g] >= 0 &&
      choice[g] < group.choices.length), 'A plan needs one valid choice per group')
  requireThat(Number.isInteger(scenarioIndex) && scenarioIndex >= 0 &&
    scenarioIndex < data.scenarios.length, 'Invalid scenario index')
  const scenario = data.scenarios[scenarioIndex]
  return data.scopes.map((policy, s) => {
    const [misses, checks] = totals(scenario, choice, s)
    const ok = passes(misses, checks, policy)
    return { ...policy, misses, checks, ok, reason: ok ? 'Pass'
      : checks < policy.minChecks ? 'Too few checks' : 'Over limit' }
  })
}

export function solve(data) {
  const totalPlans = validate(data)
  const plans = []
  const scenarios = data.scenarios.map(({id}) => ({
    id, passing: 0, witness: null, scopeWitnesses: data.scopes.map(() => null)
  }))
  let fixed = -1, bestPlan, ties = 0
  // A mixed-radix counter visits each plan once in lexicographic input order.
  const cursor = data.groups.map(() => 0)
  for (let i = 0; i < totalPlans; i++) {
    const choice = cursor.slice()
    let covered = 0
    data.scenarios.forEach((scenario, k) => {
      const row = scenarios[k]
      let joint = true
      data.scopes.forEach((policy, s) => {
        const [m, n] = totals(scenario, choice, s)
        if (!passes(m, n, policy)) joint = false
        else row.scopeWitnesses[s] ??= choice
      })
      if (joint) {
        row.witness ??= choice
        row.passing++
        covered++
      }
    })
    plans.push({choice, covered})
    if (covered > fixed) {
      fixed = covered
      bestPlan = choice
      ties = 1
    } else if (covered === fixed) ties++
    for (let g = cursor.length - 1; g >= 0; g--) {
      if (++cursor[g] < data.groups[g].choices.length) break
      cursor[g] = 0
    }
  }
  return {totalPlans, bestPlan, fixed, ties, plans, scenarios,
    adaptive: scenarios.filter(x => x.passing > 0).length,
    separate: scenarios.filter(x => x.scopeWitnesses.every(Boolean)).length,
    universal: scenarios.filter(x => x.passing === totalPlans).length}
}
