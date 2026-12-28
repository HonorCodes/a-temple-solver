import test from 'node:test'
import assert from 'node:assert/strict'
import { imageData, loadTemplates } from './capture-match.mjs'
import { readScreenshot } from './capture-read.mjs'
import { artwork } from './icons.mjs'

const stone = [8, 11, 13, 16, 18, 21, 23, 25, 28, 32, 36, 42, 47, 60]

function drawing(path) {
  let seed = [...path].reduce((n, letter) => (n * 31 + letter.charCodeAt(0)) >>> 0, 7)
  const blocks = Array.from({ length: 49 }, () => {
    seed = (seed * 1103515245 + 12345) >>> 0
    return 25 + ((seed >>> 16) % 170)
  })
  function own(u, v) {
    const [x, y] = [u, v].map((n) => Math.min(5.999, Math.max(0, (n + 0.5) * 6)))
    const [i, j, a, b] = [Math.floor(x), Math.floor(y), x % 1, y % 1]
    const row = (k) => blocks[k * 7 + i] * (1 - a) + blocks[k * 7 + i + 1] * a
    return row(j) * (1 - b) + row(j + 1) * b
  }
  if (path.endsWith('/IconVault.webp'))
    return (u, v) => (Math.abs(u) > 0.36 ? 95 : Math.abs(u) > 0.2 ? 18 : Math.floor(v * 12) % 2 ? 230 : 5)
  if (!path.endsWith('/IconAlchemyLab.webp')) return own
  const covered = drawing('./assets/IconArchitect.webp')
  const figure = (u) => (Math.abs(u) > 0.14 ? 205 : 114)
  return (u, v) => (v < 0 && Math.abs(u) < 0.2 ? figure(u) : v > 0.1 ? own(u, v) : covered(u, v))
}

const templates = await loadTemplates(async (path) => {
  const light = drawing(path)
  const data = new Uint8ClampedArray(59 * 59 * 4)
  for (let i = 0; i < 59 * 59; i++)
    data.fill(light(((i % 59) + 0.5) / 59 - 0.5, (Math.floor(i / 59) + 0.5) / 59 - 0.5), i * 4, i * 4 + 3)
  for (let i = 3; i < data.length; i += 4) data[i] = 255
  return imageData({ width: 59, height: 59, data })
})

const icon = (id) => drawing('./assets/' + artwork[id] + '.webp')

function drawConsole(dx, { rooms = {}, lit = [], hovered, player, tint = 16, cards = [], rim = [80, 66, 40] }) {
  const dy = (dx * 6) / 7
  const [w, h] = [Math.round(dx * 37), Math.round(dx * 20.8)]
  const [x, y] = [w / 2, dx * 3.15]
  const data = new Uint8ClampedArray(w * h * 4).fill(6)
  const put = (col, row, color) => {
    if (col >= 0 && row >= 0 && col < w && row < h) data.set([...color, 255], (row * w + col) * 4)
  }
  const place = ({ i, col = i % 9, row = Math.floor(i / 9) }) => [x + (col - row) * dx, y + (col + row) * dy]
  function diamond(cx, cy, rx, ry, paint) {
    for (let row = Math.ceil(cy - ry); row <= cy + ry; row++)
      for (let col = Math.ceil(cx - rx); col <= cx + rx; col++) {
        const [u, v] = [(col - cx) / rx, (row - cy) / ry]
        const d = Math.abs(u) + Math.abs(v)
        const color = d <= 1 && paint(d, (u + v) / 2, (v - u) / 2, col, row)
        if (color) put(col, row, color)
      }
  }
  function drawIcon(cx, cy, id, fade = 1) {
    const r = dx * 0.385
    const light = icon(id)
    for (let row = Math.ceil(cy - r); row < cy + r; row++)
      for (let col = Math.ceil(cx - r); col < cx + r; col++)
        put(col, row, Array(3).fill(light((col - cx) / (2 * r), (row - cy) / (2 * r)) * fade))
  }
  for (let k = 0; k < 9; k++)
    for (const [col, row] of [[k, -1], [k, 9], [-1, k], [9, k]])
      diamond(...place({ col, row }), dx, dy, (d, u, v, a, b) => d < 0.94 && Array(3).fill(stone[(a * 5 + b * 3) % 14]))
  for (let i = 0; i < 81; i++) {
    const [cx, cy] = place({ i })
    const id = rooms[i]
    const green = lit.includes(i)
    diamond(cx, cy, dx, dy, (d, u, v) => {
      if (i === hovered && !green) return d > 0.84 && d < 0.92 ? [95, 122, 134] : d < 0.92 && [9, 9, 9]
      if (green && d > 0.84 && d < 0.92) return i === hovered ? [60, 61, 50] : [40, 46, 18]
      if (i === hovered) return d > 0.72 && d < 0.8 ? [52, 51, 38] : d < 0.72 && [33, 30, 20]
      if (!id) return d > 0.84 && d < 0.92 ? [15, 17, 16] : d < 0.92 && (green ? [12, 13, 8] : [9, 9, 9])
      if (id !== 'path') return d > 0.72 && d < 0.8 ? [92, 82, 56] : d < 0.72 && [30, 26, 20]
      const across = Math.min(Math.abs(u), Math.abs(v))
      return across > 0.12 && across < 0.17 ? [92, 82, 56] : across < 0.12 && [24, 21, 15]
    })
    if (id && id !== 'path') drawIcon(cx, cy, id)
  }
  if (lit.includes(hovered)) drawIcon(...place({ i: hovered }), cards[0], 0.6)
  drawIcon(x + 5 * dx, y + 3 * dy, 'atziri')
  if (player >= 0) {
    const [cx, cy] = place({ i: player })
    for (let row = Math.round(cy - dx * 0.5); row < cy; row++)
      for (let col = Math.round(cx - dx * 0.14); col <= cx + dx * 0.14; col++)
        put(col, row, Math.abs(col - cx) > dx * 0.11 ? [205, 205 + tint, 145] : [112, 112 + tint, 60])
  }
  cards.forEach((id, n) => {
    const cy = y + 8 * dy + (n * 2 + 1 - cards.length) * 1.035 * dx
    diamond(x - 13 * dx, cy, dx * 1.13, dx * 0.95, (d) => (d > 0.95 ? rim : [10, 10, 9]))
    drawIcon(x - 13 * dx, cy, id)
  })
  return { width: w, height: h, data }
}

