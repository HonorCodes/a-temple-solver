import test from 'node:test'
import assert from 'node:assert/strict'
import {
  afterRun,
  atlasRules,
  defaultFarm,
  growthTiles,
  lootValue,
  reachable,
  recoveryPlan,
  solve,
  start,
  tile,
} from './engine.mjs'
import { beginRun, initial, roomMedallions, skipFight, waystonePlan } from './state.mjs'
import { encounterPlan, newEncounter } from './encounters.mjs'

function established() {
  const board = start()
  board[75] = tile('architect')
  for (let i = 67; i >= 22; i -= 9) {
    board[i] = tile('path')
    board[i - 1] = tile('legion', 3)
    board[i + 1] = tile('garrison', 3)
  }
  return board
}

test('more packs improve a rare farm and more rare chests improve a Smithy farm', () => {
  const synergy = (a, b) => lootValue({ ...a, ...b }) - lootValue(a) - lootValue(b)
  assert.ok(synergy({ packs: 40 }, { rare: 50, rarity: 25 }) > 0)
  assert.ok(synergy({ rare: 35 }, { rareEffect: 60 }) > 0)
  assert.ok(synergy({ rareChests: 60 }, { chestRarity: 45 }) > 0)
  assert.equal(synergy({ chestRarity: 45 }, { rareEffect: 60 }), 0)
})

test('a nearby treasury or gem vault pays out before it expires', () => {
  for (const id of ['reward', 'gems']) {
    const board = start()
    board[58] = tile(id)
    assert.equal(afterRun(board).board[58].id, id)
    const plan = solve(board, [tile('smithy')], [])
    assert.deepEqual(plan.moves, [{ index: 0, i: 67 }])
    assert.ok(reachable(plan.board).has(58))
    assert.equal(afterRun(plan.board).board[58], null)
    assert.equal(afterRun(plan.board).board[67].id, 'smithy')
  }
})

test('the normal vault can survive closed or disappear in the actual loss report', () => {
  const board = start()
  board[67] = tile('vault')
  assert.equal(afterRun(board).board[67].id, 'vault')
  assert.equal(afterRun(board, { used: [67] }).board[67], null)
  assert.equal(afterRun(board, { edits: { 67: null } }).board[67], null)
})

test('leave a way out when a third Treasure Vault would seal the entrance', () => {
  const board = start()
  board[75] = board[77] = tile('vault')
  const sealed = board.slice()
  sealed[67] = tile('vault')
  assert.equal(growthTiles(sealed, reachable(sealed)).size, 0)
  const plan = solve(board, [tile('vault'), tile('garrison')], ['reroll'])
  assert.equal(plan.board[67].id, 'garrison')
  assert.ok(growthTiles(plan.board, reachable(plan.board)).size)
})

test('reroll a losing conversion and play a valuable one', () => {
  const board = start()
  board[67] = tile('garrison')
  const reroll = solve(board, [tile('synth')], ['reroll'])
  assert.equal(reroll.reroll, true)
  assert.deepEqual(reroll.moves, [])
  const keep = solve(board, [tile('spymaster')], ['reroll'])
  assert.equal(keep.reroll, false)
  assert.equal(keep.board[67].id, 'legion')
})

test('use the console early and preserve a productive farm well before the room target', () => {
  const state = { ...initial(), inventory: ['extra', 'waystone'], waystones: { active: 0, target: 1 } }
  const board = start()
  board[58] = tile('architect')
  assert.equal(beginRun(board).step, 'update')
  const plan = solve(board, [tile('smithy')], state.inventory)
  assert.equal(beginRun(plan.board).step, 'architect')
  assert.equal(skipFight(plan.board, state, 'architect'), false)
  assert.deepEqual(roomMedallions(state, plan), [{ item: 'extra', i: 58 }])
  assert.equal(waystonePlan(state, plan).use, 0)
  const mature = { board: established() }
  assert.equal(beginRun(mature.board).step, 'architect')
  assert.equal(skipFight(mature.board, state, 'architect'), true)
  assert.deepEqual(roomMedallions(state, mature), [])
  assert.equal(waystonePlan(state, mature).use, 1)
  assert.equal(skipFight(mature.board, { ...state, rush: true }, 'architect'), false)
  assert.equal(afterRun(mature.board).board[75].id, 'architect')
  assert.equal(afterRun(mature.board, { architectDefeated: true }).board[75], null)
})

test('an established farm can collect an accessible vault without the extra fight', () => {
  const board = established()
  board[77] = tile('reward')
  assert.ok(reachable(board).has(77))
  assert.equal(skipFight(board, initial(), beginRun(board).step), true)
  const next = afterRun(board).board
  assert.equal(next[77], null)
  assert.equal(next[75].id, 'architect')
})

test('offer Royal Access on request after Atlas completion and respect a deliberate boss choice', () => {
  const board = established()
  board[13] = tile('path')
  const event = { ...newEncounter('console', true), tiles: [4], cards: [{ id: 'access' }] }
  const plan = encounterPlan(board, event, true)
  assert.equal(plan.board[4], null)
  assert.equal(plan.optional[0].i, 4)
  const state = { ...initial(), atlasReady: true }
  const picked = encounterPlan(board, { ...event, picks: [0] }, true)
  assert.equal(beginRun(picked.board).step, 'atziri')
  assert.equal(skipFight(picked.board, state, 'atziri'), false)
  board[4] = tile('access')
  assert.equal(skipFight(board, state, 'atziri'), true)
  assert.equal(skipFight(board, { ...state, rush: true }, 'atziri'), false)
  assert.equal(skipFight(board, initial(), 'atziri'), false)
})

test('a crowded temple with productive rooms gets a repair recommendation instead of a boss clear', () => {
  const board = start()
  for (let i = 0; i < 81; i++) if (i % 9 >= 1 && i % 9 <= 4) board[i] = tile('path')
  const rules = atlasRules({ atlasReady: true })
  assert.equal(recoveryPlan(board, defaultFarm, rules).action, 'rush')
  for (let i = 67; i >= 22; i -= 9) board[i + 1] = tile('legion', 3)
  assert.equal(recoveryPlan(board, defaultFarm, rules).action, 'repair')
})
