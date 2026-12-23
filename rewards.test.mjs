import test from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, start, tile, royalAtRisk } from './engine.mjs'
import { encounterPlan, newEncounter } from './encounters.mjs'
import { bossRoute } from './rush.mjs'
import {
  initial,
  applyEncounter,
  endsTurnAtConsole,
  restore,
  runLayout,
  roomMedallions,
  completeRun,
  beginRun,
} from './state.mjs'

function temple(paths = []) {
  const board = start()
  board[75] = tile('architect')
  for (const i of paths) board[i] = tile('path')
  return board
}

function offer(ids, tiles) {
  return { ...newEncounter('console', true), cards: ids.map((id) => ({ id })), tiles, review: true }
}

function projected(board, plan) {
  const next = afterRun(board, { architectDefeated: true }).board
  for (const m of plan.moves) next[m.i] = m.card
  return next
}

test('finishing at the console clears a hand even when the player skips every reward', () => {
  const state = { ...initial(), board: temple(), phase: 'plan', hand: [tile('path')], redraw: 2 }
  for (const area of ['Present', 'Below 75', '75+']) {
    const open = { ...state, encounter: { ...offer(['uniques'], [0]), area } }
    assert.equal(endsTurnAtConsole(open), true)
    const next = applyEncounter(open, open.board)
    assert.equal(next.turn, 2)
    assert.deepEqual(next.hand, [])
    assert.equal(next.redraw, 0)
    assert.equal(next.run.step, 'update')
  }
})

test('a sacrifice or an Architect reward during a run does not end another turn', () => {
  const state = { ...initial(), board: temple(), phase: 'plan', hand: [tile('garrison')] }
  const encounter = offer(['reward'], [0])
  for (const step of [
    { encounter: newEncounter('altar') },
    { encounter, run: beginRun(state.board) },
    { encounter, pending: { before: 1, sent: 1 } },
  ]) {
    const current = { ...state, ...step }
    assert.equal(endsTurnAtConsole(current), false)
    const next = { ...current, ...applyEncounter(current, state.board) }
    assert.equal(next.turn, 1)
    assert.deepEqual(next.hand, state.hand)
  }
})

test('a unique is opt-in even when it could complete a Rush', () => {
  const board = temple([67, 58, 49, 40, 31, 22])
  const event = offer(['uniques', 'access'], [23, 4, 13])
  for (const rush of [true, false]) {
    const plan = encounterPlan(board, event, false, rush)
    assert.deepEqual(
      plan.moves.map((m) => m.card.id),
      ['access'],
    )
    assert.equal(plan.board[4].id, 'access')
    assert.equal(plan.board[13], null)
    assert.deepEqual(
      plan.optional.map((m) => [m.index, m.i]),
      [[0, 13]],
    )
    const withVault = encounterPlan(board, { ...event, picks: [0] }, false, rush)
    assert.equal(withVault.board[13].id, 'uniques')
    assert.ok(bossRoute(projected(board, withVault)).ready)
  }
})

test('Rush uses a nonunique bridge and leaves unnecessary slots empty', () => {
  const board = temple([67, 58, 49, 40, 31, 22])
  const event = offer(['access', 'uniques', 'augments', 'extraction'], [4, 13, 23])
  const result = encounterPlan(board, event, true, true)
  assert.deepEqual(
    result.moves.map((m) => m.card.id),
    ['access', 'augments'],
  )
  assert.ok(bossRoute(projected(board, result)).ready)
  assert.equal(result.board[23], null)
  const early = encounterPlan(board, { ...event, area: 'Below 75' }, true, true)
  assert.deepEqual(early.moves, [])
  assert.deepEqual(
    early.optional.map((m) => m.index),
    [1, 2, 3],
  )
})

test('farm takes nearby loot and leaves distant and situational rewards to the player', () => {
  const board = temple()
  const event = offer(
    ['uniques', 'augments', 'reward', 'gems', 'Forest', 'extraction', 'tablets'],
    [67, 1, 2, 3],
  )
  const result = encounterPlan(board, event, true)
  assert.deepEqual(
    result.moves.map((m) => [m.i, m.card.id]),
    [[67, 'reward']],
  )
  assert.deepEqual(result.optional.map((m) => m.index).sort(), [0, 1, 3, 4, 5, 6])
  assert.equal(result.board[1], null)
  assert.equal(result.board[2], null)
  assert.equal(result.board[3], null)
})

test('an unchecked Royal Access offer leaves the connected slot for Kishara', () => {
  const board = temple([67, 58, 49, 40, 31, 22, 13])
  const event = offer(['reward', 'access'], [4, 20])
  const control = encounterPlan(board, offer(['reward'], event.tiles), true)
  assert.equal(control.board[4].id, 'reward')
  for (const smithies of [false, true]) {
    const plan = (picks) => encounterPlan(board, { ...event, picks }, true, false, { smithies, cap: 4 })
    const initial = plan()
    assert.deepEqual(initial.moves, control.moves)
    assert.equal(initial.board[20], null)
    assert.equal(initial.optional[0].i, 4)
    assert.equal(initial.optional[0].replaces, undefined)
    const selected = plan([1])
    assert.equal(selected.board[4].id, 'access')
    assert.equal(selected.board[4].wanted, true)
    assert.equal(selected.board[20].id, 'reward')
    assert.equal(bossRoute(projected(board, selected)).ready, true)
    assert.deepEqual(plan([]), initial)
  }
  for (const [atlas, rush] of [
    [true, true],
    [false, false],
  ]) {
    const result = encounterPlan(board, event, atlas, rush)
    assert.equal(result.board[4].id, 'access')
    assert.equal(result.moves.find((m) => m.i === 4).optional, undefined)
  }
})

