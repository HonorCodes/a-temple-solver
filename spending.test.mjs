import test from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, coord, eligible, options, place, reachable, start, tile } from './engine.mjs'
import { looseTiles } from './connections.mjs'
import { biomes } from './rooms.mjs'
import { bossRoute, calculatePlan } from './rush.mjs'
import { encodeLayout, blank } from './target.mjs'
import { initial, medallionUse, planTurn, recordPlan, recordRoomMedallion, roomMedallions } from './state.mjs'

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
const hand = (...ids) => ids.map((id) => tile(id))
function temple(layout) {
  const board = start()
  for (const entry of layout.trim().split(/\s+/)) {
    const [cell, id, t = 1] = entry.split(':')
    board[at(cell)] = tile(id, Number(t))
  }
  return board
}
function review(mode, layout, more) {
  return { ...initial(), phase: 'review', ...mode, board: temple(layout), hand: [], ...more }
}
const rush = { rush: true }
const smithies = { smithies: true, atlasReady: true }
const targets = (plan, inventory, item) =>
  plan.spend.filter((s) => inventory[s.n] === item).map((s) => coord(s.i))

function replay(state, plan) {
  let board = state.board
  for (const { index, i } of plan.moves) {
    const near = options(board, reachable(board)).get(i)
    assert.ok(near && eligible(board, i, plan.cards[index], near, reachable(board)), coord(i) + ' is refused')
    board = place(board, i, plan.cards[index], state.atlasReady ? 4 : 3)
  }
  return board
}

test('Rush protects the loose tile that would cost the most road', () => {
  const road = 'E9:path E8:path E7:path E6:path E5:path D8:garrison C2:architect'
  const state = review(rush, road, { inventory: ['lock'] })
  const plan = calculatePlan(state)
  assert.deepEqual(targets(plan, state.inventory, 'lock'), ['E5'])
  assert.equal(plan.board[at('E5')].locked, true)
  assert.deepEqual(recordPlan(state, plan).inventory, [])
  assert.equal(afterRun(plan.board).board[at('E5')].locked, false)
})

test('Rush never protects a raised room, Royal Access, a boss or a tile the road can spare', () => {
  for (const [layout, setup] of [
    ['E9:path E8:path E7:path E6:garrison:2 E1:architect', (b) => (b[at('E6')].upgraded = true)],
    ['E9:path E8:path D8:garrison E1:architect', () => {}],
    ['E9:path E8:path E7:path E6:path E5:path E4:path E3:path E2:path E1:access', () => {}],
  ]) {
    const state = review(rush, layout, { inventory: ['lock', 'lock'] })
    setup(state.board)
    const plan = calculatePlan(state)
    for (const cell of targets(plan, state.inventory, 'lock'))
      assert.ok(!['D8', 'E6', 'E1'].includes(cell), cell + ' cannot use a Juatalotli')
  }
})

test('Rush keeps Juatalotli while there is no road to a boss', () => {
  for (const layout of ['E9:path E8:path E7:path', 'E9:path D9:vault F9:vault E8:vault B2:architect']) {
    const state = review(rush, layout, { inventory: ['lock'] })
    assert.deepEqual(calculatePlan(state).spend, [], layout)
  }
})

test('two Juatalotli in Rush go to two different tiles and none is spent before a reroll', () => {
  const state = review(rush, 'E9:path E8:path E7:path D7:path C7:path B7:path E6:path E5:path E4:path B2:architect', {
    inventory: ['lock', 'lock', 'reroll'],
  })
  const plan = calculatePlan(state)
  const used = targets(plan, state.inventory, 'lock')
  assert.equal(new Set(used).size, used.length)
  assert.ok(used.length >= 1)
  const redraw = calculatePlan({ ...state, hand: hand('vault', 'vault') })
  assert.equal(redraw.reroll, true)
  assert.deepEqual(redraw.spend, [])
})

