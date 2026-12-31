import assert from 'node:assert/strict'
import test from 'node:test'
import { locateBoard, raisedByMedallion, readGround, readRebuilt, readTier } from './capture-board.mjs'

function frame(w, h, level = 7) {
  const g = new Float32Array(w * h).fill(level)
  const pixels = new Uint8ClampedArray(w * h * 4)
  function point(x, y, value) {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const i = Math.round(x) + Math.round(y) * w
    g[i] = value
    pixels[i * 4 + 1] = value
  }
  return { w, h, g, pixels, point }
}

function litTemple(tiles, mask = 15) {
  const image = frame(460, 430)
  const hand = { items: [{ id: 'garrison' }, { id: 'path', mask }], positions: [30, 90].map((y) => ({ x: 40, y, size: 48 })) }
  const board = Array(81).fill(null)
  for (const i of [76, 67, 58, 49]) board[i] = { id: 'path', mask: 15 }
  function paint(x, y, size, rgb) {
    for (let row = y - size; row <= y + size; row++)
      for (let col = x - size; col <= x + size; col++) image.pixels.set(rgb, (row * image.w + col) * 4)
  }
  const select = (n, size = 25, rgb = [220, 180, 50]) => paint(40, hand.positions[n].y, size, rgb)
  const light = (i, rgb = [0, 32, 0]) =>
    paint(230 + ((i % 9) - Math.floor(i / 9)) * 22, 25 + ((i % 9) + Math.floor(i / 9)) * 19, 6, rgb)
  for (const i of tiles) light(i)
  const read = () => readRebuilt(image, { x: 230, y: 25, dx: 22, dy: 19 }, board, hand)
  return { board, hand, select, light, read }
}

const dim = { converted: true }
const green = { converted: false, proven: true }

test('green tiles show which Paths still take new Paths while a Path card is selected', () => {
  const { board, hand, select, read } = litTemple([75, 77, 57, 59])
  assert.deepEqual(read(), {}, 'no card is selected')
  select(1)
  assert.deepEqual(read(), { 67: dim, 58: green, 49: dim })
  hand.partial = true
  assert.deepEqual(read(), { 67: dim, 58: green, 49: dim }, 'a cropped hand still shows the selected card')
  hand.items[1] = null
  assert.deepEqual(read(), {})
  hand.items[1] = { id: 'path', mask: 15 }
  delete board[57]
  delete board[59]
  assert.deepEqual(read(), { 67: dim, 49: dim }, 'covered tiles prove nothing')
  select(0)
  assert.deepEqual(read(), {}, 'two cards look selected')
  select(1, 25, [0, 0, 0])
  assert.deepEqual(read(), {}, 'a selected room lights up other tiles')
})

test('the selected card is the one that stands out, however bright the picture is', () => {
  const facts = { 67: dim, 58: green, 49: dim }
  for (const [look, room, path, expected] of [
    ['a dark picture', 0, 11, facts],
    ['a bright picture', 12, 14, facts],
    ['a bright picture without a selected card', 14, 14, {}],
    ['a bright picture where one card is only a bit brighter', 13, 14, {}],
  ]) {
    const { select, read } = litTemple([75, 77, 57, 59])
    select(0, room)
    select(1, path)
    assert.deepEqual(read(), expected, look)
  }
  const { hand, select, read } = litTemple([75, 77, 57, 59])
  hand.positions[0].x = 10
  select(1, 11)
  assert.deepEqual(read(), {}, 'the other card is cut off')
  hand.items.shift()
  hand.positions.shift()
  assert.deepEqual(read(), {}, 'the last card in a bright picture')
  select(0)
  assert.deepEqual(read(), facts, 'the last card, selected')
})

test('a lone entrance is enough to trust the dark tiles, a picture that contradicts itself is not', () => {
  const alone = litTemple([75, 77])
  alone.select(1)
  assert.deepEqual(alone.read(), { 67: dim, 58: dim, 49: dim })
  const dark = litTemple([])
  dark.select(1)
  assert.deepEqual(dark.read(), {}, 'nothing lights up, not even beside the entrance')
  const stray = litTemple([75, 77, 57, 59, 20])
  stray.select(1)
  assert.deepEqual(stray.read(), {}, 'no Path leads to C3')
  const covered = litTemple([75, 77, 57])
  covered.select(1)
  assert.deepEqual(covered.read(), {}, 'E7 cannot be both')
})

