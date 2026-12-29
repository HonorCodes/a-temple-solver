import test from 'node:test'
import assert from 'node:assert/strict'
import { eligible, options, place, reachable, royalAtRisk, start, tile } from './engine.mjs'
import { bossRoute, calculatePlan, doorsNeed, rushPlan } from './rush.mjs'
import { initial } from './state.mjs'

function approach() {
  const board = start()
  for (let i = 67; i >= 22; i -= 9) board[i] = tile('path')
  board[4] = tile('access')
  return board
}

function checkMoves(board, plan) {
  const seen = new Set()
  for (const { i, index } of plan.moves) {
    assert.ok(!seen.has(index))
    seen.add(index)
    const card = plan.cards[index]
    const near = options(board, reachable(board)).get(i)
    assert.ok(near && eligible(board, i, card, near))
    board = place(board, i, card)
    assert.equal(royalAtRisk(board), false)
  }
  assert.deepEqual(plan.board, board)
  assert.deepEqual(plan.route, bossRoute(board))
}

test('an equally short Architect route collects Kishara’s Vault or a Lineage gem', () => {
  for (const id of ['reward', 'gems']) {
    const board = start()
    board[66] = tile('architect')
    board[58] = tile(id)
    const plan = rushPlan(board, [tile('smithy')], [])
    assert.deepEqual(plan.moves, [{ index: 0, i: 67 }])
    assert.equal(plan.route.ready, true)
    assert.ok(reachable(plan.board).has(58))
    checkMoves(board, plan)
  }
})

test('the same Atziri route favors chest rarity over XP regardless of hand order', () => {
  for (const hand of [
    [tile('synth'), tile('smithy')],
    [tile('smithy'), tile('synth')],
  ]) {
    const board = approach()
    const plan = calculatePlan({ board, hand, rush: true, inventory: [], atlasReady: true })
    assert.equal(plan.route.ready, true)
    assert.equal(plan.board[13].id, 'smithy')
    assert.equal(plan.moves.filter((m) => !m.side).length, 1)
    checkMoves(board, plan)
  }
})

test('a single Path picks up currency on either side of an equally short Atziri route', () => {
  for (const [vault, gap] of [
    [58, 67],
    [78, 77],
  ]) {
    const board = start()
    for (const i of [75, 74, 73, 64, 55, 46, 37, 28, 19, 10, 1, 2, 3, 4]) board[i] = tile('path')
    board[68] = tile('access')
    board[65] = tile('commander')
    board[vault] = tile('reward')
    const plan = rushPlan(board, [tile('path')], [])
    assert.deepEqual(plan.moves, [{ index: 0, i: gap }])
    assert.ok(reachable(plan.board).has(vault))
    assert.ok(plan.route.ready)
    checkMoves(board, plan)
  }
})

test('a spare card can bring a nearby currency chest into the same Atziri run', () => {
  const board = approach()
  board[74] = tile('reward')
  const direct = rushPlan(board, [tile('smithy')], [])
  const hand = [tile('synth'), tile('smithy'), tile('garrison')]
  const plan = rushPlan(board, hand, ['reroll', 'add:smithy'])
  assert.equal(plan.moves.length, 2)
  assert.equal(plan.moves[0].i, 13)
  assert.equal(plan.moves[1].i, 75)
  assert.equal(plan.route.ready, true)
  assert.equal(plan.route.cost, direct.route.cost)
  assert.deepEqual(plan.spend, [])
  assert.equal(plan.reroll, false)
  assert.ok(reachable(plan.board).has(74))
  checkMoves(board, plan)
})

test('a ready Rush can collect a chosen reward with one card but skips an unwanted vault or distant detour', () => {
  const board = approach()
  board[13] = tile('path')
  board[50] = tile('commander')
  board[74] = tile('uniques')
  board[73] = tile('path')
  board[72] = tile('reward')
  const hand = [tile('armoury'), tile('garrison')]
  assert.deepEqual(rushPlan(board, hand, []).moves, [])
  board[74] = { ...tile('uniques'), wanted: true }
  const wanted = rushPlan(board, hand, [])
  assert.equal(wanted.moves.length, 1)
  assert.equal(wanted.moves[0].i, 75)
  assert.equal(wanted.route.ready, true)
  checkMoves(board, wanted)
})

