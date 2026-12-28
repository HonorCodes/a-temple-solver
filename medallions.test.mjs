import test from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, coord, markSpentUpgrades, start, tile, paths, place } from './engine.mjs'
import { calculatePlan } from './rush.mjs'
import { biomes } from './rooms.mjs'
import {
  initial,
  editTile,
  demo,
  restore,
  recordPlan,
  medallionUse,
  roomMedallions,
  recordRoomMedallion,
} from './state.mjs'
import { spareMedallion } from './wishes.mjs'

const hand = (...ids) => ids.map((id) => tile(id))
const reload = (state) => restore(JSON.stringify(state))
const spareAfter = (state) => spareMedallion(state, { board: state.board, spend: [] })

test('Rush offers a spare upgrade when six slots stay full', () => {
  const inventory = ['lock', 'lock', 'lock', 'upgrade', 'upgrade', 'upgrade']
  const state = { ...initial(), phase: 'review', rush: true, inventory, hand: hand('alchemy') }
  state.board[67] = tile('architect')
  const plan = calculatePlan(state)
  assert.equal(spareMedallion(state, plan)?.n, 5)
  assert.deepEqual(recordPlan(state, plan).inventory, inventory)
  assert.equal(spareAfter({ ...state, inventory: Array(6).fill('lock') })?.item, 'lock')
  assert.equal(spareAfter({ ...state, inventory: inventory.slice(1) }), null)
  assert.equal(spareAfter({ ...state, rush: false })?.reason, 'Spare copy')
})

test('correcting an entered tier IV room to its base tier clears the inferred medallion', () => {
  const state = { ...initial(), atlasReady: true, inventory: ['upgrade', 'lock'] }
  for (const [id, t] of [
    ['garrison', 1],
    ['legion', 2],
    ['transcendent', 2],
  ]) {
    const entered = editTile(state.board, 67, tile(id, 4), 4)
    assert.equal(entered[67].upgraded, true)
    const corrected = { ...entered[67], t }
    const legacy = entered.slice()
    legacy[67] = corrected
    for (const board of [
      editTile(entered, 67, corrected, 4),
      afterRun(entered, { cap: 4, edits: { 67: corrected } }).board,
      reload({ ...state, board: legacy }).board,
    ]) {
      assert.equal(board[67].t, t)
      assert.equal(board[67].upgraded, undefined)
      if (id === 'garrison') {
        assert.equal(place(board, 58, tile('armoury'), 4)[67].t, 2)
        assert.deepEqual(calculatePlan({ ...state, board }).spend, [{ i: 67, n: 0 }])
      }
    }
    assert.equal(entered[67].upgraded, true)
  }
})

test('a real upgrade survives losing a support and converting the Garrison to barracks', () => {
  const state = { ...initial(), atlasReady: true }
  state.board[67] = { ...tile('garrison', 3), upgraded: true }
  state.board[58] = tile('armoury')
  const reduced = afterRun(state.board, { cap: 4, edits: { 58: null } }).board
  assert.equal(reduced[67].t, 2)
  assert.equal(reduced[67].upgraded, true)
  for (const [card, id] of [
    ['spymaster', 'legion'],
    ['synth', 'transcendent'],
  ]) {
    const board = place(reduced, 58, tile(card), 4)
    assert.equal(board[67].id, id)
    assert.equal(board[67].t, 3)
    assert.equal(reload({ ...state, board }).board[67].upgraded, true)
  }
})

test('an entered tier IV Smithy keeps its upgrade after a support disappears', () => {
  const s = { ...initial(), atlasReady: true, smithies: true, inventory: ['upgrade'] }
  s.board[75] = tile('generator')
  s.board[58] = tile('golem')
  const entered = editTile(s.board, 67, tile('smithy', 4), 4)
  const legacy = entered.slice()
  legacy[67] = tile('smithy', 4)
  const restored = reload({ ...s, board: legacy }).board
  assert.equal(entered[67].upgraded, true)
  assert.equal(restored[67].upgraded, true)
  for (const board of [entered, restored, legacy]) {
    const updated = afterRun(board, { cap: 4, edits: { 58: null } }).board
    assert.equal(updated[67].t, 3)
    assert.equal(updated[67].upgraded, true)
    assert.deepEqual(calculatePlan({ ...s, board: updated }).spend, [])
  }
  const override = editTile(entered, 67, { ...entered[67], upgraded: false }, 4)
  assert.equal(reload({ ...s, board: override }).board[67].upgraded, false)
  for (const id of ['surgeon', 'thaumaturge', 'spymaster', 'sacrifice']) {
    assert.equal(editTile(s.board, 67, tile(id, 4), 4)[67].upgraded, undefined)
  }
})

