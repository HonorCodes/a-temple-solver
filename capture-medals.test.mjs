import test from 'node:test'
import assert from 'node:assert/strict'
import { readTrays } from './capture-trays.mjs'

const board = { x: 640, y: 124, dx: 40, dy: 35 }
const templates = [
  { kind: 'room', name: 'Commander', id: 'commander' },
  { kind: 'medal', name: 'MBonusRoom', id: 'add' },
  { kind: 'medal', name: 'MLevelUpRoom', id: 'upgrade' },
]

function inventory(width, height, columns, rows, count = columns.length * rows.length) {
  const image = { w: width, h: height, g: new Float32Array(width * height).fill(8) }
  let held = 0
  for (const x of columns.slice().reverse()) {
    for (const y of rows) {
      if (++held > count) continue
      for (let j = -29; j <= 43; j++) {
        for (let i = -37; i < 37; i++) {
          if (x + i >= width || y + j >= height) continue
          const offset = (y + j) * width + x + i
          if (j === -29 || i === -37 || i === 36) image.g[offset] = 50
          if (Math.abs(i) < 10 && Math.abs(j) < 10) image.g[offset] = y === rows[0] ? 60 : 120
        }
      }
    }
  }
  for (let y = rows[0] - 66; y < rows[0] - 42; y++) image.g.fill(30, y * width + columns.at(-1) + 30, y * width + columns.at(-1) + 44)
  return readTrays(image, board, templates, (_, types, x, y) => {
    if (types[0].kind === 'room') return ['Commander', 0.82]
    const level = image.g[Math.round(y - 7) * width + x]
    return [level > 90 ? 'MLevelUpRoom' : 'MBonusRoom', level > 40 ? 0.8 : 0]
  }).inventory
}

test('the medallion panel can sit inside a window or at a clipped edge', () => {
  for (const width of [1560, 1248]) {
    const bag = inventory(width, 890, [1061, 1144, 1227], [467, 550])
    assert.deepEqual(bag.items, [
      'add:commander',
      'add:commander',
      'add:commander',
      'upgrade',
      'upgrade',
      'upgrade',
    ])
    assert.equal(bag.partial, false)
  }
})

test('a second monitor or black bar beside the game does not make the bag look cropped', () => {
  for (const width of [1320, 3000])
    assert.equal(inventory(width, 890, [1144, 1227], [426, 509, 592], 4).partial, width === 1320)
})

test('one or two medallions sit lower in the panel and still count as the whole bag', () => {
  for (const [rows, held] of [
    [[509], 1],
    [[467, 550], 2],
    [[426, 509, 592], 3],
  ]) {
    const { items, partial } = inventory(1274, 890, [1227], rows)
    assert.deepEqual([items.length, partial], [held, false])
  }
  assert.equal(inventory(1274, 890, [1227], [426, 592]).partial, true, 'the one in the middle is covered')
  assert.equal(inventory(1274, 890, [1144, 1227], [426, 509]).partial, true, 'the third row is covered')
})

test('a clipped frame needs a recognizable symbol to complete the bag', () => {
  const full = inventory(1256, 616, [1151, 1234], [426, 509, 592])
  assert.deepEqual(full.items, ['add:commander', 'add:commander', 'upgrade', 'upgrade', 'upgrade', 'upgrade'])
  assert.equal(full.partial, false)
  const cropped = inventory(1256, 616, [1151], [426, 509, 592])
  assert.deepEqual(cropped.items, ['add:commander', 'upgrade', 'upgrade'])
  assert.equal(cropped.partial, true)
})

test('a bright room on a medallion is not mistaken for Quipolatl, and an unclear room asks for a check', () => {
  const rooms = [
    { kind: 'room', name: 'Vault', id: 'vault' },
    { kind: 'room', name: 'Smithy', id: 'smithy' },
    { kind: 'room', name: 'LineageGems', id: 'gems' },
    ...templates.filter((t) => t.kind === 'medal'),
  ]
  const read = (medal, best, next) => {
    const image = { w: 1256, h: 616, g: new Float32Array(1256 * 616).fill(8) }
    for (const y of [426, 509])
      for (let j = -29; j <= 43; j++)
        for (let i = -37; i < 37; i++) {
          const offset = (y + j) * 1256 + 1151 + i
          if (j === -29 || i === -37 || i === 36) image.g[offset] = 50
          if (Math.abs(i) < 10 && Math.abs(j) < 10) image.g[offset] = 120
        }
    return readTrays(image, board, rooms, (_, types, x, y) => {
      if (types[0].kind === 'medal') {
        const inSlot = [426, 509].some((row) => Math.abs(y - row) < 12) && Math.abs(x - 1151) < 12
        return [medal, inSlot ? 0.77 : 0]
      }
      assert.ok(types.every((t) => t.id !== 'gems'))
      return ['Vault', best, x, y, 34, 'Smithy', next]
    }).inventory?.items
  }
  assert.deepEqual(read('MLevelUpRoom', 0.9, 0.74), ['add:vault', 'add:vault'])
  assert.deepEqual(read('MLevelUpRoom', 0.71, 0.7), ['upgrade', 'upgrade'])
  assert.deepEqual(read('MBonusRoom', 0.9, 0.74), ['add:vault', 'add:vault'])
  assert.equal(read('MBonusRoom', 0.7, 0.69), undefined)
})