test('a ready Rush can buff accessible chests without spending a stored card or filling unrelated slots', () => {
  const board = approach()
  board[13] = tile('path')
  board[50] = tile('commander')
  const hand = [tile('synth'), tile('smithy'), tile('sacrifice')]
  assert.deepEqual(rushPlan(board, hand, []).moves, [])
  board[75] = tile('reward')
  const staged = rushPlan(board, [tile('synth')], ['add:smithy'])
  assert.deepEqual(staged.moves, [])
  assert.deepEqual(staged.spend, [])
  const buff = rushPlan(board, hand, [])
  assert.equal(buff.moves.length, 1)
  assert.ok(['smithy', 'sacrifice'].includes(hand[buff.moves[0].index].id))
  assert.equal(buff.route.ready, true)
  checkMoves(board, buff)
})

test('Rush takes only one nearby reward and prefers a currency vault over a random gem', () => {
  const board = approach()
  board[13] = tile('path')
  board[74] = tile('reward')
  board[78] = tile('gems')
  const plan = rushPlan(board, [tile('garrison'), tile('vault')], [])
  assert.equal(plan.moves.length, 1)
  assert.equal(plan.moves[0].i, 75)
  assert.ok(reachable(plan.board).has(74))
  assert.ok(!reachable(plan.board).has(78))
  checkMoves(board, plan)
})

test('the only card that can advance the boss route stays available for the boss', () => {
  const board = approach()
  board[74] = tile('reward')
  const plan = rushPlan(board, [tile('smithy')], ['add:garrison'])
  assert.deepEqual(plan.moves, [{ index: 0, i: 13 }])
  assert.deepEqual(plan.spend, [])
  assert.equal(reachable(plan.board).has(74), false)
  checkMoves(board, plan)
})

test('a side reward never takes a redraw or exposes Royal Access before E1', () => {
  const board = start()
  board[67] = tile('armoury')
  board[49] = tile('architect')
  board[74] = tile('reward')
  const hand = [tile('path', 1, 10)]
  const redraw = rushPlan(board, hand, ['reroll'])
  assert.equal(redraw.reroll, true)
  assert.deepEqual(redraw.skipped, [0])
  assert.deepEqual(redraw.moves, [])
  const spare = rushPlan(board, hand, [])
  assert.deepEqual(spare.moves, [{ index: 0, i: 75 }])
  assert.equal(spare.route.gaps.length, 1)
  checkMoves(board, spare)
  board[73] = tile('access')
  const unsafe = rushPlan(board, hand, [])
  assert.ok(!reachable(unsafe.board).has(73))
  assert.ok(!reachable(unsafe.board).has(74))
  checkMoves(board, unsafe)
})

test('Rush keeps both draws when preparing a side route would rule out an E2 and E1 finish', () => {
  const board = approach()
  board[4] = null
  board[12] = tile('access')
  for (const other of [tile('garrison'), tile('path', 1, 10)]) {
    const hand = [tile('path', 1, 10), other]
    const plan = rushPlan(board, hand, ['reroll'])
    assert.equal(plan.reroll, true)
    assert.deepEqual(plan.skipped, [0, 1])
    assert.deepEqual(plan.moves, [])
    const fallback = rushPlan(board, hand, ['reroll'], 3, { skipReroll: true })
    assert.deepEqual(fallback.moves.map((m) => m.i), [23])
    assert.deepEqual(fallback.moves, rushPlan(board, hand, []).moves)
  }
  board[50] = tile('commander')
  const finish = rushPlan(board, [tile('path'), tile('path')], ['reroll'])
  assert.equal(finish.route.ready, true)
  assert.equal(finish.reroll, false)
})

test('Rush puts a room on a Paths-only route so the ritual can be completed', () => {
  const board = start()
  for (let i = 67; i >= 22; i -= 9) board[i] = tile('path')
  board[3] = tile('access')
  const hand = ['path', 'path', 'garrison', 'smithy', 'commander'].map((id) => tile(id))
  const plan = rushPlan(board, hand, ['add:smithy'])
  assert.equal(plan.route.ready, true)
  assert.equal(plan.moves.length, 2)
  assert.deepEqual(plan.spend, [])
  assert.equal(doorsNeed(plan.board), 0)
  checkMoves(board, plan)

  const stored = rushPlan(board, hand.slice(0, 2), ['add:smithy'])
  assert.equal(stored.route.ready, true)
  assert.equal(stored.spend.length, 1)
  assert.equal(doorsNeed(stored.board), 0)
})

test('Rush keeps Royal Access apart while there is no room to complete, then finishes with the next one', () => {
  const board = start()
  for (let i = 67; i >= 22; i -= 9) board[i] = tile('path')
  for (const access of [12, 3]) {
    const layout = board.slice()
    layout[access] = tile('access')
    const held = rushPlan(layout, [tile('path'), tile('path'), tile('path')], [])
    assert.equal(held.route.ready, false)
    assert.equal(reachable(held.board).has(access), false)
    checkMoves(layout, held)
    const next = rushPlan(held.board, [tile('path'), tile('vault'), tile('path')], [])
    assert.equal(next.route.ready, true)
    assert.equal(doorsNeed(next.board), 0)
    assert.equal(royalAtRisk(next.board), false)
  }
})

