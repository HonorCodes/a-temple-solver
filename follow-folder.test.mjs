import test from 'node:test'
import assert from 'node:assert/strict'
import { canFollow, follow, newest } from './follow-folder.mjs'

// A stand-in for a FileSystemDirectoryHandle: { name: [size, saved] }, or null for a subfolder.
function folder(files) {
  return {
    files,
    async *entries() {
      for (const [name, file] of Object.entries(this.files)) {
        if (!file) yield [name, { kind: 'directory' }]
        else yield [name, { kind: 'file', getFile: async () => ({ name, size: file[0], lastModified: file[1] }) }]
      }
    },
  }
}
const at = (time) => ({ now: () => time })

test('a look returns the newest finished picture and remembers what it has seen', async () => {
  const dir = folder({ 'a.png': [10, 100], 'b.JPG': [10, 300], 'notes.txt': [10, 900], old: null, 'c.webp': [10, 200] })
  const seen = new Map()
  assert.equal((await newest(dir, seen, at(5000))).name, 'b.JPG')
  assert.deepEqual([...seen.keys()].sort(), ['a.png', 'b.JPG', 'c.webp'])
  assert.equal(await newest(dir, seen, at(5000)), null)
  dir.files['a.png'] = [10, 4000]
  assert.equal((await newest(dir, seen, at(5000))).name, 'a.png', 'a file saved again under the same name is new')
})

test('a picture that is still being written waits for the next look', async () => {
  const dir = folder({ 'empty.png': [0, 100], 'fresh.png': [10, 4900] })
  const seen = new Map()
  assert.equal(await newest(dir, seen, at(5000)), null)
  assert.equal(seen.size, 0)
  dir.files['empty.png'] = [10, 100]
  assert.equal((await newest(dir, seen, at(5000))).name, 'empty.png')
  assert.equal((await newest(dir, seen, at(5400))).name, 'fresh.png')
})

test('a large folder only opens the names it has not seen', async () => {
  const dir = folder(Object.fromEntries(Array.from({ length: 250 }, (_, n) => [n + '.png', [10, n]])))
  const seen = new Map()
  await newest(dir, seen, at(5000))
  dir.files['7.png'] = [10, 4000]
  dir.files['new.png'] = [10, 3000]
  assert.equal((await newest(dir, seen, at(5000))).name, 'new.png')
})

test('following reads only screenshots that arrive after it starts, until stopped', async () => {
  const dir = folder({ 'before.png': [10, 100] })
  const read = []
  const ticks = []
  const turn = () => ticks.shift()()
  const { stop, look } = await follow(dir, (file) => read.push(file.name), { wait: (run) => ticks.push(run), ...at(9000) })
  await turn()
  assert.deepEqual(read, [])
  dir.files['shot1.png'] = [10, 500]
  await turn()
  assert.deepEqual(read, ['shot1.png'])
  dir.files['shot2.png'] = [10, 600]
  await look()
  assert.deepEqual(read, ['shot1.png', 'shot2.png'])
  stop()
  dir.files['shot3.png'] = [10, 700]
  await turn()
  await look()
  assert.deepEqual(read, ['shot1.png', 'shot2.png'])
  assert.equal(ticks.length, 0, 'no further looks are scheduled')
})

test('following works with the real clock', async () => {
  const dir = folder({ 'before.png': [10, Date.now() - 5000] })
  const read = []
  const ticks = []
  const { stop } = await follow(dir, (file) => read.push(file.name), { wait: (run) => ticks.push(run) })
  dir.files['shot.png'] = [10, Date.now() - 1000]
  dir.files['writing.png'] = [10, Date.now() + 60000]
  await ticks.shift()()
  assert.deepEqual(read, ['shot.png'])
  stop()
})

test('following stops and says so when the folder can no longer be read', async () => {
  const dir = folder({})
  const ticks = []
  let stopped = 0
  await follow(dir, () => assert.fail(), { wait: (run) => ticks.push(run), onStop: () => stopped++ })
  dir.entries = () => {
    throw new DOMException('gone', 'NotFoundError')
  }
  await ticks.shift()()
  assert.equal(stopped, 1)
  assert.equal(ticks.length, 0)
})

test('browsers without folder access are told apart', () => {
  assert.equal(canFollow(), false)
  globalThis.showDirectoryPicker = () => {}
  assert.equal(canFollow(), true)
  delete globalThis.showDirectoryPicker
})