test('one or two spare Paths can be rerolled after a useful placement, across all exits', () => {
  for (const s of [initial(), demo()]) {
    s.snake = false
    for (const mask of paths) {
      for (const count of [1, 2]) {
        s.inventory = ['reroll']
        s.hand = [tile('alchemy'), ...Array(count).fill(tile('path', 1, mask))]
        const plan = calculatePlan(s)
        assert.deepEqual(
          plan.moves.map((m) => m.index),
          [0],
        )
        assert.equal(plan.reroll, true)
        assert.deepEqual(plan.skipped, count === 1 ? [1] : [1, 2])
      }
    }
  }
})

test('a lone Path can buy a redraw or reconnect an isolated bonus room', () => {
  const s = { ...initial(), snake: false, hand: hand('path'), inventory: ['reroll'] }
  const redraw = calculatePlan(s)
  assert.deepEqual(redraw.moves, [])
  assert.ok(redraw.reroll)
  s.board[58] = tile('garrison')
  const bridge = calculatePlan(s)
  assert.equal(bridge.reroll, false)
  assert.equal(bridge.board[67].id, 'path')
  assert.deepEqual(recordPlan(s, bridge).inventory, ['reroll'])
})

test('recording a different replacement count still spends one Puhuarte and one turn', () => {
  const s = { ...initial(), snake: false, phase: 'review', hand: hand('path', 'path'), inventory: ['reroll'] }
  const replacement = recordPlan(s, calculatePlan(s), true)
  assert.equal(replacement.redraw, 2)
  for (const cards of [[], hand('sacrifice'), hand('garrison', 'armoury', 'smithy')]) {
    const next = reload({ ...s, ...replacement, hand: cards })
    assert.equal(next.turn, 1)
    assert.equal(next.hand.length, cards.length)
    const done = recordPlan(next, calculatePlan(next))
    assert.deepEqual(done.inventory, [])
    assert.equal(done.pending.before, 0)
    assert.equal(done.redraw, 0)
    assert.equal(done.turn, 2)
  }
})

test('a redraw defers room and Waystone spending until the new neighbors are known', () => {
  const s = {
    ...initial(),
    snake: false,
    phase: 'plan',
    hand: hand('alchemy', 'path', 'path'),
    inventory: ['reroll', 'upgrade', 'waystone'],
    waystones: { active: 0, target: 1, remaining: 10 },
  }
  const plan = calculatePlan(s)
  assert.deepEqual(plan.spend, [])
  const next = reload({ ...s, ...recordPlan(s, plan, true) })
  assert.deepEqual(next.inventory, ['upgrade', 'waystone'])
  assert.equal(next.redraw, 2)
  assert.equal(next.board[67].t, 1)
  assert.equal(next.waystones.active, 0)
  next.hand = hand('thaumaturge', 'thaumaturge')
  const last = calculatePlan(next)
  assert.equal(last.moves.length, 1)
  assert.equal(last.board[67].t, 2)
  assert.equal(last.board[67].upgraded, undefined)
  const run = recordPlan(next, last)
  assert.deepEqual(run.inventory, ['upgrade'])
  assert.equal(run.waystones.active, 1)
  assert.equal(run.redraw, 0)
  assert.equal(run.turn, 2)
})

