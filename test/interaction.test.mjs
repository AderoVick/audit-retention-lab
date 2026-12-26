import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {solve} from '../docs/solver.mjs'

// Test the bundled event handlers without requiring a display or an installed browser.
// These small doubles cover the lab's DOM methods, not browser layout or rendering.
function startLab() {
  const page = readFileSync(new URL('../docs/index.html',import.meta.url),'utf8')
  const code = page.split('<script>')[1].split('</script>')[0]
  const downloads = []
  class Control {
    children = []
    attributes = {}
    append(child) { this.children.push(child) }
    replaceChildren() { this.children = [] }
    setAttribute(key,v) { this.attributes[key] = String(v) }
    click() {
      if (this.download) downloads.push([this.download, this.href])
      else this.onclick()
    }
    scrollIntoView() {}
  }
  const elements = Object.fromEntries([...page.matchAll(/\bid="([\w-]+)"/g)].map(m => [m[1],new Control()]))
  runInNewContext(code,{
    document:{ createElement: () => new Control(), getElementById: id => elements[id] },
    URL:{createObjectURL: b => b,revokeObjectURL: () => {}}, Blob,
    setTimeout: callback => callback()
  },{timeout:5000})
  return {ui:elements,downloads}
}

test('change a plan, optimize, inspect a conflict and reset',()=>{
  const {ui} = startLab()
  assert.equal(ui.score.textContent,9)
  assert.equal(ui.matrix.children.length,32)
  assert.equal(ui.choices.children.length,5)
  for(const row of ui.choices.children) row.children[0].children[0].click()
  assert.equal(ui.score.textContent,1)
  ui.opt.click()
  assert.equal(ui.score.textContent,9)
  ui.matrix.children[8].click()
  assert.equal(ui.current.textContent,'01000')
  assert.equal(ui.examples.children.length,3)
  ui.examples.children[1].click()
  assert.match(ui.rates.innerHTML,/7 \/ 92/)
  assert.match(ui.rates.innerHTML,/Over limit/)
  ui.ceiling.value='12'
  ui.ceiling.oninput()
  ui.opt.click()
  assert.equal(ui.score.textContent,26)
  assert.equal(ui.conflict.disabled,true)
  ui.reset.click()
  assert.equal(ui.pct.textContent,'8%')
  assert.equal(ui.score.textContent,9)
})

test('CSV and JSON reflect the same adjusted policy and selected logs',async()=>{
  const {ui,downloads}=startLab()
  ui.ceiling.value='7.5'
  ui.ceiling.oninput()
  ui.opt.click()
  ui.download.click()
  ui.json.click()
  const csv=(await downloads[0][1].text()).trim().split('\r\n')
  const d=JSON.parse(await downloads[1][1].text())
  assert.equal(csv.length,97)
  assert.ok(d.scopes.every(s=>s.limitBps===750))
  const best=solve(d)
  const shifts=best.bestPlan.map((c,g)=>d.groups[g].choices[c])
  assert.equal(ui.score.textContent,best.fixed)
  const covered=new Set()
  const headers=csv[0].split(',')
  assert.equal(headers.length,14)
  for(const row of csv.slice(1)){
    const cells=row.split(',')
    assert.equal(cells.length,headers.length)
    assert.deepEqual(cells.slice(1,6),shifts)
    assert.equal(cells[headers.indexOf('limit_bps')],'750')
    if(cells[6]==='pass') covered.add(cells[0])
  }
  assert.equal(covered.size,best.fixed)
})
