import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const imports = (name) => [...read(name).matchAll(/^(?:import|export)[^'"]*?from\s+'\.\/([\w-]+\.mjs)'/gm)].map((m) => m[1])

test('the page requests every script it needs up front and nothing it does not', () => {
  const needed = new Set(['app.mjs'])
  for (const name of needed) for (const next of imports(name)) needed.add(next)
  const preloaded = [...read('index.html').matchAll(/rel="modulepreload" href="\.\/([\w-]+\.mjs)"/g)].map((m) => m[1])
  assert.deepEqual([...preloaded, 'app.mjs'].sort(), [...needed].sort())
  for (const later of ['blueprint.mjs', 'builder.mjs', 'custom.mjs', 'capture.mjs']) {
    assert.ok(!needed.has(later), later + ' should only load on demand')
    assert.ok(read(later).length)
  }
})