test('a route that is already open gains a side room, or stays as it is when no room is left', () => {
  const board = start()
  for (let i = 67; i >= 4; i -= 9) board[i] = tile('path')
  board[3] = tile('access')
  const helped = rushPlan(board, [tile('smithy'), tile('path')], [])
  assert.equal(helped.moves.length, 1)
  assert.equal(doorsNeed(helped.board), 0)
  const rescued = board.slice()
  rescued[4] = rescued[13] = null
  rescued[12] = tile('path')
  rescued[21] = tile('path')
  const rescue = rushPlan(rescued, [tile('path'), tile('path'), tile('armoury')], [])
  assert.equal(rescue.route.ready, true)
  assert.equal(doorsNeed(rescue.board), 0)
  const stuck = rushPlan(board, [tile('path')], [])
  assert.equal(stuck.route.ready, true)
  assert.ok(doorsNeed(stuck.board) > 0)
})

const cellAt = (name) => 'ABCDEFGHI'.indexOf(name[0]) + 9 * (Number(name[1]) - 1)

function temple(layout) {
  const board = start()
  for (const entry of layout.trim().split(/\s+/)) {
    const [cells, id, value] = entry.split(':')
    const [first, last = first] = cells.split('-').map(cellAt)
    for (let i = first; i <= last; i += 9)
      board[i] = id === 'path' ? tile(id, 1, Number(value ?? 15)) : tile(id, Number(value ?? 1))
  }
  return board
}

test('both boss doors stay shut until enough rooms in front of them are complete', () => {
  for (const [layout, need] of [
    ['E3-E8:path E2:architect', 0],
    ['E3-E8:path E2:architect D2:garrison', 1],
    ['E3-E8:path E2:architect F8:commander', 0],
    ['E1-E8:path D1:access', 1],
    ['E1-E8:path D1:access F8:commander', 0],
    ['E1-E8:path D1:access F8:commander D8:reward', 0],
    ['E1-E8:path D1:access D8:reward', 1],
    ['E1-E8:path D1:access C1:garrison F8:commander', 1],
    ['E3-E8:path E2:architect D2:garrison C2:commander B2:garrison F8:smithy', 2],
    ['E3-E8:path E2:architect D2:garrison C2:commander D3:path F8:smithy', 0],
    ['E3-E8:path H1:architect A1:access C5:garrison', 0],
  ])
    assert.equal(doorsNeed(temple(layout)), need, layout)
})

const lockedOut = `E3-E8:path E2:architect D1:smithy D2:armoury:2 E1:armoury:2 D4:path:10 F5:path G5:access
  A3:tablets H1:tablets H3:reward`

test('a road blocked by both doors opens once a Path reaches the rooms behind the Architect', () => {
  const board = temple(lockedOut)
  assert.equal(doorsNeed(board), 5)
  const plan = rushPlan(board, [tile('path'), tile('path')], [])
  assert.equal(doorsNeed(plan.board), 0)
  assert.equal(plan.moves.length, 1)
  assert.equal(plan.route.ready, true)
  checkMoves(board, plan)
})

test('a connected Royal Access gets the cards that open its door before anything else', () => {
  for (const [layout, masks] of [
    ['E1-E8:path D3:garrison F3:armoury F7:architect G7:armoury G8:access', [13, 9, 6]],
    ['E1-E8:path C1:reward F5:access G7:garrison F8:vault G8:architect', [5, 15]],
  ]) {
    const board = temple(layout)
    assert.ok(doorsNeed(board) > 0)
    const plan = rushPlan(board, masks.map((mask) => tile('path', 1, mask)), [])
    assert.equal(doorsNeed(plan.board), 0, layout)
    checkMoves(board, plan)
  }
})

test('Puhuarte redraws spare Paths when only a room can save a connected Royal Access', () => {
  const board = temple('E1-E8:path D1:access')
  const hand = [tile('path'), tile('path')]
  assert.equal(rushPlan(board, hand, ['reroll']).reroll, true)
  assert.equal(rushPlan(board, hand, ['reroll'], 3, { skipReroll: true }).reroll, false)
  assert.equal(rushPlan(board, [...hand, tile('garrison')], ['reroll']).reroll, false)
  assert.equal(rushPlan(temple(lockedOut), [tile('path', 1, 3)], ['reroll']).reroll, false)
  assert.equal(rushPlan(temple(lockedOut), [tile('path', 1, 9)], ['reroll']).reroll, true)
})

