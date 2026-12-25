import test from 'node:test'
import assert from 'node:assert/strict'
import { eligible, options, place, reachable, royalAtRisk, start, tile } from './engine.mjs'
import { bossRoute, calculatePlan, ritualNeedsRoom, rushPlan } from './rush.mjs'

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
    assert.equal(plan.moves.length, 1)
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
  assert.equal(ritualNeedsRoom(plan.board), false)
  checkMoves(board, plan)

  const stored = rushPlan(board, hand.slice(0, 2), ['add:smithy'])
  assert.equal(stored.route.ready, true)
  assert.equal(stored.spend.length, 1)
  assert.equal(ritualNeedsRoom(stored.board), false)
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
    assert.equal(ritualNeedsRoom(next.board), false)
    assert.equal(royalAtRisk(next.board), false)
  }
})

test('a route that is already open gains a side room, or stays as it is when no room is left', () => {
  const board = start()
  for (let i = 67; i >= 4; i -= 9) board[i] = tile('path')
  board[3] = tile('access')
  const helped = rushPlan(board, [tile('smithy'), tile('path')], [])
  assert.equal(helped.moves.length, 1)
  assert.equal(ritualNeedsRoom(helped.board), false)
  const rescued = board.slice()
  rescued[4] = rescued[13] = null
  rescued[12] = tile('path')
  rescued[21] = tile('path')
  const rescue = rushPlan(rescued, [tile('path'), tile('path'), tile('armoury')], [])
  assert.equal(rescue.route.ready, true)
  assert.equal(ritualNeedsRoom(rescue.board), false)
  const stuck = rushPlan(board, [tile('path')], [])
  assert.equal(stuck.route.ready, true)
  assert.equal(ritualNeedsRoom(stuck.board), true)
})

test('restricted rooms, the Architect and rooms behind Royal Access cannot start the ritual', () => {
  const board = approach()
  board[13] = tile('path')
  assert.equal(ritualNeedsRoom(board), true)
  board[3] = tile('augments')
  board[21] = tile('architect')
  assert.equal(ritualNeedsRoom(board), true)
  board[3] = tile('garrison')
  assert.equal(ritualNeedsRoom(board), true)
  board[50] = tile('garrison')
  assert.equal(ritualNeedsRoom(board), false)
  board[4] = null
  board[50] = null
  assert.equal(ritualNeedsRoom(board), false)
})