test('skipping the reroll keeps placements, then shows the final upgrade and Waystone cost', () => {
  const s = {
    ...initial(),
    snake: false,
    hand: hand('alchemy', 'path'),
    inventory: ['reroll', 'upgrade', 'waystone', 'waystone', 'lock'],
    waystones: { active: 1, target: 2, remaining: 4 },
  }
  const plan = calculatePlan(s)
  assert.equal(plan.reroll, true)
  assert.deepEqual(plan.spend, [])
  const final = calculatePlan({ ...s, skipReroll: true })
  assert.deepEqual(final.moves, plan.moves)
  assert.equal(plan.board[67].t, 1)
  assert.equal(final.board[67].t, 2)
  assert.deepEqual(final.spend, [{ n: 1, i: 67 }])
  const run = recordPlan(s, final)
  assert.deepEqual(run.inventory, ['reroll', 'waystone', 'lock'])
  assert.deepEqual(run.waystones, { active: 2, target: 2, remaining: 3 })
})

test('a full redraw saves Uromoti until the replacement cards are known', () => {
  const s = {
    ...initial(),
    snake: false,
    hand: hand('path', 'path'),
    inventory: ['reroll', 'reroll', 'add:alchemy', 'lock', 'waystone', 'upgrade'],
  }
  const p = calculatePlan(s)
  assert.deepEqual(p.spend, [])
  assert.deepEqual(p.moves, [])
  assert.deepEqual(p.skipped, [0, 1])
  const result = recordPlan(s, p, true)
  assert.deepEqual(result.inventory, ['reroll', 'add:alchemy', 'lock', 'waystone', 'upgrade'])
  assert.equal(result.redraw, 2)
  assert.equal(result.board[67], null)
  assert.equal(spareMedallion(s, p), null)
  const keep = calculatePlan({ ...s, skipReroll: true })
  assert.equal(keep.board[67].id, 'alchemy')
  assert.ok(keep.spend.some((m) => m.n === 2))

  const partial = { ...s, hand: hand('thaumaturge', 'path', 'path') }
  const linked = calculatePlan(partial)
  assert.deepEqual(linked.spend, [{ n: 2, i: 67 }])
  const redraw = recordPlan(partial, linked, true)
  assert.deepEqual(redraw.inventory, ['reroll', 'lock', 'waystone', 'upgrade'])
  assert.equal(redraw.redraw, 2)
  assert.equal(redraw.board[58].id, 'thaumaturge')
})

test('Rush can redraw a misaligned Path but saves copies when the route opens', () => {
  const s = {
    ...initial(),
    rush: true,
    hand: [tile('path', 1, 10)],
    inventory: ['reroll', 'extra', 'waystone'],
  }
  s.board[67] = tile('armoury')
  s.board[49] = tile('architect')
  const p = calculatePlan(s)
  assert.equal(p.reroll, true)
  const next = { ...s, ...recordPlan(s, p, true), hand: hand('smithy') }
  const open = calculatePlan(next)
  assert.equal(open.route.ready, true)
  assert.equal(open.reroll, false)
  assert.deepEqual(roomMedallions(next, open), [{ item: 'extra', i: 49 }])
  assert.equal(medallionUse(next, open).waystone.use, 0)
})

test('Estazunti applies before the fight and cannot be reapplied to the same Architect', () => {
  const s = { ...initial(), phase: 'review', rush: true, inventory: ['extra', 'extra', 'reward'] }
  s.board[67] = tile('architect')
  const p = calculatePlan(s)
  const used = recordRoomMedallion(s, p, 'extra', 67)
  const next = reload({ ...s, ...used.patch })
  assert.equal(s.board[67].extra, undefined)
  assert.deepEqual(next.inventory, ['extra', 'reward'])
  assert.equal(next.board[67].extra, true)
  assert.deepEqual(roomMedallions(next, calculatePlan(next)), [])
  assert.equal(recordRoomMedallion(next, used.plan, 'extra', 67), null)
  assert.equal(recordPlan(next, used.plan).run.step, 'architect')
})