test('Rush rerolls a reward it does not need, keeps the good ones and never touches Royal Access', () => {
  const road = 'E9:path E8:path E7:path D8:augments G2:architect'
  for (const id of ['augments', 'extraction', 'tablets', biomes[0]]) {
    const state = review(rush, road.replace('augments', id), { inventory: ['reward'] })
    const plan = calculatePlan(state)
    assert.deepEqual(roomMedallions(state, plan), [{ item: 'reward', i: at('D8'), n: 0 }])
    const used = recordRoomMedallion(state, plan, at('D8'), 'gems')
    assert.equal(used.patch.board[at('D8')].id, 'gems')
    assert.deepEqual(used.patch.inventory, [])
    assert.deepEqual(bossRoute(used.plan.board).tiles.length, plan.route.tiles.length)
  }
  for (const id of ['reward', 'gems']) {
    const state = review(rush, road.replace('augments', id), { inventory: ['reward'] })
    assert.deepEqual(roomMedallions(state, calculatePlan(state)), [])
  }
})

test('every strategy uses each Zantipi up to eight, or up to the limit the player set, boss fight or not', () => {
  const inventory = ['waystone', 'waystone', 'waystone']
  const fight = 'E9:path E8:path D8:garrison F8:armoury E7:architect'
  for (const mode of [rush, {}, { snake: false }, smithies])
    for (const [active, limit, used] of [[0, 8, 3], [1, 3, 2], [7, 8, 1], [3, 3, 0], [4, 2, 0], [0, 0, 0]]) {
      const state = review(mode, fight, { inventory, waystones: { active, limit, remaining: 4 } })
      const plan = planTurn(state)
      assert.equal(medallionUse(state, plan).added, used, JSON.stringify(mode))
      const next = recordPlan(state, plan)
      assert.equal(next.inventory.filter((k) => k === 'waystone').length, 3 - used)
      assert.equal(next.waystones.active, active + used)
    }
})

test('Rush leaves Quipolatl alone', () => {
  const inventory = ['upgrade', 'upgrade']
  for (const layout of ['E9:path E8:path D8:garrison G2:architect', 'E9:path E8:path D8:smithy:2 E7:architect']) {
    const state = review(rush, layout, { inventory, hand: hand('golem', 'path') })
    const plan = calculatePlan(state)
    assert.deepEqual(targets(plan, inventory, 'upgrade'), [])
  }
})

test('Smithies raise a tier II Smithy to tier III instead of waiting for a third tier', () => {
  for (const mode of [smithies, { smithies: true }]) {
    const state = review(mode, 'E9:path E8:path D8:smithy:2 D7:golem F8:garrison', { inventory: ['upgrade'] })
    const plan = calculatePlan(state)
    assert.deepEqual(targets(plan, state.inventory, 'upgrade'), ['D8'])
    assert.equal(plan.board[at('D8')].t, 3)
  }
  const state = review(smithies, 'E9:path E8:path D8:smithy:2 D7:golem', { inventory: ['upgrade'] })
  const raised = calculatePlan(state).board
  const powered = place(raised, at('F8'), tile('generator'), 4)
  assert.equal(powered[at('D8')].t, 4)
})

test('Smithies put idle cards and rooms beside the forges to take the losses', () => {
  const inventory = ['add:commander', 'add:corruption', 'add:smithy']
  const state = review(smithies, 'E9:path E8:path E7:path D8:smithy:3 D7:golem F7:generator F8:smithy:2 B1:architect', {
    hand: hand('garrison', 'path', 'vault', 'path'),
    inventory,
  })
  const plan = calculatePlan(state)
  const board = replay(state, plan)
  const loose = (b) => looseTiles(b, reachable(b)).length
  assert.ok(loose(board) >= loose(state.board) + 2, 'more loose tiles than before')
  assert.ok(plan.moves.length >= 4)
  assert.ok(!reachable(board).has(at('B1')))
  for (const cell of ['D8', 'F8', 'D7', 'F7']) assert.ok(board[at(cell)].t >= state.board[at(cell)].t, cell)
})

test('a side room never converts a room you already have', () => {
  for (const id of ['legion:3', 'garrison']) {
    const state = review(smithies, `E9:path E8:path E7:path D8:smithy:3 D7:golem E6:${id} A1:architect`, { hand: hand('synth', 'synth') })
    state.board[at('E6')].locked = true
    const plan = calculatePlan(state)
    replay(state, plan)
    assert.equal(plan.board[at('E6')].id, id.split(':')[0])
  }
})