test('Rush never opens Royal Access while both doors would stay shut', () => {
  const before = temple(lockedOut)
  before[41] = null
  const held = rushPlan(before, [tile('path', 1, 10)], [])
  assert.equal(reachable(held.board).has(42), false)
  const rooms = ['garrison', 'smithy', 'golem', 'vault', 'armoury'].map((id) => tile(id))
  const opened = rushPlan(before, [tile('path', 1, 10), ...rooms], [])
  if (reachable(opened.board).has(42)) assert.equal(doorsNeed(opened.board), 0)
  const linked = rushPlan(before, [tile('path', 1, 10), tile('path')], [])
  assert.equal(linked.route.ready, true)
  assert.equal(doorsNeed(linked.board), 0)
  for (const plan of [held, opened, linked]) checkMoves(before, plan)
})

test('Rush adds rooms in front of the Architect when his chamber hides the rest of the temple', () => {
  const board = temple('E3-E8:path E2:architect D2:garrison C2:commander B2:garrison')
  assert.equal(doorsNeed(board), 3)
  const plan = rushPlan(board, ['smithy', 'garrison', 'golem', 'path'].map((id) => tile(id)), [])
  assert.equal(doorsNeed(plan.board), 0)
  assert.equal(plan.route.stage, 'architect')
  checkMoves(board, plan)
})

function wornTemple(layout, formerRooms) {
  const board = temple(layout)
  for (const name of formerRooms.split(' ')) board[cellAt(name)] = { ...tile('path'), converted: true }
  return board
}

function turnsToAtziri(board, hand, limit = 12) {
  for (let turn = 1; turn <= limit; turn++) {
    const plan = calculatePlan({ ...initial(), rush: true, board, hand })
    checkMoves(board, plan)
    board = plan.board
    if (plan.route.stage === 'atziri' && plan.route.ready && !doorsNeed(board)) return turn
  }
  return Infinity
}

test('Rush builds a road with Paths instead of waiting for rooms that match the shorter way', () => {
  const board = wornTemple('E7-E8:path F7:path D7:path C7:path B6-B7:path D3:spymaster C3:architect C1:access', 'D4 D5 D6')
  const paths = [15, 13, 7].map((mask) => tile('path', 1, mask))
  const first = calculatePlan({ ...initial(), rush: true, board, hand: paths })
  assert.equal(first.moves.length, 3)
  assert.ok(turnsToAtziri(board, [...paths, tile('vault')]) <= 4)
})

test('Rush walks around Royal Access when the hand cannot pass it and reach E1 in one turn', () => {
  const board = wornTemple('E8:path D6-D8:path E6:path F7-F8:path G7:path D3:architect F5:access', 'D4 D5')
  const paths = [15, 15].map((mask) => tile('path', 1, mask))
  assert.ok(calculatePlan({ ...initial(), rush: true, board, hand: paths }).moves.length)
  assert.ok(turnsToAtziri(board, [...paths, tile('vault'), tile('garrison')]) <= 6)
})

test('Rush keeps rooms off the road until one of them can finish it', () => {
  const far = temple('E3:architect')
  const hand = ['garrison', 'commander', 'garrison', 'armoury'].map((id) => tile(id))
  const step = calculatePlan({ ...initial(), rush: true, board: far, hand: [tile('path', 1, 5), ...hand.slice(0, 2)] })
  assert.deepEqual(step.moves.filter((m) => !m.side).map((m) => step.cards[m.index].id), ['path'])
  assert.ok(step.moves.every((m) => !m.side || !step.route.tiles.includes(m.i)))
  const near = temple('E5-E8:path E3:architect')
  const last = calculatePlan({ ...initial(), rush: true, board: near, hand })
  assert.equal(last.route.ready, true)
  checkMoves(near, last)
})

test('a finish that opens both boss doors beats a shorter one that leaves them shut', () => {
  const board = temple('E5-E8:path E3:path E2:access E4:architect')
  const ids = ['synth', 'path', 'thaumaturge', 'surgeon', 'garrison', 'sacrifice', 'generator', 'corruption']
  const plan = calculatePlan({ ...initial(), rush: true, board, hand: ids.map((id) => tile(id)) })
  assert.equal(plan.route.ready, true)
  assert.equal(doorsNeed(plan.board), 0)
  const shut = temple('E1-E8:path D1:access')
  assert.deepEqual(calculatePlan({ ...initial(), rush: true, board: shut, hand: [tile('path')] }).moves, [])
})