test('Hayoxi records one visible result without retargeting a planned upgrade or touching Royal Access', () => {
  const s = {
    ...initial(),
    snake: false,
    hand: hand('garrison'),
    inventory: ['reward', 'upgrade', 'add:alchemy', 'waystone', 'lock'],
  }
  s.board[75] = tile('augments')
  s.board[0] = tile('access')
  const p = calculatePlan(s)
  assert.deepEqual(roomMedallions(s, p), [{ item: 'reward', i: 75 }])
  assert.equal(recordRoomMedallion(s, p, 'reward', 0, 'reward'), null)
  assert.equal(recordRoomMedallion(s, p, 'reward', 75, 'access'), null)
  assert.equal(recordRoomMedallion(s, p, 'reward', 75, 'path'), null)
  const used = recordRoomMedallion(s, p, 'reward', 75, 'gems')
  assert.equal(used.patch.board[75].id, 'gems')
  assert.equal(used.plan.board[75].id, 'gems')
  assert.equal(used.plan.board[67].upgraded, true)
  assert.deepEqual(used.plan.spend, [{ n: 0, i: 67 }])
  assert.deepEqual(recordPlan({ ...s, ...used.patch }, used.plan).inventory, [
    'add:alchemy',
    'waystone',
    'lock',
  ])
  assert.deepEqual(roomMedallions({ ...s, run: {} }, p), [])
})

test('a rerolled reward stays as it is, the next Hayoxi goes to another one', () => {
  for (const mode of [{}, { rush: true }, { smithies: true }]) {
    const s = { ...initial(), ...mode, phase: 'review', inventory: ['reward', 'reward'] }
    s.board[67] = tile('path')
    s.board[66] = tile('augments')
    s.board[68] = tile('tablets')
    s.board[13] = tile('architect')
    const plan = calculatePlan(s)
    const [first] = roomMedallions(s, plan)
    const used = recordRoomMedallion(s, plan, 'reward', first.i, 'uniques')
    const next = reload({ ...s, ...used.patch })
    const [second] = roomMedallions(next, used.plan)
    assert.notEqual(second.i, first.i)
    const both = recordRoomMedallion(next, used.plan, 'reward', second.i, 'extraction')
    assert.deepEqual(roomMedallions({ ...next, ...both.patch, inventory: ['reward'] }, both.plan), [])
  }
})

test('Hayoxi can replace an unwanted Extraction or Terraforming room without rerolling a chosen reward', () => {
  const s = { ...initial(), inventory: ['reward', 'lock', 'lock', 'upgrade', 'upgrade', 'extra'] }
  for (const id of ['extraction', ...biomes]) {
    s.board[67] = tile(id)
    assert.deepEqual(roomMedallions(s, calculatePlan(s)), [{ item: 'reward', i: 67 }])
    assert.notEqual(spareMedallion(s)?.item, 'reward')
    s.board[67].wanted = true
    assert.deepEqual(roomMedallions(s, calculatePlan(s)), [])
  }
  for (const id of ['reward', 'access', 'gems']) {
    s.board[67] = tile(id)
    assert.deepEqual(roomMedallions(s, calculatePlan(s)), [])
  }
})

test('a full bag suggests just one replaceable copy without silently deleting any', () => {
  const inventory = ['reward', 'upgrade', 'reward', 'lock', 'extra', 'lock']
  const s = { ...initial(), inventory }
  const p = calculatePlan(s)
  assert.ok(['reward', 'extra'].includes(spareMedallion(s, p).item))
  assert.deepEqual(recordPlan(s, p).inventory, inventory)
  assert.equal(spareMedallion({ ...s, inventory: inventory.slice(1) }), null)
  s.inventory = ['add:smithy', 'add:armoury', 'lock', 'reroll', 'add:armoury', 'upgrade']
  assert.equal(spareAfter(s), null, 'the Snake needs both Armouries')
  assert.equal(spareAfter({ ...s, snake: false }).item, 'add:armoury')
  s.inventory = ['lock', 'lock', 'lock', 'upgrade', 'upgrade', 'reroll']
  assert.equal(spareMedallion(s, p).n, 2)
  s.inventory = ['lock', 'lock', 'reroll', 'upgrade', 'upgrade', 'add:garrison']
  assert.equal(spareMedallion(s, p), null)
})

const bridgeCards = ['alchemy', 'alchemy', 'thaumaturge', 'thaumaturge', 'corruption', 'armoury'].map(
  (id) => 'add:' + id,
)