test('a green tile beside two Paths does not say which of them it belongs to', () => {
  const { board, select, read } = litTemple([75, 77, 59, 50, 40, 56, 66, 48])
  board[57] = { id: 'path', mask: 15 }
  delete board[68]
  select(1)
  assert.deepEqual(read(), { 49: green, 57: green }, 'F8 is covered, so E7 and E8 stay open')
  delete board[48]
  delete board[56]
  assert.deepEqual(read(), { 49: green }, 'D8 lights up for D7 or E8')
  delete board[58]
  assert.deepEqual(read(), {}, 'E7 is covered itself')
})

function grid(w, h, x, y, dx, dy) {
  const image = frame(w, h)
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const cx = x + (c - r) * dx
      const cy = y + (c + r) * dy
      for (let i = -dx * 0.9; i <= dx * 0.9; i++) {
        const side = (0.9 - Math.abs(i) / dx) * dy
        image.point(cx + i, cy + side, 45)
        image.point(cx + i, cy - side, 45)
      }
    }
  }
  return image
}

function portrait(image, types, x, y) {
  return ['Atziri', image.g[Math.round(x) + Math.round(y) * image.w] === 150 ? 1 : 0]
}

test('the grid determines the scale and origin even when the crop cuts off A1', () => {
  for (const [w, h, x, y, dx, dy] of [
    [930, 460, 435, 42, 28, 24],
    [664, 525, 320, -36, 42, 36],
  ]) {
    const image = grid(w, h, x, y, dx, dy)
    assert.equal(locateBoard(image, [], portrait), null)
    for (let a = -3; a <= 3; a++) {
      for (let b = -3; b <= 3; b++) image.point(x + 5 * dx + a, y + 3 * dy + b, 150)
    }
    const result = locateBoard(image, [], portrait)
    assert.ok(result)
    assert.ok(Math.abs(result.x - x) < 3 && Math.abs(result.y - y) < 3)
    assert.ok(Math.abs(result.dx - dx) < 0.2 && Math.abs(result.dy - dy) < 0.2)
  }
})

function filledTemple(dx, rooms) {
  const dy = (dx * 6) / 7
  const [w, h] = [Math.round(dx * 37), Math.round(dx * 20.8)]
  const [x, y] = [w / 2, dx * 3.15]
  const image = frame(w, h)
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const a = ((col - x) / dx + (row - y) / dy) / 2
      const b = ((row - y) / dy - (col - x) / dx) / 2
      const [c, r] = [Math.round(a), Math.round(b)]
      if (Math.min(c, r) < -1 || Math.max(c, r) > 9) continue
      const [u, v] = [Math.abs(a - c) * 2, Math.abs(b - r) * 2]
      const [d, along] = [Math.max(u, v), Math.min(u, v)]
      let light = d > 0.84 && d < 0.92 ? 17 : 8
      if (Math.min(c, r) < 0 || Math.max(c, r) > 8) light = d > 0.92 ? 5 : 16 + ((col * 7 + row * 13) % 23)
      else if (r * 9 + c < rooms) {
        const rail = along < 0.2 ? false : along < 0.28 ? d > 0.72 : d > 0.72 && d < 0.8
        light = rail ? 82 : along < 0.2 || d < 0.72 ? 20 : 6
      }
      image.g[row * w + col] = light
    }
  }
  const reach = Math.ceil(dx * 0.12)
  for (let j = -reach; j <= reach; j++)
    for (let i = -reach; i <= reach; i++) image.point(Math.round(x + 5 * dx) + i, Math.round(y + 3 * dy) + j, 150)
  return { image, x, y }
}

test('a well-filled temple is found at 1080p, 1440p and 4K', () => {
  const match = (image, _, x, y) => ['Atziri', image.g[Math.round(y) * image.w + Math.round(x)] > 140 ? 1 : 0]
  for (const dx of [52, 69.25, 104]) {
    const { image, x, y } = filledTemple(dx, 60)
    const result = locateBoard(image, [], match)
    assert.ok(result, 'not found with tiles of ' + dx)
    assert.ok(Math.hypot(result.x - x, result.y - y) < dx * 0.05)
  }
})

test('the board moves onto Atziri’s portrait when the lines alone are off, and stays put otherwise', () => {
  const image = grid(930, 460, 435, 42, 28, 24)
  const seen = (shift) => (_, __, x, y) => {
    const [px, py] = [435 + 5 * 28 + shift, 42 + 3 * 24]
    return ['Atziri', Math.hypot(x - px, y - py) < 5 ? 0.9 : 0, px, py]
  }
  const still = locateBoard(image, [], seen(0.5))
  assert.ok(Math.abs(still.x - 435) < 0.6)
  assert.ok(Math.abs(locateBoard(image, [], seen(4)).x - still.x - 3.5) < 0.6)
})

