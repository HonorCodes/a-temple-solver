import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { glyph, medal } from './icons.mjs'
import { rooms } from './rooms.mjs'
import {
  direction,
  pathName,
  tile,
  start,
  coord,
  adj,
  totals,
  reachable,
  place,
  solve,
  future,
} from './engine.mjs'
import { demo, initial, restore, medallions } from './state.mjs'

test('the board never wraps across a row boundary', () => {
  assert.equal(coord(76), 'E9')
  assert.deepEqual(adj[8], [17, 7])
  assert.deepEqual(adj[9], [0, 10, 18])
})
test('a fixed exit must point at a Path to be placed', () => {
  const b = start()
  const { moves } = solve(b, [tile('path', 1, 5)], [])
  assert.equal(moves.length, 1)
  assert.equal(moves[0].i, 67)
  const sideways = solve(b, [tile('path', 1, 10)], [])
  assert.ok([75, 77].includes(sideways.moves[0].i))
})
test('the solver can skip all cards without using a medallion', () => {
  const b = start()
  b[76].mask = 5
  b[67] = tile('architect')
  const p = solve(b, [tile('generator')], ['upgrade', 'lock'])
  assert.deepEqual(p.skipped, [0])
  assert.deepEqual(p.spend, [])
  assert.deepEqual(p.board, b)
})
test('a path can unlock the only legal Generator spot in the same turn', () => {
  const b = start()
  b[76].mask = 6
  b[77] = tile('path', 1, 12)
  const p = solve(b, [tile('generator'), tile('path', 1, 10)], [])
  assert.deepEqual(
    p.moves.map((m) => m.index),
    [1, 0],
  )
  assert.equal(Math.abs(p.moves[0].i - p.moves[1].i), 1)
})
test('Spymaster and Armoury convert a Garrison to Legion III', () => {
  const b = start()
  b[67] = tile('garrison')
  b[66] = tile('armoury')
  const next = place(b, 68, tile('spymaster'))
  assert.equal(next[67].id, 'legion')
  assert.equal(next[67].t, 3)
  assert.equal(b[67].id, 'garrison')
  assert.ok(Math.abs(totals(next).rare - 37.8) < 1e-8)
})
test('a fourth equal bonus contributes 90 percent and isolated rooms do not contribute', () => {
  const b = start()
  for (const i of [67, 58, 49, 40]) {
    b[i] = tile('path')
    b[i - 1] = tile('garrison')
  }
  b[0] = tile('garrison', 4)
  assert.equal(totals(b).packs, 31.2)
  assert.equal(reachable(b).size, 9)
})
test('medallions respect the tier cap and protect individual rooms', () => {
  const b = start()
  b[67] = tile('legion', 3)
  b[75] = tile('commander', 2)
  const p = solve(b, [], ['upgrade', 'lock', 'lock', 'lock'])
  assert.equal(p.board[75].t, 3)
  assert.equal(p.board[67].t, 3)
  assert.equal(p.board.filter((c) => c?.locked).length, 2)
  assert.equal(p.spend.length, 3)
  assert.equal(b[75].t, 2)
})
test('Uromoti adds only its named card', () => {
  const p = solve(start(), [], ['add:vault'])
  assert.equal(p.moves.length, 1)
  assert.equal(p.board[p.moves[0].i].id, 'vault')
  assert.equal(p.spend[0].n, 0)
})
test('a turn spends every card at most once and never overwrites a tile', () => {
  const { board, hand, inventory } = demo()
  const { moves, skipped, board: result } = solve(board, hand, inventory)
  assert.deepEqual([...moves.map((m) => m.index), ...skipped].sort(), [0, 1, 2, 3, 4, 5])
  assert.equal(new Set(moves.map((m) => m.i)).size, moves.length)
  assert.ok(moves.length && skipped.length)
  for (const { i } of moves) {
    assert.equal(board[i], null)
    assert.ok(reachable(result).has(i))
  }
})
test('future route is connected and does not change the committed board', () => {
  const b = start()
  const f = future(b)
  assert.ok(f.steps.length >= 40)
  assert.equal(reachable(f.board).size, f.steps.length + 1)
  assert.deepEqual(b, start())
})
test('local save rejects invalid room IDs, tiers and inventory', () => {
  const s = initial()
  const load = () => restore(JSON.stringify(s))
  assert.equal(load().board[76].id, 'path')
  s.board[0] = tile('__proto__')
  assert.throws(load)
  s.board[0] = tile('armoury', 9)
  assert.throws(load)
  s.board[0] = null
  s.inventory = ['add:<script>']
  assert.throws(load)
})
test('reopening a turn keeps Path exits, room tiers and unspent medallions', () => {
  const board = Array(81).fill(null)
  board[76] = { id: 'path', mask: 5, t: 1 }
  board[67] = { id: 'legion', mask: 15, t: 3, locked: true }
  const hand = [{ id: 'path', mask: 12, t: 1 }]
  const inventory = ['upgrade', 'add:armoury']
  const turn = restore(JSON.stringify({ board, hand, inventory, turn: 4, phase: 'plan' }))
  assert.equal(turn.turn, 4)
  assert.equal(turn.phase, 'plan')
  assert.equal(turn.board[76].mask, 5)
  assert.deepEqual(turn.board[67], board[67])
  assert.equal(turn.hand[0].mask, 12)
  assert.deepEqual(turn.inventory, inventory)
})

test('a chain can pass through an Architect or Royal Access Chamber', () => {
  for (const id of ['architect', 'access']) {
    const b = start()
    b[67] = tile(id)
    b[58] = tile('garrison')
    assert.equal(totals(b).packs, 8)
    b[67] = tile('vault')
    assert.equal(reachable(b).has(58), false)
  }
})

test('Path masks line up with the four diagonal neighbors of E8', () => {
  assert.equal(direction(67, 58), 1)
  assert.equal(direction(67, 68), 2)
  assert.equal(direction(67, 76), 4)
  assert.equal(direction(67, 66), 8)
  assert.equal(pathName(5), 'northeast, southwest')
  assert.equal(pathName(10), 'southeast, northwest')
  assert.equal(pathName(12), 'southwest, northwest')
})

test('every room, boss and medallion image resolves to a distinct local WebP', () => {
  const roomIcons = [...Object.keys(rooms), 'atziri'].filter((k) => k !== 'path').map((k) => glyph(k))
  const icons = [...roomIcons, ...Object.keys(medallions).map(medal)]
  assert.equal(new Set(icons).size, 29)
  for (const icon of icons) {
    const src = icon.match(/src="(\.\/assets\/\w+\.webp)"/)[1]
    const file = readFileSync(new URL(src, import.meta.url))
    assert.equal(file.toString('ascii', 0, 4), 'RIFF')
    assert.equal(file.toString('ascii', 8, 12), 'WEBP')
    assert.equal(file.readUInt32LE(4) + 8, file.length)
  }
  assert.match(glyph('garrison'), /IconGarrison\.webp/)
  assert.match(glyph('spymaster'), /IconViperSpymaster\.webp/)
  assert.match(medal('add:armoury'), /MedallionBonusRoom\.webp/)
})