const read = (frame) => readScreenshot(imageData(frame), templates)
const ids = (tray) => tray?.items.map((c) => c?.id)
const roomsIn = (board) => Object.fromEntries(Object.entries(board).flatMap(([i, c]) => (c ? [[i, c.id]] : [])))
const board = { 11: 'architect', 12: 'path', 13: 'path', 22: 'path', 31: 'path', 40: 'path', 49: 'path', 58: 'path', 67: 'path', 76: 'path', 18: 'reward', 34: 'gems' }
const offer = ['access', 'gems', 'uniques', 'Desert', 'reward', 'reward']

test('the Architect’s console gives up its cards, lit tiles and the Architect behind the player', () => {
  for (const dx of [40, 69.25]) {
    const result = read(drawConsole(dx, { rooms: board, lit: [0, 29, 45], player: 11, cards: offer }))
    assert.deepEqual(ids(result.rewards), offer)
    assert.equal(result.hand, null)
    assert.deepEqual(result.lit, [0, 29, 45])
    assert.deepEqual(roomsIn(result.board), board)
    assert.deepEqual(result.uncertain, [])
  }
})

test('the Architect is recognized beside the player even when HDR washes out the green', () => {
  const result = read(drawConsole(69.25, { rooms: board, player: 11, tint: 0, cards: offer }))
  assert.equal(result.board[11].id, 'architect')
  assert.deepEqual(result.uncertain, [])
})

test('a box over a tile never turns into a room', () => {
  const frame = drawConsole(69.25, { rooms: board, lit: [29, 45], player: 11, cards: offer })
  const [cx, cy] = [Math.round(frame.width / 2), Math.round(69.25 * 3.15)]
  for (let y = cy - 34; y <= cy + 34; y++)
    for (let x = cx - 36; x <= cx + 36; x++)
      frame.data.set(Math.abs(x - cx) > 27 ? [95, 95, 95, 255] : [30, 30, 30, 255], (y * frame.width + x) * 4)
  const result = read(frame)
  assert.ok(!result.board[0])
  assert.deepEqual(result.uncertain, [0])
  assert.deepEqual(result.lit, [29, 45])
})

test('faint cards that only show in the overexposed original are kept, rewards too', () => {
  const bright = (v) => 255 * Math.min(1, (v / 255) ** 2.2 * 3) ** (1 / 2.2)
  for (const [cards, key] of [[['smithy', 'golem', 'commander', 'vault'], 'hand'], [offer, 'rewards']]) {
    const frame = drawConsole(40, { rooms: board, cards, rim: [36, 30, 20] })
    assert.equal(read(frame)[key], null)
    const result = read({ ...frame, data: frame.data.map((v, i) => (i % 4 === 3 ? v : Math.round(bright(v)))) })
    assert.deepEqual(ids(result[key]), cards)
    assert.equal(result[key === 'hand' ? 'rewards' : 'hand'], null)
    assert.deepEqual(roomsIn(result.board), board)
  }
})

test('the tile under the cursor stays empty although the game previews the card on it', () => {
  const result = read(drawConsole(52, { rooms: board, lit: [0, 29, 45], hovered: 29, player: 11, cards: offer }))
  assert.deepEqual(result.lit, [0, 29, 45])
  assert.equal(result.board[29], null)
  assert.ok(!result.uncertain.includes(29))
})

test('without a selected card nothing is lit, and normal cards never count as rewards', () => {
  const idle = read(drawConsole(40, { rooms: board, hovered: 29, player: 11, cards: offer }))
  assert.deepEqual(idle.lit, [])
  assert.deepEqual(ids(idle.rewards), offer)
  const hand = ['smithy', 'golem', 'commander', 'vault']
  const normal = read(drawConsole(40, { rooms: board, lit: [0, 29, 45], cards: hand }))
  assert.equal(normal.rewards, null)
  assert.deepEqual(ids(normal.hand), hand)
})

test('an overexposed or washed-out HDR screenshot reads like the original', () => {
  const frame = drawConsole(40, { rooms: board, lit: [0, 29, 45], cards: offer })
  for (const change of [
    (v) => 255 * Math.min(1, (v / 255) ** 2.2 * 3) ** (1 / 2.2),
    (v) => 255 * Math.min(1, (v / 255) ** 2.2 * 5) ** (1 / 2.2),
    (v) => 40 + v * 0.84,
  ]) {
    const result = read({ ...frame, data: frame.data.map((v, i) => (i % 4 === 3 ? v : Math.round(change(v)))) })
    assert.deepEqual(result.uncertain, [])
    assert.deepEqual(roomsIn(result.board), board)
    assert.deepEqual(result.lit, [0, 29, 45])
    assert.deepEqual(ids(result.rewards), offer)
  }
})