test('drawn cards shelter the forges before stored rooms, and a lone tier I Smithy never empties the bag', () => {
  const inventory = ['commander', 'corruption', 'surgeon', 'garrison', 'alchemy', 'spymaster'].map((id) => 'add:' + id)
  const lone = review(smithies, 'E9:path E8:path D8:smithy A1:architect', { inventory })
  const spent = calculatePlan(lone).spend.length
  assert.ok(spent >= 1 && spent <= 3)
  const drawn = calculatePlan({ ...lone, hand: hand('commander', 'corruption', 'surgeon') })
  assert.ok(drawn.spend.length < spent)
  assert.ok(drawn.moves.length >= spent)
})

test('side rooms never close the last way out of the temple', () => {
  const rest = temple('E9:path E8:path E7:path D8:smithy:3 F8:smithy:3 F9:smithy:3 D7:generator:2 A1:architect')
  const board = rest.map((c) => c ?? tile('vault'))
  board[at('D6')] = null
  const state = { ...review(smithies, 'E9:path'), board, hand: hand('thaumaturge') }
  assert.equal(calculatePlan(state).board[at('D6')], null)
})

test('side rooms leave open tiles for the next Smithy, Golem Works and Generator', () => {
  const spots = (board, id) => {
    const active = reachable(board)
    return [...options(board, active)].filter(([i, near]) => eligible(board, i, tile(id), near, active)).length
  }
  const corner = 'E9:path F9:golem:2 E8:generator F8:augments E7:Swamp G9:augments'
  const crowd = `E9:path D7:golem F7:armoury:2 G7:architect C8:armoury:2 D8:smithy:2 E8:armoury:2 F8:smithy G8:armoury:2
    D9:armoury:2 F9:generator:2 G9:thaumaturge`
  for (const [layout, cards, inventory] of [
    [corner, ['commander'], ['add:armoury', 'upgrade', 'add:armoury']],
    [crowd, ['alchemy', 'alchemy', 'armoury', 'path'], ['add:commander', 'add:synth', 'add:garrison', 'add:garrison', 'add:smithy', 'upgrade']],
  ]) {
    const state = review(smithies, layout, { hand: hand(...cards), inventory })
    const plan = calculatePlan(state)
    const board = replay(state, plan)
    for (const id of ['smithy', 'golem', 'generator'])
      assert.ok(spots(board, id) >= Math.min(1, spots(state.board, id)), id + ' has nowhere to go')
  }
})

test('a stored room without an open tile in your layout becomes a side room, the others wait for their tile', () => {
  const cells = blank()
  for (const [cell, id] of [['E8', 'path'], ['E7', 'path'], ['D8', 'garrison'], ['C8', 'commander'], ['F8', 'alchemy']])
    cells[at(cell)] = id
  cells[at('B4')] = 'corruption'
  cells[at('B5')] = 'sacrifice'
  cells[at('E6')] = cells[at('E5')] = cells[at('D5')] = cells[at('C5')] = 'path'
  const inventory = ['add:vault', 'add:commander', 'add:garrison', 'add:corruption']
  const custom = { custom: true, atlasReady: true, layout: encodeLayout(cells) }
  const state = review(custom, 'E9:path E8:path E7:path D8:garrison F8:alchemy H1:architect', { inventory })
  const plan = planTurn(state)
  assert.deepEqual(plan.spend.map((s) => inventory[s.n]).sort(), ['add:commander', 'add:garrison', 'add:vault'])
  assert.equal(plan.board[at('C8')].id, 'commander')
  for (const item of ['add:vault', 'add:garrison']) assert.equal(cells[plan.spend.find((s) => inventory[s.n] === item).i], null, item)
  replay(state, plan)
  const { inventory: kept } = recordPlan(state, plan)
  assert.deepEqual(kept, ['add:corruption'])
})

test('a farm that has to save Royal Access first still upgrades and protects its rooms', () => {
  const road = 'E9:path E8:path E7:path E6:path E5:path E4:path E3:path E2:path D2:access'
  const layout = road + ' D8:garrison:2 D7:commander C8:armoury A1:architect'
  const state = review({ snake: false }, layout, { inventory: ['upgrade', 'lock'], hand: hand('path') })
  const plan = calculatePlan(state)
  assert.ok(plan.route)
  assert.equal(plan.reroll, false)
  assert.equal(plan.spend.length, 2)
  for (const { i } of plan.spend) assert.ok(!['path', 'access'].includes(plan.board[i].id))
})