test('the entrance ring can anchor the board when the portrait is outside the crop', () => {
  const image = grid(520, 460, 430, 45, 28, 24)
  const [x, y] = [290, 357]
  for (let i = -18; i <= 18; i++) {
    for (let j = -15; j <= 15; j++) {
      if (Math.abs(i / 28) + Math.abs(j / 24) < 0.84) image.point(x + 28 + i, y - 24 + j, 18)
      if (Math.abs(Math.hypot(i / 28, j / 24) - 0.6) < 0.055) image.point(x + i, y + j, 42)
    }
  }
  assert.equal(locateBoard(image, [], portrait), null)
  for (let i = 0; i < 10; i++) {
    image.point(x + 42, y - 24 + i, 75)
    image.point(x + 14, y - 24 - i, 75)
  }
  const result = locateBoard(image, [], portrait)
  assert.ok(result)
  assert.ok(Math.abs(result.x - 430) < 3 && Math.abs(result.y - 45) < 3)
})

test('a clipped tile, dark overlay or icon cannot silently become a new Path', () => {
  const image = frame(120, 120)
  const read = () => readGround(image, 60, 60, 42, 36)
  assert.equal(read(), undefined)
  image.point(79, 76, 20)
  image.point(41, 44, 20)
  assert.equal(read(), null)
  assert.equal(readGround(image, 6, 60, 42, 36), undefined)
  image.g.fill(19)
  assert.equal(read(), undefined)
  image.point(60, 60, 190)
  assert.equal(read(), undefined)
})

test('a blocked northeast edge at E2 excludes the straight route to E1', () => {
  const image = frame(120, 120, 19)
  const read = () => readGround(image, 60, 60, 42, 36)
  for (let i = 1; i <= 9; i++) {
    image.point(80, 60 + i, 75)
    image.point(40, 60 - i, 75)
  }
  assert.equal(read().mask, 15)
  for (let i = -6; i <= 6; i++) image.point(76 + i, 46 + (i * 6) / 7, 70)
  assert.equal(read().mask, 14)
})

test('a bright floor beside an open exit does not close it', () => {
  const exits = (edge) => {
    const image = frame(120, 120, 19)
    for (let i = 1; i <= 9; i++) {
      image.point(80, 60 + i, 75)
      image.point(40, 60 - i, 75)
    }
    for (let i = -6; i <= 6; i++) image.point(76 + i, 46 + (i * 6) / 7, edge)
    return readGround(image, 60, 60, 42, 36).mask
  }
  assert.equal(exits(62), 15)
  assert.equal(exits(70), 14)
})

test('tier labels distinguish separate bars from a V and flag incomplete lettering', () => {
  const image = frame(100, 100, 18)
  const read = () => readTier(image, 20, 40, 70, 60)
  const stroke = (x, slope = 0) => {
    for (let j = 0; j <= 10; j++) image.point(x + slope * j, 54 + j, 135)
  }
  assert.equal(read(), 1)
  stroke(40)
  assert.equal(read(), null)
  stroke(48)
  assert.equal(read(), 2)
  stroke(32)
  assert.equal(read(), 3)
  image.pixels.fill(0)
  stroke(32)
  stroke(40, 0.4)
  stroke(50, -0.4)
  assert.equal(read(), 4)
})

test('small IV and III labels stay distinct when the first scanline loses a stroke', () => {
  const image = frame(100, 100)
  const read = () => readTier(image, 20, 40, 40, 34)
  for (const [offset, left, right] of [
    [0, 32, 37],
    [1, 32, 37],
    [2, 33, 36],
    [3, 33, 36],
    [4, 34, 35],
    [5, 34, 34],
  ]) {
    image.point(28, 48 + offset, 150)
    image.point(left, 48 + offset, 150)
    if (offset) image.point(right, 48 + offset, 150)
  }
  assert.equal(read(), 4)
  image.pixels.fill(0)
  for (let y = 48; y <= 53; y++) {
    image.point(28, y, 150)
    image.point(32, y, 150)
    if (y > 48) image.point(37, y, 150)
  }
  assert.equal(read(), 3)
})

test('a small III missing its left stroke stays unconfirmed', () => {
  const image = frame(100, 100)
  const read = () => readTier(image, 20, 40, 24, 20)
  for (let y = 45; y <= 48; y++) {
    image.point(28, y, 150)
    image.point(30, y, 150)
  }
  assert.equal(read(), null)
  for (let y = 45; y <= 48; y++) image.point(26, y, 150)
  assert.equal(read(), 3)
})