test('Full Temple keeps every Uromoti its Snake still needs', () => {
  const s = { ...initial(), atlasReady: true, inventory: bridgeCards }
  assert.equal(spareAfter(s), null)
  assert.equal(spareMedallion(s, calculatePlan(s)), null)
  s.board[70] = tile('architect')
  assert.equal(spareAfter(s), null)
  assert.equal(spareAfter({ ...s, inventory: [...bridgeCards.slice(0, 5), 'add:synth'] })?.n, 5)
  assert.equal(spareAfter({ ...s, inventory: [...bridgeCards.slice(0, 4), 'add:corruption', 'add:corruption'] })?.n, 5)
})

test('only the Full Temple chain keeps both pairs', () => {
  const s = { ...initial(), atlasReady: true, inventory: bridgeCards }
  for (const mode of [{ rush: true }, { smithies: true }, { snake: false }])
    assert.ok(spareAfter({ ...s, ...mode }), JSON.stringify(mode))
})

test('a fresh limit prompts once, an explicit Off survives reload and Rush can free a slot', () => {
  const s = { ...initial(), inventory: ['waystone', 'lock', 'upgrade', 'extra', 'reward', 'reroll'] }
  s.board[67] = tile('garrison')
  const p = calculatePlan(s)
  assert.ok(medallionUse(s, p).waystone.suggest)
  const next = reload({ ...s, limitSet: true })
  assert.equal(medallionUse(next, p).waystone.suggest, false)
  assert.equal(spareMedallion(next, p), null)
  const rush = { ...s, rush: true }
  assert.equal(spareMedallion(rush).item, 'upgrade')
  const kept = { ...rush, inventory: s.inventory.with(2, 'lock') }
  assert.equal(spareMedallion(kept).item, 'reward', 'one Zantipi stays to try')
  assert.equal(spareMedallion({ ...kept, limitSet: true }).item, 'waystone')
})

test('Try one lasts a single opening, even after refreshing the review', () => {
  const state = reload({
    ...initial(),
    phase: 'review',
    tryOne: true,
    inventory: ['waystone', 'waystone'],
    hand: hand('garrison'),
  })
  const result = recordPlan(state, calculatePlan(state))
  assert.deepEqual(result.waystones, { active: 1, target: 0, remaining: 9 })
  assert.deepEqual(result.inventory, ['waystone'])
  const next = { ...state, ...result, run: null }
  assert.equal(medallionUse(next, calculatePlan(next)).waystone.use, 0)
  assert.equal(next.tryOne, false)
})

test('a skipped reroll stays skipped after a reload and resets on a new hand', () => {
  const s = reload({
    ...initial(),
    snake: false,
    phase: 'review',
    skipReroll: true,
    inventory: ['reroll', 'upgrade'],
    hand: hand('alchemy', 'path'),
  })
  const p = calculatePlan(s)
  assert.equal(p.reroll, false)
  assert.equal(p.board[67].upgraded, true)
  const result = recordPlan(s, p)
  assert.equal(result.skipReroll, false)
  assert.deepEqual(result.inventory, ['reroll'])
})

test('a migrated hand gets a fresh reroll decision while an unchanged review keeps its choices', () => {
  const review = {
    ...initial(), phase: 'review', snake: false, hand: hand('alchemy', 'path'),
    inventory: ['reroll', 'upgrade'], skipReroll: true, tryOne: true,
  }
  assert.equal(calculatePlan(reload(review)).reroll, false)
  const migrated = reload({ ...review, hand: [...review.hand, tile('access')] })
  assert.equal(migrated.phase, 'plan')
  assert.equal(migrated.tryOne, false)
  assert.equal(calculatePlan(migrated).reroll, true)
})

function temple(layout) {
  const board = start()
  for (const entry of layout.trim().split(/\s+/)) {
    const [cell, id, value] = entry.split(':')
    const i = 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
    board[i] = id === 'path' ? tile(id, 1, Number(value ?? 15)) : tile(id, Number(value ?? 1))
  }
  return board
}
const spent = (board) =>
  markSpentUpgrades(board)
    .flatMap((c, i) => (c?.upgraded ? [coord(i)] : []))
    .sort()
    .join(' ')

