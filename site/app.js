const byId = id => document.getElementById(id)
const labels = { pass:'Passes now', alternate:'Other plan works', conflict:'Conflict', unreachable:'No solution' }
const radio = []
const tiles = []
let result = solve(data)
let selection = result.bestPlan.slice()
let active = data.scenarios.findIndex(row => row.id === '01000')
let details
const picker = byId('ceiling')
const format = n => n === 1 ? '1 scenario' : n + ' scenarios'
function button(parent, label, callback, cls = '') {
  const b = document.createElement('button')
  b.textContent = label
  b.className = cls
  b.onclick = callback
  parent.append(b)
  return b
}
function kind(k) {
  if (details[k].every(r => r.ok)) return 'pass'
  if (result.scenarios[k].passing) return 'alternate'
  if (result.scenarios[k].scopeWitnesses.every(Boolean)) return 'conflict'
  return 'unreachable'
}
function choose(plan) {
  selection = plan.slice()
  render()
}
function threshold(value, resetPlan = false) {
  picker.value = value
  byId('pct').textContent = value + '%'
  data.scopes.forEach(s => { s.limitBps = value * 100 })
  result = solve(data)
  if (resetPlan) selection = result.bestPlan.slice()
  render()
}
function focusScenario(index, scroll = false) {
  active = index
  render()
  if (scroll) byId('evidence').scrollIntoView({block:'center'})
}
data.groups.forEach((group,g) => {
  const row = document.createElement('div')
  row.className = 'row'
  row.textContent = group.id
  const list = document.createElement('div')
  list.setAttribute('role','group')
  list.setAttribute('aria-label',group.id)
  radio.push(group.choices.map((name,c) => button(list,name,() => {
    selection[g] = c
    render()
  })))
  row.append(list)
  byId('choices').append(row)
})
data.scenarios.forEach((row,k) => {
  tiles.push(button(byId('matrix'), row.id, () => focusScenario(k,true)))
})
function showEvidence() {
  const row = result.scenarios[active]
  byId('current').textContent = row.id
  byId('rates').innerHTML = details[active].map(r => {
    const rate = r.checks ? (r.misses * 100 / r.checks).toFixed(2) + '%' : '—'
    return '<tr><td>' + r.id + '</td><td>' + r.misses + ' / ' + r.checks + '</td><td>' +
      rate + '</td><td class="' + (r.ok ? 'ok' : 'fail') + '">' + r.reason + '</td></tr>'
  }).join('')
  const examples = byId('examples')
  examples.replaceChildren()
  const type = kind(active)
  let title, body
  if (row.passing) {
    title = type === 'pass' ? 'Your plan passes here' : 'Another plan works here'
    body = row.passing + ' of ' + result.totalPlans + ' plans pass all three checks in this history. Changing the archive can cost you coverage elsewhere.'
    if (type !== 'pass') button(examples, 'Try a passing plan', () => choose(row.witness), 'line')
  } else if (type === 'conflict') {
    title = 'Three checks, no shared solution'
    body = 'Each check can pass on its own. Try a plan that passes one check and see which other check fails.'
    row.scopeWitnesses.forEach((plan,s) => {
      const b = button(examples, data.scopes[s].id, () => choose(plan), 'line')
      b.title = 'Try ' + plan.map((c,g) => data.groups[g].choices[c]).join(' / ')
    })
  } else {
    title = 'At least one check is impossible'
    body = 'No archive meets the current requirements for ' + data.scopes.filter((s,i) => !row.scopeWitnesses[i]).map(s => s.id.toLowerCase()).join(' or ') + '. Change the ceiling to test a different policy.'
  }
  byId('ex-title').textContent = title
  byId('ex-body').textContent = body
}
function render() {
  details = data.scenarios.map((_,k) => inspect(data,selection,k))
  radio.forEach((row,g) => row.forEach((b,c) => b.setAttribute('aria-pressed',selection[g] === c)))
  const counts = {pass:0,alternate:0,conflict:0,unreachable:0}
  tiles.forEach((b,k) => {
    const cat = kind(k)
    counts[cat]++
    b.className = 'tile ' + cat
    b.title = 'History ' + b.textContent + ' · ' + labels[cat]
    b.setAttribute('aria-label',b.title)
    b.setAttribute('aria-pressed',k === active)
  })
  byId('legend').innerHTML = Object.entries(counts).map(([key,n]) =>
    '<span><i class="' + key + '"></i>' + labels[key] + ' (' + n + ')</span>').join('')
  byId('score').textContent = counts.pass
  byId('compact').textContent = counts.pass + ' / 32 covered · Best fixed plan ' + result.fixed + ' / 32'
  const delta = result.fixed - counts.pass
  byId('note').textContent = delta ? 'The best fixed archive covers ' + delta + ' more than your current plan.' :
    'Your plan is optimal at ' + picker.value + '%. ' + (result.ties === 1 ? 'No other fixed plan matches it.' : result.ties + ' plans tie for the best coverage.')
  byId('compare').innerHTML = [['Best fixed plan',result.fixed],['Plan with hindsight',result.adaptive],['Separate by check',result.separate]].map(([label,n]) =>
    '<div><span>' + label + '</span><div class="track"><i style="width:' + (100*n/data.scenarios.length) + '%"></i></div><b>' + n + '</b></div>').join('')
  byId('methodResult').textContent = 'At ' + picker.value + '%, choosing after the channel order is known covers ' + format(result.adaptive - result.fixed) + ' more than the best plan chosen in advance. Allowing a different plan for each check adds another ' + format(result.separate - result.adaptive) + ' that no single archive can cover.'
  byId('conflict').disabled = counts.conflict === 0
  byId('conflict').textContent = counts.conflict ? 'Find a conflict' : 'No conflicts'
  showEvidence()
}
function save(name, text, type) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([text],{type}))
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
byId('download').onclick = () => {
  const rows = [['history','bay_A','bay_B','bay_C','bay_D','bay_E','classification','passing_plans','scope','misses','checks','min_checks','limit_bps','result']]
  details.forEach((checks,k) => checks.forEach(r => rows.push(['H'+data.scenarios[k].id,
    ...selection.map((c,g) => data.groups[g].choices[c]),kind(k),result.scenarios[k].passing,
    r.id,r.misses,r.checks,r.minChecks,r.limitBps,r.reason])))
  save('archive-audit.csv',rows.map(row=>row.join(',')).join('\r\n')+'\r\n','text/csv;charset=utf-8')
}
byId('json').onclick = () => save('archive-case.json',JSON.stringify(data,null,2)+'\n','application/json')
byId('opt').onclick = () => choose(result.bestPlan)
byId('conflict').onclick = () => {
  for (let j = 1; j <= tiles.length; j++) {
    const k = (active+j)%tiles.length
    if (kind(k) === 'conflict') return focusScenario(k)
  }
}
byId('reset').onclick = () => {active = 8; threshold(8,true)}
byId('jump').onclick = () => {threshold(8,true); focusScenario(8,true)}
picker.oninput = () => threshold(Number(picker.value))
threshold(8,true)
