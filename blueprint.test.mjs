import test from 'node:test'
import assert from 'node:assert/strict'
import {
  blank,
  buildOrder,
  decodeLayout,
  encodeLayout,
  layoutBoard,
  layoutError,
  openTiles,
  parts,
  putRoom,
  roomsIn,
  takeRoom,
} from './blueprint.mjs'
import { adj, coord, eligible, options, place, reachable, start, tile } from './engine.mjs'

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
function draw(text) {
  return text.trim().split(/\s+/).reduce((cells, entry) => {
    const [cell, id] = entry.split(':')
    const { cells: next, error } = putRoom(cells, at(cell), id)
    assert.equal(error, undefined, entry + ' ' + error)
    return next
  }, blank())
}
const snake = () => draw(`
  D9:golem C9:smithy B9:golem A9:smithy A8:golem A7:smithy A6:golem A5:smithy A4:golem A3:smithy A2:golem
  A1:smithy B1:armoury C1:garrison D1:spymaster E1:garrison F1:armoury G1:garrison H1:spymaster I1:garrison
  I2:armoury I3:garrison I4:spymaster I5:garrison I6:armoury I7:garrison I8:commander I9:garrison H9:commander
  G9:garrison G8:armoury H8:alchemy H7:thaumaturge H6:corruption H5:sacrifice H4:thaumaturge H3:alchemy
  H2:armoury G2:garrison F2:commander E2:garrison D2:commander C2:garrison B2:armoury B3:alchemy
  B4:thaumaturge C4:alchemy D4:thaumaturge E4:alchemy F4:architect
`)
function randomLayout(seed, size) {
  let s = seed
  const random = () => (s = (s * 48271) % 2147483647) / 2147483647
  let cells = blank()
  for (let n = 0; n < size * 3 && roomsIn(cells).length < size; n++) {
    const id = parts[Math.floor(random() * parts.length)]
    const open = [...openTiles(cells, id)]
    if (open.length) cells = putRoom(cells, open[Math.floor(random() * open.length)], id).cells
  }
  return cells
}

test('a layout survives its code, and the code stays short and safe to paste', () => {
  for (const cells of [draw('D9:garrison C9:commander E8:path F8:vault A1:architect'), snake(), randomLayout(5, 40)]) {
    const code = encodeLayout(cells)
    assert.match(code, /^TS1[0-9A-Za-z]+$/)
    assert.ok(code.length <= 61, code.length)
    const [start, end] = [code.slice(0, 30), code.slice(30)]
    for (const text of [
      code,
      '  ' + code + '\n',
      'Try my layout: ' + code + ' it works',
      '> ' + code + '.',
      '(' + code + '), nice',
      '**' + code + '** `x`',
      '_' + code + '_',
      'https://example.com/#' + code,
      start + '\n' + end,
      '> Mine:\r\n> ' + start + '\r\n> ' + end + '\r\n> enjoy',
      start.slice(0, 9) + ' ' + start.slice(9) + ' ' + end + ' thanks all',
      '\u200b' + start + '\u200b' + end + '\u2060',
      'old one TS1abcdef, new one ' + code,
      'TS1 code: ' + code,
    ])
      assert.deepEqual(decodeLayout(text).cells, cells, text)
  }
})

test('broken, foreign or oversized codes are refused with a reason', () => {
  const code = encodeLayout(snake())
  for (const text of [
    '',
    null,
    undefined,
    42,
    'hello',
    'TS2' + code.slice(3),
    code.slice(0, -1),
    code + 'z',
    code.slice(0, 20) + (code[20] === 'a' ? 'b' : 'a') + code.slice(21),
    'TS1' + 'z'.repeat(58),
    'TS1' + 'z'.repeat(100000),
    '<img src=x onerror=alert(1)>',
    encodeLayout(blank()),
  ]) {
    const result = decodeLayout(text)
    assert.equal(result.cells, undefined, String(text).slice(0, 40))
    assert.ok(result.error.length > 10)
  }
})

