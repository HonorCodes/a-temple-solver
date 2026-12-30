import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const page = read('index.html')
const scripts = readdirSync(new URL('.', import.meta.url)).filter((name) => /^[\w-]+\.mjs$/.test(name)).sort()
const version = createHash('sha256').update([...scripts, 'style.css'].map(read).join('')).digest('hex').slice(0, 8)
const imports = (name) => [...read(name).matchAll(/^(?:import|export)[^'"]*?from\s+'\.\/([\w-]+\.mjs)'/gm)].map((m) => m[1])

test('the page requests every script it needs up front and nothing it does not', () => {
  const needed = new Set(['app.mjs'])
  for (const name of needed) for (const next of imports(name)) needed.add(next)
  const preloaded = [...page.matchAll(/rel="modulepreload" href="\.\/([\w-]+\.mjs)\?\w+"/g)].map((m) => m[1])
  assert.deepEqual([...preloaded, 'app.mjs'].sort(), [...needed].sort())
  for (const later of ['builder.mjs', 'capture.mjs']) {
    assert.ok(!needed.has(later), later + ' should only load on demand')
    assert.ok(read(later).length)
  }
})

test('every change gets a new address, so an open page never mixes two versions', () => {
  const map = page.match(/<script type="importmap">(.*?)<\/script>/s)
  const address = (name) => `./${name}?${version}`
  const expected = Object.fromEntries(scripts.map((name) => ['./' + name, address(name)]))
  assert.deepEqual(JSON.parse(map[1]).imports, expected, 'the version in index.html has to be ' + version)
  assert.ok(map.index < page.indexOf('type="module"'), 'browsers ignore a map that comes after the first script')
  assert.ok(page.includes(`href="${address('style.css')}"`))
  assert.match(page, /<script type="module">\s*import\('\.\/app\.mjs'\)\.catch\(/, 'without a map every script loads plainly')
  const linked = [...page.matchAll(/(?:href|src)="\.\/([\w-]+\.mjs)([^"]*)"/g)]
  assert.ok(linked.length > 1)
  for (const [, name, query] of linked) assert.equal(`./${name}${query}`, address(name))
})
