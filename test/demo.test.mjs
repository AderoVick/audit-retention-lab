import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {solve,inspect} from '../docs/solver.mjs'
import {makeCase} from '../study/generate.mjs'
const example = JSON.parse(readFileSync(new URL('../docs/case.json',import.meta.url),'utf8'))

test('the downloadable example and conflict reproduce the published results',()=>{
  assert.deepEqual(example,makeCase())
  const r=solve(example)
  assert.deepEqual([r.totalPlans,r.fixed,r.adaptive,r.separate,r.universal,r.ties],[243,9,23,24,0,1])
  assert.deepEqual(r.bestPlan,[0,1,2,2,0])
  const conflicts=r.scenarios.filter(s=>!s.passing && s.scopeWitnesses.every(Boolean))
  assert.deepEqual(conflicts.map(s=>s.id),['01000'])
  conflicts[0].scopeWitnesses.forEach((plan,s)=>{
    const row=inspect(example,plan,8)
    assert.equal(row[s].ok,true)
    assert.ok(row.some(x=>!x.ok))
  })
})

test('partial, sparse and out-of-range selections cannot masquerade as complete audits',()=>{
  for(const plan of [[1,2,0,2],[1,,0,2,0],[0,0,0,3,0],[0,0,0,1,0,2],[0,1,0,-1,0]]) {
    assert.throws(()=>inspect(example,plan,22), /valid choice/)
  }
  assert.throws(()=>inspect(example,[0,0,0,0,0],32), /scenario index/)
})

test('the offline page includes a parseable script and each referenced control',()=>{
  const page=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8')
  const script=page.split('<script>')[1].split('</script>')[0]
  new Script(script)
  for(const [_,name] of script.matchAll(/byId\('([\w-]+)'\)/g)){
    assert.equal(page.split('id="'+name+'"').length,2,name)
  }
  assert.doesNotMatch(page,/<script[^>]+src=|<link .*stylesheet|\bfetch\(/)
})
