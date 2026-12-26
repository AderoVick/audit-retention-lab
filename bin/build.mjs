import {readFileSync, writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {makeCase} from '../study/generate.mjs'
const path = file => new URL('../' + file, import.meta.url)
const load = file => readFileSync(path(file),'utf8').replaceAll('\r\n','\n')
const data = JSON.parse(load('docs/case.json'))
assert.deepEqual(data,makeCase(),'Run node study/generate.mjs before rebuilding')
const html = load('site/page.html')
  .replace('/* STYLE */', () => load('site/style.css'))
  .replace('/* DATA */', () => JSON.stringify(data).replaceAll('<','\\u003c') + ';')
  .replace('/* ENGINE */', () => load('docs/solver.mjs').replace(/^export function /gm, 'function '))
  .replace('/* APP */', () => load('site/app.js'))
if (process.argv.includes('--check')) {
  assert.equal(load('docs/index.html'),html,'Regenerate the demo with node bin/build.mjs')
} else writeFileSync(path('docs/index.html'),html)