test('a typo is recognized as a typo and never turns into another layout', () => {
  const letters = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  let tried = 0
  let missed = 0
  for (const cells of [snake(), randomLayout(11, 9), randomLayout(23, 30)]) {
    const code = encodeLayout(cells)
    const damaged = [...code].slice(3).flatMap((letter, n) => {
      const i = n + 3
      const next = letters[(letters.indexOf(letter) + 1 + n) % 62]
      return [
        code.slice(0, i) + next + code.slice(i + 1),
        code.slice(0, i) + code.slice(i + 1),
        code.slice(0, i),
        code.slice(0, i) + code.slice(i, i + 2).split('').reverse().join('') + code.slice(i + 2),
      ]
    })
    for (const text of damaged.filter((t) => t !== code)) {
      tried++
      const { cells: accepted, error } = decodeLayout(text)
      assert.equal(accepted, undefined, text)
      if (/can’t be built/.test(error)) missed++
    }
  }
  assert.ok(tried > 500)
  assert.ok(missed <= 2, missed + ' of ' + tried + ' typos were blamed on the layout')
})

test('a code for a temple that cannot exist is refused', () => {
  const island = blank()
  island[0] = 'garrison'
  const pair = blank()
  pair[75] = 'garrison'
  pair[74] = 'vault'
  const chambers = blank()
  chambers[75] = chambers[77] = 'sacrifice'
  const bosses = blank()
  bosses[75] = 'garrison'
  bosses[0] = bosses[8] = 'architect'
  for (const cells of [island, pair, chambers, bosses]) assert.ok(decodeLayout(encodeLayout(cells)).error)
})

test('the full Snake can be drawn tile by tile and comes with a legal building order', () => {
  const cells = snake()
  const order = buildOrder(cells)
  assert.equal(order.length, 49)
  const drawn = order.reduce((next, i) => putRoom(next, i, cells[i]).cells, putRoom(blank(), 32, 'architect').cells)
  assert.deepEqual(drawn, cells)
})

test('every offered tile can really be placed in game, alone or beside a temporary Path', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const cells = randomLayout(seed * 977, 6 + seed)
    const board = layoutBoard(cells.map((id) => (id === 'architect' ? null : id)))
    const active = reachable(board)
    const near = options(board, active)
    for (const id of parts.filter((p) => p !== 'architect')) {
      const open = openTiles(cells, id)
      for (let i = 0; i < 81; i++) {
        if (board[i] || cells[i] || !near.has(i)) {
          assert.equal(open.has(i), false)
          continue
        }
        const direct = eligible(board, i, tile(id), near.get(i), active)
        const joined = direct && reachable(place(board, i, tile(id))).has(i)
        if (joined) assert.ok(open.has(i), id + ' at ' + coord(i))
        if (!open.has(i) || direct) continue
        assert.ok(
          adj[i].some((j) => {
            if (board[j] || cells[j]) return false
            const helped = board.slice()
            helped[j] = tile('path')
            return eligible(helped, i, tile(id), [...near.get(i), j], active)
          }),
          id + ' needs a Path at ' + coord(i),
        )
      }
    }
  }
})

function roadTo(board, i) {
  const from = new Map()
  const active = reachable(board)
  const queue = [...active].filter((j) => board[j].id === 'path')
  for (const j of queue)
    for (const k of adj[j]) {
      if (k === i || board[k] || from.has(k)) continue
      from.set(k, j)
      queue.push(k)
    }
  return adj[i]
    .filter((j) => from.has(j))
    .map((j) => {
      const road = []
      for (let k = j; from.has(k); k = from.get(k)) road.unshift(k)
      return road
    })
}
function play(board, i, card) {
  const active = reachable(board)
  const near = options(board, active).get(i)
  return near && eligible(board, i, card, near, active) ? place(board, i, card) : null
}
function buildInGame(cells) {
  let board = start()
  for (const i of buildOrder(cells)) {
    const placed = [null, ...roadTo(board, i)].reduce((done, road) => {
      if (done) return done
      const paved = (road ?? []).reduce((b, k) => b && play(b, k, tile('path')), board)
      const next = paved && play(paved, i, tile(cells[i]))
      return next && next.map((c, k) => (road?.includes(k) ? null : c))
    }, null)
    assert.ok(placed, tile(cells[i]).id + ' cannot be placed at ' + coord(i))
    const active = reachable(placed)
    placed.forEach((c, k) => assert.ok(!c || active.has(k), coord(k) + ' is cut off'))
    board = placed
  }
  return board
}