const framed = `A1:gems A2:gems D2:commander E2:garrison:4 F2:architect B3:path:7 C3:synth D3:generator E3:armoury:2
  B4:path:7 C4:commander:2 D4:path E4:alchemy:2 F4:corruption:4 G4:sacrifice A5:smithy:2 B5:path C5:vault D5:path
  E5:generator:3 F5:thaumaturge A6:golem B6:path:13 D6:path E6:spymaster F6:legion:4 H6:tablets B7:path C7:path
  D7:path F7:armoury G7:garrison:2 B8:path:7 C8:path D8:path:11 E8:path F8:generator E9:path F9:generator I9:reward`

test('a tier the neighbors cannot explain means Quipolatl was already used on that room', () => {
  assert.equal(spent(temple(framed)), 'C4 E2 E4 E5 F4 F6')
  for (const [layout, used] of [
    [
      `H1:tablets D3:smithy E3:armoury:2 H3:architect D4:commander:3 E4:garrison:3 C5:sacrifice D5:garrison:3
       B6:garrison:2 C6:corruption:2 D6:path F6:legion:3 G6:armoury A7:garrison:2 B7:commander:3 C7:alchemy:2
       D7:path:11 E7:path F7:spymaster G7:legion:3 B8:garrison:3 C8:armoury:2 E8:path F8:golem:2 D9:generator
       E9:path F9:vault`,
      'C7 D4 D5',
    ],
    [
      `H2:commander:2 I2:garrison:3 D3:golem E3:path H3:garrison:3 I3:armoury E4:path F4:path:14 G4:path H4:path
       E5:path H5:smithy:3 I5:golem E6:path H6:armoury:2 E7:path C8:thaumaturge D8:corruption:2 E8:path F8:vault
       E9:path`,
      'H5',
    ],
    ['E9:path E8:path D8:synth:3 D7:surgeon:3 F8:thaumaturge:2 G8:sacrifice:2 E7:path F7:generator', ''],
    ['E9:path E8:path D8:spymaster:3 F8:sacrifice:3', ''],
  ])
    assert.equal(spent(temple(layout)), used)
})

test('blue upgrades only go to rooms the game still lets you raise', () => {
  const open = ['A5', 'A6', 'C3', 'D2', 'D3', 'E3', 'E6', 'F5', 'F7', 'F8', 'F9', 'G4', 'G7']
  for (const mode of [{}, { snake: false }, { smithies: true }])
    for (const copies of [1, 2, 4]) {
      const state = { ...initial(), ...mode, phase: 'review', atlasReady: true, progress: true, board: temple(framed) }
      const plan = calculatePlan({ ...state, inventory: Array(copies).fill('upgrade') })
      const targets = plan.spend.map((s) => coord(s.i))
      assert.ok(targets.every((cell) => open.includes(cell)), targets.join(' '))
      if (!mode.smithies) assert.equal(targets.length, copies)
    }
  const state = { ...initial(), phase: 'review', board: temple(framed) }
  assert.equal(recordPlan(state, calculatePlan(state)).board[40].upgraded, true)
})

test('a used room keeps its extra tier when a new neighbor raises it', () => {
  const board = markSpentUpgrades(temple('E9:path E8:path D8:generator:3 C8:thaumaturge'))
  const next = place(board, 57, tile('sacrifice'), 4)
  assert.equal(next[66].t, 4)
  const plan = calculatePlan({ ...initial(), board: next, atlasReady: true, inventory: ['upgrade', 'upgrade', 'upgrade'] })
  assert.ok(plan.spend.length && plan.spend.every((s) => s.i !== 66))
  const unused = { ...initial(), atlasReady: true, inventory: ['upgrade'] }
  unused.board = temple('E9:path E8:path D8:garrison:3')
  assert.deepEqual(calculatePlan(unused).spend, [])
  unused.board[66].upgraded = false
  assert.deepEqual(calculatePlan(unused).spend, [{ n: 0, i: 66 }])
})
