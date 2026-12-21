import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { glyph, medal } from './icons.mjs'
import { rooms } from './rooms.mjs'
import {
  defaultFarm,
  forecast,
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
import { demo, initial, restore, medallions, editTile } from './state.mjs'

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

test('Efficient opens space with a single Path when Optimal would pass', () => {
  const board = start()
  const hand = [5, 10, 3, 6, 12, 9].map((mask) => tile('path', 1, mask))
  const strict = solve(board, hand, [], 'optimal')
  assert.equal(strict.moves.length, 0)
  assert.deepEqual(strict.skipped, [0, 1, 2, 3, 4, 5])
  const result = solve(board, hand, [], 'efficient')
  assert.equal(result.extension, 'space')
  assert.equal(result.moves.length, 1)
  const { i, index } = result.moves[0]
  assert.ok([67, 75, 77].includes(i))
  assert.ok(hand[index].mask & direction(i, 76))
  assert.equal(result.skipped.length, 5)
  assert.deepEqual(board, start())
})

test('a small bonus can break a sequence of skipped hands without spending a stored room', () => {
  const board = start()
  board[67] = tile('vault')
  for (const id of ['smithy', 'surgeon', 'golem']) {
    const hand = [tile(id)]
    assert.equal(solve(board, hand, [], 'optimal').moves.length, 0)
    const result = solve(board, hand, [], 'efficient')
    assert.equal(result.extension, 'bonus')
    assert.deepEqual(
      result.moves.map((m) => m.index),
      [0],
    )
    assert.ok([75, 77].includes(result.moves[0].i))
  }
  const saved = solve(board, [tile('reward')], ['add:smithy'], 'efficient')
  assert.deepEqual(saved.moves, [])
  assert.deepEqual(saved.spend, [])
})

test('Efficient will not close a loop to fill the last gap or overwrite a full grid', () => {
  const board = Array.from({ length: 81 }, () => tile('path'))
  for (const gap of [67, null]) {
    const b = board.slice()
    if (gap !== null) b[gap] = null
    const result = solve(b, [tile('path'), tile('smithy')], [], 'efficient')
    assert.deepEqual(result.moves, [])
    assert.deepEqual(result.board, b)
  }
})

test('both strategies agree on a valuable move and respect blocked exits', () => {
  const b = start()
  b[76].mask = 5
  b[67] = tile('architect')
  for (const mode of ['efficient', 'optimal']) {
    assert.deepEqual(solve(b, [tile('generator')], [], mode).moves, [])
    const result = solve(b, [tile('garrison')], [], mode)
    assert.equal(result.moves.length, 1)
    assert.equal(result.extension, undefined)
    assert.equal(totals(result.board).packs, 8)
  }
})

test('after a run the Architect can move, rooms can disappear and new Paths can reconnect the chain', () => {
  const board = start()
  board[67] = tile('architect')
  board[58] = tile('garrison', 3)
  const moved = editTile(board, 8, tile('architect'))
  assert.equal(moved[67], null)
  assert.equal(moved[8].id, 'architect')
  assert.equal(board[67].id, 'architect')
  assert.equal(reachable(moved).has(58), false)
  const connected = editTile(moved, 67, tile('path', 1, 5))
  assert.equal(totals(connected).packs, 16)
  const changed = editTile(connected, 58, tile('path', 1, 12))
  assert.equal(totals(changed).packs, undefined)
  const lost = editTile(changed, 58, null)
  assert.equal(lost.length, 81)
  assert.deepEqual([...reachable(lost)], [76, 67])
  assert.equal(lost[8].id, 'architect')
})

test('strategy survives reload and earlier saves still open', () => {
  const s = initial()
  assert.equal(s.strategy, 'efficient')
  s.strategy = 'optimal'
  assert.equal(restore(JSON.stringify(s)).strategy, 'optimal')
  delete s.strategy
  assert.equal(restore(JSON.stringify(s)).strategy, 'efficient')
  s.phase = 'review'
  assert.equal(restore(JSON.stringify(s)).strategy, 'optimal')
})

test('Efficient can bridge a missing Path after a run', () => {
  const board = start()
  board[67] = tile('vault')
  board[74] = tile('smithy')
  const result = solve(board, [tile('path', 1, 10)], [], 'efficient')
  assert.equal(result.extension, 'reconnect')
  assert.deepEqual(result.moves, [{ index: 0, i: 75 }])
  assert.equal(reachable(result.board).has(74), true)
})

test('a blocked hand is different from a deliberate skip', () => {
  const board = start()
  board[67] = tile('vault')
  board[76].mask = 5
  assert.equal(solve(board, [tile('generator')], [], 'optimal').noPlacement, true)
  assert.equal(solve(board, [tile('smithy')], [], 'optimal').noPlacement, false)
})

test('a bridge may connect separate groups but cannot loop through an isolated group', () => {
  const b = start()
  for (const i of [66, 57, 58]) b[i] = tile('path')
  b[77] = tile('architect')
  const hand = [tile('path', 1, 5)]
  assert.deepEqual(solve(b, hand, [], 'efficient').moves, [])
  b[57] = null
  const result = solve(b, hand, [], 'efficient')
  assert.deepEqual(result.moves, [{ index: 0, i: 67 }])
  assert.equal(result.extension, 'reconnect')
  assert.equal(reachable(result.board).size, 5)
})

test('only connected bonus rooms advance the target and whole runs cost six crystals', () => {
  const board = start()
  board[67] = tile('garrison')
  board[58] = tile('architect')
  board[0] = tile('vault')
  const farm = { target: 6, crystals: 5, pace: 2 }
  assert.deepEqual(forecast(board, farm), { count: 1, runs: 3, maps: 4, rebuild: 0 })
  assert.deepEqual(forecast(board, { ...farm, target: 1 }), { count: 1, runs: 0, maps: 0, rebuild: 0 })
  assert.equal(forecast(board, { ...farm, target: 80 }).rebuild, 1)
  assert.equal(forecast(board, { ...farm, target: 22, pace: 0.7 }).runs, 30)
})

test('the cost of waiting can make a marginal placement worthwhile', () => {
  const board = start()
  board[67] = tile('vault')
  const hand = [tile('armoury')]
  const plan = (farm) => solve(board, hand, [], 'optimal', { ...defaultFarm, ...farm })
  assert.deepEqual(plan({}).skipped, [0])
  assert.equal(plan({ crystals: 1 }).moves.length, 1)
  assert.equal(plan({ pace: 0.5 }).moves.length, 1)
  assert.deepEqual(plan({ crystals: 1, target: 1 }).skipped, [0])
})

test('a hand can spend some room medallions and save others', () => {
  const { board, hand } = demo()
  const inventory = ['add:alchemy', 'add:thaumaturge', 'add:corruption', 'add:armoury']
  const plan = solve(board, hand, inventory)
  assert.ok(plan.spend.length > 0 && plan.spend.length < inventory.length)
  for (const { n, i } of plan.spend) {
    const move = plan.moves.find((m) => m.i === i)
    assert.equal(plan.cards[move.index].id, inventory[n].slice(4))
  }
})

test('settings survive reload and older or invalid settings preserve the temple', () => {
  const state = demo()
  const read = (farm) => restore(JSON.stringify({ ...state, farm }))
  const custom = { target: 37, pace: 0.5, crystals: 4.2 }
  assert.deepEqual(read(custom).farm, custom)
  for (const farm of [
    undefined,
    null,
    { ...custom, target: 81 },
    { ...custom, pace: 0 },
    { ...custom, crystals: '4' },
    { ...custom, pace: 0.51 },
  ]) {
    const saved = read(farm)
    assert.deepEqual(saved.farm, defaultFarm)
    assert.deepEqual(
      saved.hand,
      state.hand.map((c) => ({ ...c, locked: false })),
    )
    assert.deepEqual(
      saved.board.map((c) => c?.id),
      state.board.map((c) => c?.id),
    )
  }
})