test('a moving highlight beside II only counts as a third bar if it peaks on a scanline', () => {
  const image = frame(100, 100)
  const read = () => readTier(image, 20, 40, 30, 26)
  for (let y = 46; y <= 50; y++) {
    image.point(26, y, 125)
    image.point(29, y, 125)
    image.point(33, y, 80)
    image.point(y % 2 ? 32 : 34, y, 100)
  }
  assert.equal(read(), 2)
  for (let y = 46; y <= 50; y++) image.point(33, y, 125)
  assert.equal(read(), 3)
})

test('the same crop reads consistently across exposure, gamma, tint and saturation changes', () => {
  const filters = [
    (v) => v * 0.7,
    (v) => v * 1.3,
    (v) => v + 10,
    (v) => v * 0.84 + 10,
    (v) => 255 * (v / 255) ** 0.8,
    (v) => 255 * (v / 255) ** 1.2,
    (_, channel, gray) => gray,
    (v, channel, gray) => gray + (v - gray) * 1.7,
    (v, channel) => v * [1.18, 0.93, 0.67][channel],
    (v, channel) => v * [1, 0.64, 0.33][channel],
  ]
  for (const filter of filters) {
    const image = grid(664, 525, 320, -36, 42, 36)
    for (let j = -26; j <= 26; j++) {
      for (let i = -30; i <= 30; i++) {
        if (Math.abs(i / 42) + Math.abs(j / 36) < 0.83) image.point(320 + i, 252 + j, 19)
      }
    }
    for (let i = 1; i <= 9; i++) {
      image.point(340, 252 + i, 75)
      image.point(300, 252 - i, 75)
      image.point(329, 332 + i, 80)
      image.point(334, 332 + i, 80)
    }
    for (let i = -6; i <= 6; i++) image.point(336 + i, 238 + (i * 6) / 7, 70)
    const colors = new Map()
    for (let i = 0; i < image.g.length; i++) {
      const val = image.g[i]
      if (!colors.has(val)) {
        const rgb = val === 7 ? [4, 4, 4] : val === 45 ? [98, 85, 53] : [val + 4, val, val - 5]
        const gray = 0.25 * rgb[0] + 0.6 * rgb[1] + 0.15 * rgb[2]
        colors.set(
          val,
          rgb.map((v, c) => Math.round(filter(v, c, gray))),
        )
      }
      const [r, g, b] = colors.get(val)
      image.g[i] = 0.25 * r + 0.6 * g + 0.15 * b
      image.pixels[4 * i + 1] = g
    }
    const result = locateBoard(image, [], (_, types, x, y) => [
      'Atziri',
      Math.hypot(x - 530, y - 72) < 4 ? 1 : 0,
    ])
    assert.ok(result)
    assert.equal(readGround(image, 320, 180, 42, 36), null)
    assert.equal(readGround(image, 320, 252, 42, 36)?.mask, 14)
    assert.equal(readTier(image, 320, 324, 42, 36), 2)
  }
})

test('green tier numerals mark rooms raised by Quipolatl, and cream or faded ones do not', () => {
  const [w, h] = [100, 100]
  const read = ([red, green, blue]) => {
    const pixels = new Uint8ClampedArray(w * h * 4).fill(18)
    for (const x of [34, 42])
      for (let y = 53; y <= 64; y++) pixels.set([red, green, blue, 255], (y * w + x) * 4)
    return raisedByMedallion({ w, h, pixels }, 20, 40, 70, 60)
  }
  for (const color of [[150, 216, 151], [146, 205, 151], [162, 220, 165], [75, 108, 76]]) assert.equal(read(color), true)
  for (const color of [[172, 180, 121], [164, 174, 123], [193, 206, 144], [190, 204, 160]])
    assert.equal(read(color), false)
  assert.equal(raisedByMedallion({ w, h, pixels: new Uint8ClampedArray(w * h * 4) }, 20, 40, 70, 60), false)
  assert.equal(raisedByMedallion({ w, h, pixels: new Uint8ClampedArray(w * h * 4) }, 95, 95, 70, 60), false)
})

test('a selected three-way Path lights D7, F7 and D9 but leaves F6 dark', () => {
  const { board, select, read } = litTemple([57, 59, 75], 11)
  board[40] = { id: 'synth' }
  board[48] = { id: 'corruption' }
  board[68] = { id: 'thaumaturge' }
  board[77] = { id: 'commander' }
  select(1)
  assert.deepEqual(read(), { 49: dim, 58: green, 67: dim })
})