test('choosing Royal Access protects other picks and warns before displacing a vault', () => {
  const board = temple([67, 58, 49, 40, 31, 22, 13])
  const event = offer(['reward', 'access', 'uniques'], [4, 20])
  const vault = encounterPlan(board, { ...event, picks: [2] }, true)
  assert.equal(vault.board[20].id, 'uniques')
  assert.equal(vault.optional.find((m) => m.index === 1).replaces, 'reward')
  const both = encounterPlan(board, { ...event, picks: [2, 1] }, true)
  assert.equal(both.board[20].id, 'uniques')
  assert.equal(both.board[4].id, 'access')
  assert.deepEqual(
    both.moves.filter((m) => m.optional).map((m) => m.index),
    [2, 1],
  )
  const blocked = encounterPlan(board, { ...event, tiles: [77], picks: [1] }, true)
  assert.equal(blocked.board[77].id, 'reward')
  assert.equal(
    blocked.optional.some((m) => m.index === 1),
    false,
  )
})

test('a high-value unique can replace a reward but never Royal Access', () => {
  const board = temple()
  const e = offer(['uniques', 'reward'], [67])
  const base = encounterPlan(board, e, true)
  assert.equal(base.board[67].id, 'reward')
  assert.equal(base.optional[0].replaces, 'reward')
  const selected = encounterPlan(board, { ...e, picks: [0] }, true)
  assert.deepEqual(
    selected.moves.map((m) => [m.index, m.i]),
    [[0, 67]],
  )
  assert.equal(selected.board[67].id, 'uniques')
  assert.equal(board[67], null)
  const key = offer(['uniques', 'access'], [4])
  for (const rush of [true, false]) {
    const plan = encounterPlan(board, { ...key, picks: [0] }, false, rush)
    assert.deepEqual(plan.optional, [])
    assert.equal(plan.board[4].id, 'access')
  }
})

test('opt-in choices survive reload, use distinct slots and protect the selected items from Hayoxi', () => {
  const state = { ...initial(), board: temple(), inventory: ['reward'], phase: 'plan' }
  state.encounter = {
    ...offer(['uniques', 'uniques', 'augments'], [67, 77]),
    picks: [1, 1, -1, 12, null, '0', 2],
  }
  const loaded = restore(JSON.stringify(state))
  assert.deepEqual(loaded.encounter.picks, [1, 2])
  const plan = encounterPlan(loaded.board, loaded.encounter, false)
  assert.deepEqual(
    plan.moves.map((m) => [m.index, m.i]),
    [
      [1, 67],
      [2, 77],
    ],
  )
  assert.equal(plan.optional.length, 0)
  const applied = restore(JSON.stringify({ ...loaded, ...applyEncounter(loaded, plan.board) }))
  assert.deepEqual(applied.run.rewards, [67, 77])
  const next = runLayout(applied).board
  assert.equal(next[67].id, 'uniques')
  assert.equal(next[77].id, 'augments')
  const done = { ...applied, ...completeRun(applied, next) }
  assert.deepEqual(roomMedallions(done, { board: next }), [])
  next[67] = tile('uniques')
  assert.deepEqual(roomMedallions(done, { board: next }), [{ item: 'reward', i: 67 }])
})

test('an optional reward cannot close the only remaining place to grow', () => {
  const board = temple()
  board[75] = board[77] = tile('vault')
  board[66] = tile('architect')
  const event = offer(['uniques', 'reward'], [67, 0])
  const plan = encounterPlan(board, event, false)
  assert.deepEqual(plan.moves, [])
  assert.deepEqual(
    plan.optional.map((m) => m.i),
    [0, 0],
  )
  const blocked = encounterPlan(board, { ...event, tiles: [67], picks: [0] }, false)
  assert.deepEqual(blocked.optional, [])
  assert.equal(blocked.board[67], null)
})

test('a skipped unique cannot strand Royal Access on either side of the Architect fight', () => {
  const board = temple([67, 58, 49, 40, 31, 4])
  const event = offer(['access', 'uniques', 'augments'], [13, 22, 21])
  for (const rush of [false, true]) {
    for (const picks of [[], [1], [2], [1, 2], [2, 1]]) {
      const result = encounterPlan(board, { ...event, picks }, false, rush)
      assert.ok(result.moves.some((m) => m.card.id === 'access'))
      assert.equal(
        result.moves.some((m) => m.card.id === 'uniques'),
        picks.includes(1),
      )
      assert.equal(royalAtRisk(result.board), false)
      assert.equal(royalAtRisk(projected(board, result)), false)
      assert.equal(new Set(result.moves.map((m) => m.i)).size, result.moves.length)
    }
  }
})