test('every layout the builder accepts can be built in game, one legal move at a time', () => {
  const tricky = [
    'E8:path F8:path F7:path E7:path F9:path',
    'D9:alchemy D8:thaumaturge F9:alchemy F8:thaumaturge',
    'F9:garrison F8:path F7:generator',
  ]
  const layouts = tricky.map((text) => draw(text))
  layouts[0] = putRoom(takeRoom(layouts[0], at('E8')).cells, at('E8'), 'garrison').cells
  for (let seed = 1; seed <= 120; seed++) layouts.push(randomLayout(seed * 613, 5 + (seed % 40)))
  for (let cells of layouts) {
    for (const i of [67, 75, 77]) if (!cells[i] && !cells.includes('architect')) cells = putRoom(cells, i, 'architect').cells
    assert.deepEqual(decodeLayout(encodeLayout(cells)).cells, cells)
    const built = buildInGame(cells)
    for (const i of roomsIn(cells)) assert.equal(built[i].id.replace(/legion|transcendent/, 'garrison'), cells[i])
  }
})

test('random editing never leaves a layout that is cut off or impossible to build', () => {
  for (let seed = 1; seed <= 12; seed++) {
    let s = seed * 7919
    const random = () => (s = (s * 48271) % 2147483647) / 2147483647
    let cells = blank()
    for (let n = 0; n < 70; n++) {
      const id = parts[Math.floor(random() * parts.length)]
      if (random() < 0.25) cells = takeRoom(cells, Math.floor(random() * 81)).cells
      else cells = putRoom(cells, Math.floor(random() * 81), id).cells ?? cells
      const open = [...openTiles(cells, id)]
      if (open.length) cells = putRoom(cells, open[Math.floor(random() * open.length)], id).cells
      const active = reachable(layoutBoard(cells.map((c) => (c === 'architect' ? null : c))))
      assert.ok(roomsIn(cells).every((i) => active.has(i)))
      assert.equal(cells[76], 'path')
    }
    assert.equal(layoutError(cells), null)
    if (roomsIn(cells).length) assert.deepEqual(decodeLayout(encodeLayout(cells)).cells, cells)
  }
})

test('taking out a middle room also drops what it was holding up', () => {
  const cells = draw('D9:garrison C9:armoury B9:smithy A9:golem')
  const { cells: next, dropped } = takeRoom(cells, at('C9'))
  assert.deepEqual(dropped.map(coord).sort(), ['A9', 'B9'])
  assert.deepEqual(roomsIn(next).map(coord), ['D9'])
  assert.equal(putRoom(cells, at('B9'), 'vault').cells, undefined)
  const refusals = {
    golem: 'Golem Works doesn’t connect to Garrison. It goes beside a Path or Smithy.',
    vault: 'Treasure Vault doesn’t connect to Garrison. It goes beside a Path.',
    generator: 'Generator doesn’t connect to Garrison. It goes beside a Path.',
    thaumaturge:
      'Thaumaturge doesn’t connect to Garrison. It goes beside a Path, Alchemy Lab, Corruption Chamber, Sacrificial Chamber or Generator.',
  }
  for (const [id, reason] of Object.entries(refusals))
    assert.equal(putRoom(draw('D9:garrison'), at('C9'), id).error, reason)
  const between = draw('E8:path D8:commander D9:path C9:spymaster')
  assert.match(putRoom(between, at('C8'), 'garrison').error, /only fits at C8 before its neighbors/)
  const inTime = draw('E8:path D9:path C9:spymaster C8:garrison D8:commander')
  assert.equal(putRoom(inTime, at('C8'), 'garrison').error, undefined)
  assert.match(putRoom(draw('E8:path D8:sacrifice'), at('F8'), 'sacrifice').error, /only have one/)
  assert.equal(putRoom(cells, at('E9'), 'garrison').cells, undefined)
})
