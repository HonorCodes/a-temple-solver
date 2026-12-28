import test from 'node:test'
import assert from 'node:assert/strict'
import {
  afterRun,
  atlasRules,
  chainFor,
  coord,
  defaultFarm,
  eligible,
  forecast,
  future,
  layoutFor,
  linked,
  lootValue,
  options,
  paths,
  place,
  reachable,
  recoveryPlan,
  royalAtRisk,
  snakeGuide,
  solve,
  start,
  tile,
  totals,
  turnCards,
} from './engine.mjs'
import {
  completeRun,
  initial,
  planTurn,
  recordPlan,
  restore,
  runLayout,
  skipFight,
} from './state.mjs'
import { spareMedallion } from './wishes.mjs'
import { applyCapture } from './capture-state.mjs'
import { layoutStatus, roomsIn } from './target.mjs'
import { rebuild } from './connections.mjs'
import { encounterPlan, newEncounter, canMark, planEncounter } from './encounters.mjs'

const state = { ...initial(), atlasReady: true }
const rules = atlasRules(state)
const supply = [
  'add:alchemy',
  'add:alchemy',
  'add:thaumaturge',
  'add:thaumaturge',
  'add:armoury',
  'add:corruption',
]
const road = [67, 66, 65, 64, 55, 46, 37, 28, 19, 10]
const bridge = [70, 61, 52, 43, 34, 25, 16]
const hand = (...ids) => ids.map((id) => tile(id))

test('with Snake off an early Full Temple keeps its bonuses and an opening for the next hand', () => {
  for (const mode of [{}, { atlasReady: true, farm: { ...defaultFarm, target: 30 } }]) {
    const setup = { ...initial(), snake: false, ...mode }
    const cards = hand('path', 'vault', 'corruption', 'corruption')
    const first = planTurn({ ...setup, hand: cards })
    assert.equal(first.moves.length, 4)
    assert.equal(first.board[67]?.id, 'path')
    assert.equal(first.board.filter((c) => c?.id === 'corruption').length, 2)
    assert.ok(first.board.some((c) => c?.id === 'vault'))
    const board = afterRun(first.board, atlasRules(setup)).board
    const next = hand('path', 'garrison', 'smithy', 'alchemy', 'golem', 'vault')
    const active = reachable(board)
    const open = [...options(board, active)]
    for (const card of [...next, tile('generator')])
      assert.ok(
        open.some(([i, near]) => eligible(board, i, card, near, active)),
        card.id,
      )
    const second = planTurn({ ...setup, board, hand: next })
    assert.equal(second.noPlacement, false)
    assert.ok(second.moves.length)
  }
})

test('Full Temple can use its last Path opening to meet the target', () => {
  const cards = hand('path', 'vault', 'corruption', 'corruption')
  const plan = solve(start(), cards, [], { ...defaultFarm, target: 3 })
  assert.deepEqual(plan.skipped, [0])
  for (const i of [67, 75, 77]) assert.ok(['vault', 'corruption'].includes(plan.board[i]?.id))
})

test('every Path shape can keep a route open around a vault and two Corruption Chambers', () => {
  for (const mask of paths) {
    const cards = [...hand('corruption', 'vault', 'corruption'), tile('path', 1, mask)]
    const { board, moves } = solve(start(), cards, [])
    assert.equal(moves.length, 4)
    const i = moves.find((m) => m.index === 3).i
    assert.ok((i === 67 && mask & 4) || (i === 75 && mask & 2) || (i === 77 && mask & 8))
    assert.ok([67, 75, 77, i - 9, i - 1, i + 1].some((j) => !board[j]))
  }
})

test('a save without a usable entrance returns to setup with the hand intact', () => {
  for (const mode of [{}, { rush: true }, { smithies: true }]) {
    for (const entrance of [null, tile('path', 1, 10), tile('path', 1, 5)]) {
      const board = start()
      board[76] = entrance
      board[32] = tile('architect')
      const saved = { ...state, ...mode, board, phase: 'plan', hand: hand('smithy'), inventory: ['upgrade'] }
      const loaded = restore(JSON.stringify(saved))
      assert.equal(loaded.phase, entrance?.mask === 5 ? 'plan' : 'setup')
      assert.equal(loaded.board[32].id, 'architect')
      assert.equal(loaded.hand[0].id, 'smithy')
      assert.deepEqual(loaded.inventory, saved.inventory)
    }
  }
})

function play(board, cards, inventory = []) {
  const plan = planTurn({ ...state, board, hand: cards, inventory })
  const used = new Set()
  let current = board
  for (const { i, index } of plan.moves) {
    const card = plan.cards[index]
    assert.ok(!used.has(index))
    used.add(index)
    const active = reachable(current)
    const near = options(current, active).get(i)
    assert.ok(near && eligible(current, i, card, near), card.id + ' at ' + coord(i))
    current = place(current, i, card, 4)
    const next = reachable(current)
    assert.ok(next.has(i) && [...active].every((j) => next.has(j)))
  }
  assert.ok(!royalAtRisk(current))
  return plan
}
function openingChain(board = start(), opening = [Array(5).fill('path'), Array(5).fill('path')]) {
  if (!board.some((c) => c?.id === 'architect')) board[32] = tile('architect')
  for (const ids of [
    ...opening,
    ['armoury', 'garrison', 'spymaster', 'garrison', 'armoury', 'garrison'],
    ...Array(2).fill(['smithy', 'golem', 'smithy', 'golem', 'smithy', 'golem']),
  ]) {
    const plan = play(board, hand(...ids))
    assert.deepEqual(plan.skipped, [])
    board = afterRun(plan.board, rules).board
  }
  return board
}
function outerChain(board, opening) {
  board = openingChain(board, opening)
  for (let i = 0; i < 2; i++) {
    const plan = play(board, hand('commander', 'garrison', 'commander', 'garrison', 'commander', 'garrison'))
    assert.deepEqual(plan.skipped, [])
    board = afterRun(plan.board, rules).board
  }
  const plan = play(board, hand('armoury'))
  assert.deepEqual(plan.skipped, [])
  return afterRun(plan.board, rules).board
}
function removeRoad(board) {
  for (const i of road.toReversed()) {
    board = afterRun(board, { ...rules, edits: { [i]: null } }).board
    assert.ok(reachable(board).has(69))
  }
  return board
}
function temple(text) {
  const board = start()
  for (const entry of text.trim().split(/\s+/)) {
    const [cell, id, t] = entry.split(':')
    board['ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)] = tile(id, Number(t ?? 1))
  }
  return board
}
const opened = temple(`
  A1:smithy:2 B1:armoury:2 C1:legion:3 D1:spymaster E1:legion:3 F1:armoury G1:garrison:2 A2:golem B2:path
  A3:smithy:2 B3:path A4:golem B4:path F4:architect A5:smithy:2 B5:path A6:golem B6:path A7:smithy:2
  B7:path A8:golem B8:path C8:path D8:path E8:path A9:smithy:2 B9:golem C9:smithy:2 D9:golem
`)
const outer = temple(`
  A1:smithy:2 B1:armoury:2 C1:legion:3 D1:spymaster E1:legion:3 F1:armoury G1:garrison:3 H1:commander:2
  I1:garrison:2 A2:golem B2:path I2:commander:2 A3:smithy:2 B3:path I3:garrison:2 A4:golem B4:path
  F4:architect I4:commander:2 A5:smithy:2 B5:path I5:garrison:2 A6:golem B6:path I6:commander:2
  A7:smithy:2 B7:path I7:garrison:2 A8:golem B8:path C8:path D8:path E8:path G8:armoury I8:commander:2
  A9:smithy:2 B9:golem C9:smithy:2 D9:golem G9:garrison:3 H9:commander:2 I9:garrison:2
`)
const edge = temple(`
  A1:smithy:2 B1:armoury:2 C1:legion:3 D1:spymaster E1:legion:3 F1:armoury G1:garrison:3 H1:commander:2
  I1:garrison:2 A2:golem I2:commander:2 A3:smithy:2 I3:garrison:2 A4:golem F4:architect I4:commander:2
  A5:smithy:2 I5:garrison:2 A6:golem I6:commander:2 A7:smithy:2 I7:garrison:2 A8:golem G8:armoury
  I8:commander:2 A9:smithy:2 B9:golem C9:smithy:2 D9:golem G9:garrison:3 H9:commander:2 I9:garrison:2
`)
const finished = temple(`
  A1:smithy:2 B1:armoury:2 C1:legion:3 D1:spymaster E1:legion:3 F1:armoury G1:garrison:3 H1:commander:2
  I1:garrison:2 A2:golem B2:thaumaturge C2:alchemy:3 D2:thaumaturge E2:alchemy:2 F2:armoury:3 G2:smithy
  H2:armoury:3 I2:commander:2 A3:smithy:2 B3:alchemy:3 H3:alchemy:2 I3:garrison:2 A4:golem B4:thaumaturge
  C4:alchemy:3 D4:thaumaturge E4:alchemy:2 F4:architect H4:thaumaturge I4:commander:2 A5:smithy:2
  H5:sacrifice I5:garrison:2 A6:golem H6:corruption:3 I6:commander:2 A7:smithy:2 H7:thaumaturge
  I7:garrison:2 A8:golem G8:armoury:2 H8:alchemy:2 I8:commander:2 A9:smithy:2 B9:golem C9:smithy:2
  D9:golem G9:garrison:3 H9:commander:2 I9:garrison:2
`)
const joined = edge.map((c, i) => c ?? (bridge.includes(i) ? finished[i] : null))

test('the second Spymaster waits until his Garrison and the next rooms can follow', () => {
  for (const board of [opened, flip(opened)]) {
    const solo = play(board, hand('spymaster'))
    assert.equal(solo.moves.length, 0)
    const cards = hand('spymaster', 'garrison', 'armoury', 'garrison', 'commander', 'garrison')
    for (const plan of [play(board, cards), play(board, cards.slice(0, 5), ['add:garrison'])]) {
      const expected = board === opened ? [7, 8, 17, 26, 35, 44] : [1, 0, 9, 18, 27, 36]
      assert.deepEqual(plan.moves.map((m) => m.i), expected)
      assert.equal(plan.board[expected[1]].id, 'legion')
      assert.deepEqual(afterRun(plan.board, rules).spies, [])
    }
  }
})

function complete(board, limit = 16) {
  const { cells } = layoutFor({ ...state, board, hand: [], inventory: [] })
  for (let turn = 0; turn < limit; turn++) {
    const missing = roomsIn(cells).filter((i) => !board[i])
    if (!missing.length) return { board, turns: turn }
    const need = missing.map((i) => tile(cells[i]))
    const ready = need.filter((card) => {
      const active = reachable(board)
      return [...options(board, active)].some(([i, near]) => cells[i] === card.id && eligible(board, i, card, near, active))
    })
    const cards = [...ready, ...need].slice(0, 4).concat(tile('path'), tile('path'))
    const played = play(board, cards).board
    const loose = played.findIndex((c, i) => c?.id === 'path' && i !== 76 && cells[i] && linked(played, i).length === 1)
    board = afterRun(played, loose < 0 ? rules : { ...rules, edits: { [loose]: null } }).board
  }
  return { board, turns: Infinity }
}

function snakeRooms(board) {
  const { cells } = layoutFor({ ...state, board, hand: [], inventory: [] })
  return layoutStatus(board, cells).done
}

test('with the rooms it needs, the Snake fills up and ends at the Architect', () => {
  const fresh = start()
  fresh[32] = tile('architect')
  for (const board of [fresh, opened, flip(opened)]) {
    const done = complete(board, 40)
    assert.ok(snakeRooms(done.board) >= 42, snakeRooms(done.board) + ' rooms')
    assert.ok(reachable(done.board).has(done.board.findIndex((c) => c?.id === 'architect')))
  }
  const last = complete(joined, 12)
  assert.equal(snakeRooms(last.board), 49)
  assert.ok(reachable(last.board).has(32))
})

test('the hint counts the rooms that are in place', () => {
  const fresh = start()
  fresh[32] = tile('architect')
  assert.equal(snakeGuide(fresh, state).label, 'Build your Snake · 0 of 49')
  assert.equal(snakeGuide(edge, state).label, 'Build your Snake · 31 of 49')
  assert.equal(snakeGuide(joined, state).label, 'Build your Snake · 38 of 49')
  assert.equal(snakeGuide(finished, state).label, 'Keep the Architect alive')
  const elsewhere = finished.slice()
  elsewhere[32] = null
  elsewhere[50] = tile('architect')
  assert.equal(snakeGuide(elsewhere, state).label, 'Snake complete')
  assert.ok(skipFight(elsewhere, state, 'architect'))
})

test('only Snake reserves the road and the room target never disables it', () => {
  const board = start()
  board[67] = tile('architect')
  const offer = { ...newEncounter('console', true), tiles: [75, 77], cards: hand('reward') }
  const pick = (target, mode = {}) =>
    encounterPlan(board, offer, true, false, atlasRules({ ...state, ...mode }), { ...defaultFarm, target })
      .moves[0].i
  assert.equal(pick(50), 77)
  assert.equal(pick(20), 77)
  assert.equal(pick(50, { smithies: true }), 75)
  assert.equal(pick(50, { snake: false }), 75)
})

test('stored rooms close the link between both arms and wait when they have no place', () => {
  assert.equal(edge[69].id, 'armoury')
  assert.equal(spareMedallion({ ...state, board: edge, inventory: supply }), null)
  const linked7 = play(edge, hand('sacrifice'), supply)
  assert.deepEqual(linked7.moves.map((m) => m.i), bridge)
  assert.deepEqual(linked7.spend.map((m) => m.n).sort(), [0, 1, 2, 3, 4, 5])
  assert.deepEqual([70, 25].map((i) => linked7.board[i].t), [2, 2])
  for (let n = 0; n < supply.length; n++) {
    const short = supply.filter((_, k) => k !== n)
    const plan = play(edge, hand('sacrifice'), short)
    for (const { i, n: slot } of plan.spend) assert.equal(finished[i]?.id, short[slot].slice(4))
  }
  assert.equal(reachable(finished).size, 51)
  assert.ok(skipFight(finished, state, 'architect'))
  assert.ok(!skipFight(finished, { ...state, rush: true }, 'architect'))
})

test('a finished chain keeps its full entrance-to-Architect distance in plans and previews', () => {
  const board = structuredClone(finished)
  const plan = play(board, hand('path', 'path', 'garrison', 'commander', 'alchemy', 'thaumaturge'), [
    'upgrade',
    'upgrade',
  ])
  for (const next of [plan.board, future(board, { ...defaultFarm, target: 60 }, rules).board]) {
    const distance = new Map([[76, 0]])
    for (const [i, n] of distance)
      for (const j of linked(next, i)) if (!distance.has(j)) distance.set(j, n + 1)
    assert.equal(distance.get(32), 50)
  }
  for (const i of [70, 25]) assert.equal(plan.board[i].t, 2)
  assert.deepEqual(board, finished)
})
test('all single breaks in a 49-room chain reconnect with a replacement and two four-way Paths', () => {
  const cut = finished.flatMap((c, i) => (c && ![32, 76].includes(i) ? [i] : []))
  assert.equal(cut.length, 49)
  for (const i of cut) {
    const broken = afterRun(finished, { ...rules, edits: { [i]: null } }).board
    assert.ok(!reachable(broken).has(32))
    const id = finished[i].id === 'legion' ? 'garrison' : finished[i].id
    const plan = play(broken, hand(id, 'path', 'path'))
    assert.ok(reachable(plan.board).has(32), coord(i))
    assert.ok(
      cut.every((j) => j === i || reachable(plan.board).has(j)),
      coord(i),
    )
  }
})

test('temporary Paths can only be sacrificed when offered and the chain survives', () => {
  const board = play(outer, hand('sacrifice'), supply).board
  const offer = { ...newEncounter('altar', true), tiles: [10, 76, 0] }
  assert.ok(canMark(board, 'altar', 10))
  assert.ok(!canMark(board, 'altar', 76))
  const proposal = encounterPlan(board, offer, true)
  assert.deepEqual(
    proposal.moves.map((m) => m.i),
    [10],
  )
  assert.equal(proposal.board[43].t, 2)
  assert.equal(proposal.board[10], null)
  const broken = board.slice()
  broken[0] = null
  assert.deepEqual(encounterPlan(broken, offer, true).moves, [])
  const worn = board.slice()
  worn[10] = { ...board[10], converted: true }
  assert.ok(canMark(worn, 'altar', 10))
  assert.deepEqual(encounterPlan(worn, offer, true).moves, proposal.moves)
})

test('an old invalid medallion does not erase a temple or create a Sacrificial Chamber', () => {
  const inventory = ['add:sacrifice', 'add:armoury', 'reroll']
  const restored = restore(JSON.stringify({ ...state, phase: 'review', board: edge, inventory }))
  assert.deepEqual(restored.inventory, ['add:armoury', 'reroll'])
  assert.equal(restored.phase, 'plan')
  assert.equal(restored.board[69].id, 'armoury')
  assert.deepEqual(
    turnCards([], inventory).map((c) => c.id),
    ['armoury'],
  )
})

test('a poor opening still leaves the first tiles of the Snake free', () => {
  const board = start()
  board[37] = tile('architect')
  const plan = play(board, hand('vault', 'armoury', 'synth', 'synth'), ['lock', 'upgrade', 'extra', 'lock', 'upgrade'])
  assert.ok(plan.moves.length)
  assert.equal(plan.board[67], null)
  assert.equal(plan.board[75], null)
  const { cells } = layoutFor({ ...state, board: plan.board, hand: [], inventory: [] })
  for (const { i, index } of plan.moves) assert.ok(!cells[i] || cells[i] === plan.cards[index].id)
})

test('the Snake builds around any number of Paths, other strategies clear a cross of sixteen first', () => {
  const farm = { ...defaultFarm, history: Array(3).fill({ before: 0, sent: 0, kept: 0 }) }
  const middle = [67, 58, 49, 40, 31, 22, 13, 4]
  for (const used of [road, middle, [...middle, 36, 37, 38, 39, 41, 42, 43, 44, 65, 66, 68, 69, 56, 47, 60, 51]]) {
    const board = start()
    for (const i of used) board[i] = tile('path')
    assert.equal(recoveryPlan(board, farm, rules), null)
    const plan = play(board, hand('garrison', 'smithy', 'golem', 'armoury', 'path', 'path'))
    assert.ok(plan.moves.length >= 4, used.length + ' Paths')
    assert.match(snakeGuide(board, { ...state, farm }).label, /^Build your Snake/)
  }
  for (const mode of [{ smithies: true }, { snake: false }]) {
    assert.equal(recoveryPlan(crossRoads(), farm, atlasRules({ ...state, ...mode }))?.action, 'rush')
    assert.equal(snakeGuide(crossRoads(), { ...state, ...mode }), null)
  }
  assert.equal(snakeGuide(crossRoads(), { ...state, rush: true }), null)
})

test('every Path mask respects the entrance and an established alternative route', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31]) board[i] = tile('path')
  board[30] = tile('garrison')
  board[29] = tile('commander')
  board[28] = tile('garrison')
  board[27] = tile('architect')
  for (const mask of paths) {
    const entry = play(start(), [tile('path', 1, mask)])
    if (mask & 12) assert.equal(entry.moves.length, 1)
    for (const { i } of entry.moves) assert.ok(mask & { 67: 4, 75: 2, 77: 8 }[i], coord(i))
    for (const mode of [{}, { smithies: true }, { rush: true }]) {
      const hand = [tile('path', 1, mask), tile('garrison'), tile('smithy')]
      const plan = planTurn({ ...state, board, hand, ...mode })
      const active = reachable(plan.board)
      assert.ok([...reachable(board)].every((i) => active.has(i)))
      for (const { index, i } of plan.moves)
        if (index === 0) {
          assert.ok([i - 9, i + 1, i + 9, i - 1].some((j, n) => board[j]?.id === 'path' && mask & (1 << n)))
        }
    }
  }
})

test('Smithies puts a paying forge ahead of two tier II rooms on an established layout', () => {
  for (const mask of [5, 15]) {
    const board = start()
    board[67] = tile('path', 1, mask)
    board[58] = { ...tile('path', 1, 5), converted: true }
    board[57] = tile('smithy')
    board[68] = tile('commander')
    for (const cards of [hand('smithy', 'golem', 'generator'), hand('generator', 'golem', 'smithy')]) {
      const plan = planTurn({ ...state, smithies: true, board, hand: cards })
      assert.equal(plan.board.filter((c) => c?.id === 'smithy' && c.t === 3).length, mask === 5 ? 1 : 2)
      assert.ok(
        [...options(plan.board, reachable(plan.board))].some(([i, near]) =>
          eligible(plan.board, i, tile('path'), near),
        ),
      )
    }
  }
})

test('extra supports cannot replace a tier IV medallion', () => {
  for (const upgraded of [false, true]) {
    const board = start()
    board[40] = { ...tile('commander'), upgraded }
    for (const i of [31, 39, 41]) board[i] = tile('garrison')
    assert.equal(place(board, 49, tile('garrison'), 4)[40].t, upgraded ? 4 : 3)
    const works = start()
    works[67] = tile('path')
    works[58] = { ...tile('golem'), upgraded }
    for (const i of [66, 68]) works[i] = tile('generator')
    assert.equal(place(works, 75, tile('generator'), 4)[58].t, upgraded ? 4 : 3)
  }
})

test('ordinary losses change neither the next step nor the finished chain', () => {
  const board = start()
  board[32] = tile('architect')
  for (const i of [67, 66, 65, 64]) board[i] = tile('path')
  const cards = hand('alchemy', 'garrison', 'commander', 'path', 'smithy')
  const history = [5, 6, 7].map((before) => ({ before, sent: before + 3, kept: before + 1 }))
  const farm = { ...defaultFarm, history }
  for (const pace of [defaultFarm, farm]) {
    const plan = planTurn({ ...state, farm: pace, board, hand: cards })
    assert.ok(plan.moves.length >= 3)
    assert.match(snakeGuide(plan.board, { ...state, farm: pace }).label, /^Build your Snake/)
  }
  assert.ok(skipFight(finished, { ...state, farm }, 'architect'))
})

function distance(board, boss) {
  const seen = new Map([[76, 0]])
  for (const [i, n] of seen) for (const j of linked(board, i)) if (!seen.has(j)) seen.set(j, n + 1)
  return seen.get(boss)
}

function flip(board) {
  return board.map((_, i) => board[i + 8 - 2 * (i % 9)])
}

test('the Snake ends at F4 wherever the Architect stands, and a mirrored one at D4', () => {
  for (const boss of [30, 32, 20, 5]) {
    const board = start()
    board[boss] = tile('architect')
    assert.equal(layoutFor({ ...state, board, hand: [], inventory: [] }).cells.indexOf('architect'), 32)
  }
  const mirrored = flip(edge)
  assert.equal(layoutFor({ ...state, board: mirrored, hand: [], inventory: [] }).cells.indexOf('architect'), 30)
  const connection = play(mirrored, hand('sacrifice'), supply)
  assert.deepEqual(connection.moves.map((m) => coord(m.i)), ['B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2'])
  assert.ok(skipFight(flip(finished), state, 'architect'))
})

function smithyChain(mirrored) {
  let board = start()
  const boss = mirrored ? 32 : 30
  board[boss] = tile('architect')
  const turn = (...ids) => {
    const plan = play(board, hand(...ids))
    assert.deepEqual(plan.skipped, [], ids.join(' '))
    board = afterRun(plan.board, rules).board
  }
  const lose = (...cells) => {
    const edits = {}
    for (const i of cells) {
      const j = mirrored ? i + 8 - 2 * (i % 9) : i
      assert.equal(board[j].id, 'path', coord(j))
      edits[j] = null
    }
    board = afterRun(board, { ...rules, edits }).board
  }
  board[67] = tile('path')
  board[mirrored ? 66 : 68] = tile('generator')
  board[mirrored ? 65 : 69] = tile('thaumaturge')
  turn('alchemy', 'armoury', 'garrison')
  assert.equal(board[mirrored ? 66 : 68].id, 'generator')
  turn('spymaster', 'garrison', 'armoury', 'smithy', 'golem', 'smithy')
  turn(...Array(6).fill('path'))
  turn(...Array(6).fill('path'))
  assert.ok(skipFight(board, state, 'architect'))
  assert.equal(recoveryPlan(board, defaultFarm, rules), null)
  turn('sacrifice', 'thaumaturge', 'alchemy', 'armoury', 'smithy', 'golem')
  turn('smithy', 'thaumaturge', 'alchemy', 'armoury', 'smithy', 'golem')
  turn('smithy', 'golem', 'smithy')
  turn('golem', 'smithy', 'golem', 'golem', 'smithy', 'golem')
  turn('smithy', 'golem', 'smithy', 'golem', 'smithy')
  assert.equal(snakeGuide(board, state).label, 'Leave lost Paths empty')
  const altar = encounterPlan(board, { ...newEncounter('altar', true), tiles: [49, 67] }, true)
  assert.deepEqual(
    altar.moves.map((m) => m.i),
    [49],
  )
  board = altar.board
  lose(58)
  turn('corruption')
  lose(16, 15, 14, 10, 11, 12, 13, 22)
  turn('armoury', 'garrison', 'commander', 'garrison', 'commander')
  turn('garrison', 'commander', 'garrison', 'commander', 'garrison')
  lose(31, 40)
  return board
}

const follows = (board) => !!layoutFor({ ...state, board, hand: [], inventory: [] })

test('side rooms and lost tiles never make a Snake look like another chain', () => {
  const young = temple(`
    E8:path D9:golem C9:smithy F9:garrison F8:commander D8:smithy D7:golem E7:path F7:armoury C8:path B8:vault
    F4:architect
  `)
  assert.ok(follows(young))
  young[73] = { ...tile('path'), converted: true }
  assert.ok(follows(young), 'a room that turned into a Path changes nothing')
  for (const board of [opened, outer, edge, finished, flip(edge), flip(finished)]) assert.ok(follows(board))
})

test('a Snake with a few lost tiles goes on, one full of them builds around what is left', () => {
  const lose = (board, cells) =>
    board.map((c, i) => (cells.includes(coord(i)) ? { ...tile('path'), converted: true } : c))
  assert.ok(follows(lose(finished, ['A5', 'E1', 'I5', 'E2'])))
  assert.ok(follows(lose(temple('E8:path D9:golem C9:smithy B9:golem F4:architect'), ['C9'])))
  const worn = ['A3', 'A5', 'A7', 'C9', 'C1', 'E1', 'G1', 'I2', 'I4', 'I6']
  assert.ok(!follows(lose(edge, worn)))
  assert.equal(snakeGuide(lose(edge, worn), state).label, 'Keep building on your chain')
  assert.ok(follows(edge.map((c, i) => (worn.includes(coord(i)) ? rebuild(tile('path')) : c))), 'old road is no lost room')
})

test('temples that hold another chain keep building on it', () => {
  const free = temple(`
    E8:path E7:path D8:garrison C8:commander G8:smithy F8:golem H8:golem H7:smithy G7:generator F7:path
    E6:path D6:alchemy C6:thaumaturge E5:path E4:garrison F4:architect
  `)
  assert.ok(!follows(free))
  assert.equal(snakeGuide(free, state).label, 'Keep building on your chain')
  const center = temple(`
    E8:path E7:path E6:path E5:path D8:garrison D7:commander D6:garrison F8:smithy F7:golem F6:armoury C3:architect
  `)
  assert.ok(!follows(center), 'none of these rooms belongs to the Snake')
  const forges = smithyChain(false)
  assert.ok(!follows(forges))
  const cut = forges.slice()
  cut[67] = { ...tile('path'), converted: true }
  cut[68] = null
  assert.ok(reachable(cut).size < 6)
  assert.ok(!follows(cut), 'the rooms that lost their way in still count')
})

test('a finished chain gets enough side rooms to take the losses for it', () => {
  const paths = Array(6).fill(tile('path'))
  const add = (board) => {
    const next = planTurn({ ...state, board, hand: paths }).board
    assert.equal(distance(next, 32), 50)
    return next
  }
  const sides = (board) => reachable(board).size - reachable(finished).size
  assert.ok(sides(add(finished)) >= 4)
  const enough = add(add(add(finished)))
  assert.equal(sides(add(enough)), sides(enough), 'and stops when there are plenty')
})

test('a room that fits once a side room opened its tile is not left in hand', () => {
  const board = start()
  board[32] = tile('architect')
  const plan = play(board, hand('alchemy', 'thaumaturge', 'corruption', 'sacrifice', 'armoury', 'path'))
  assert.equal(plan.board[69]?.id, 'armoury')
})

test('the solver never cuts the way to a connected Architect short', () => {
  const mixed = [tile('path', 1, 3), tile('smithy'), tile('path', 1, 11), tile('synth'), tile('golem'), tile('thaumaturge')]
  for (const [board, boss] of [[finished, 32], [flip(finished), 30]])
    for (const cards of [mixed, hand('path', 'path', 'path', 'garrison')])
      assert.equal(distance(play(board, cards).board, boss), 50)
})

test('Paths lead back to a part of the chain that is cut off', () => {
  for (const cell of [10, 13, 25, 34]) {
    const broken = finished.slice()
    broken[cell] = null
    assert.ok(!reachable(broken).has(32), coord(cell))
    assert.ok(reachable(play(broken, hand('path', 'path', 'path', 'path')).board).has(32), coord(cell))
  }
})

test('the right room goes in even when the tile beside it can no longer be filled', () => {
  const board = finished.slice()
  board[36] = board[27] = null
  const plan = play(board, hand('smithy', 'golem', 'path', 'path'))
  assert.equal(plan.board[36]?.id, 'smithy')
  assert.ok(reachable(plan.board).has(32))
})

test('a stored Royal Access does not keep the Architect in the way', () => {
  const board = start()
  board[67] = tile('architect')
  board[20] = tile('access')
  assert.equal(snakeGuide(board, state).label, 'Move the Architect')
  assert.equal(skipFight(board, state, 'architect'), false)
})

test('the center is free to use while the Architect stays somewhere else', () => {
  const board = edge.slice()
  board[32] = null
  board[20] = tile('architect')
  const { board: next } = complete(board, 16)
  assert.equal(next[31]?.id, 'alchemy')
  assert.equal(next[20].id, 'architect')
  assert.ok(snakeRooms(next) >= 45, snakeRooms(next) + ' rooms')
})

test('existing Generator chains can finish in either direction', () => {
  for (const mirrored of [false, true]) {
    const board = smithyChain(mirrored)
    const boss = mirrored ? 32 : 30
    assert.equal(board.filter((c) => c?.id === 'smithy').length, 12)
    assert.equal(board.filter((c) => c?.id === 'golem').length, 10)
    assert.equal(board.filter((c) => c?.id === 'legion').length, 2)
    assert.equal(reachable(board).size, 51)
    assert.equal(distance(board, boss), 50)
    assert.equal(snakeGuide(board, state).label, 'Keep the Architect alive')
    assert.ok(skipFight(board, state, 'architect'))
    assert.equal(distance(future(board, { ...defaultFarm, target: 60 }, rules).board, boss), 50)
    assert.equal(
      distance(play(board, hand('path', 'garrison', 'smithy', 'armoury', 'thaumaturge')).board, boss),
      50,
    )
  }
})

test('Generator cards in hand cannot redirect a new Snake after a reload', () => {
  const board = start()
  board[30] = tile('architect')
  board[67] = tile('path', 1, 6)
  const cards = hand('generator', 'thaumaturge', 'alchemy')
  const saved = restore(JSON.stringify({ ...state, phase: 'plan', board, hand: cards }))
  assert.equal(snakeGuide(saved.board, saved).label, 'Build your Snake · 0 of 49')
  assert.notEqual(planTurn(saved).board[68]?.id, 'generator')
  for (const entry of [{ ...tile('path'), converted: true }, tile('path', 1, 5)]) {
    board[67] = entry
    const result = play(board, cards)
    assert.notEqual(result.board[68]?.id, 'generator')
    assert.notEqual(snakeGuide(board, { ...state, hand: cards }).label, 'Build toward F8')
  }
})

test('a legal single-card repair keeps all 50 steps even when spare cards offer shortcuts', () => {
  const smithies = smithyChain(false)
  for (const original of [finished, smithies, flip(finished), flip(smithies)]) {
    const boss = original.findIndex((c) => c?.id === 'architect')
    let legal = 0
    for (const [i, c] of original.entries()) {
      if (!c || i === 76 || i === boss) continue
      const b = afterRun(original, { ...rules, edits: { [i]: null } }).board
      const active = reachable(b)
      const near = options(b, active).get(i)
      const card = tile(c.id === 'legion' ? 'garrison' : c.id)
      const cards = [card, tile('path'), tile('path')]
      if (
        !near ||
        ![...cards, tile('armoury')].some(
          (x) => eligible(b, i, x, near, active) && distance(place(b, i, x, 4), boss) === 50,
        )
      )
        continue
      legal++
      const result = play(b, cards, ['upgrade', 'lock', 'add:armoury'])
      assert.equal(distance(result.board, boss), 50, coord(i) + ' to ' + coord(boss))
    }
    assert.ok(legal >= 40)
  }
})

test('the future route shows the rest of the Snake around the Paths that are there', () => {
  const board = start()
  board[30] = tile('architect')
  for (const i of [67, 58, 49]) board[i] = tile('path')
  const preview = planTurn({ ...state, board, hand: null, inventory: [] })
  assert.equal(preview.board[1].id, 'armoury')
  assert.ok(preview.steps.length >= 45)
  assert.equal(new Set(preview.steps.map((m) => m.i)).size, preview.steps.length)
  for (const { i, card } of preview.steps) assert.equal(board[i], null, card.id)
  const small = planTurn({ ...state, board, hand: null, inventory: [], farm: { ...defaultFarm, target: 5 } })
  assert.equal(small.steps.length, 5)
  assert.equal(spareMedallion({ ...state, board, inventory: supply }), null)
})

test('the Smithy chain keeps its pairs and lets go of a medallion it cannot use', () => {
  const board = start()
  board[30] = tile('architect')
  board[67] = tile('path')
  board[68] = tile('generator')
  board[69] = tile('thaumaturge')
  const inventory = ['add:golem', 'add:golem', 'add:smithy', 'add:smithy', 'upgrade', 'lock']
  const saved = { ...state, board, inventory }
  assert.equal(spareMedallion(saved), null)
  assert.equal(spareMedallion({ ...saved, inventory: inventory.with(5, 'reward') })?.n, 5)
  for (const mode of [{ rush: true }, { smithies: true }, { snake: false }])
    assert.equal(snakeGuide(board, { ...saved, ...mode }), null)
})

test('new and older temples start with Snake on and only the Atlas bonuses they earned', () => {
  const saved = initial()
  assert.ok(saved.snake)
  assert.equal(saved.bannerDismissed, false)
  delete saved.snake
  delete saved.bannerDismissed
  saved.board[31] = tile('architect')
  saved.hand = hand('path', 'path', 'path')
  saved.farm = { ...saved.farm, target: 20 }
  const loaded = restore(JSON.stringify(saved))
  assert.ok(loaded.snake)
  assert.equal(loaded.bannerDismissed, false)
  assert.deepEqual(atlasRules(loaded), { snake: true, fullAtlas: false, cap: 3, retention: 0 })
  const opening = planTurn(loaded)
  assert.equal(opening.moves.length, 3)
  assert.equal(chainFor(opening.board, { ...loaded, phase: 'review' }).plan.anchor, 32)
  const flexible = restore(JSON.stringify({ ...loaded, bannerDismissed: true, snake: false, atlasReady: true }))
  assert.ok(flexible.bannerDismissed)
  assert.equal(flexible.snake, false)
  assert.equal(snakeGuide(flexible.board, flexible), null)
  assert.equal(atlasRules(flexible).cap, 4)
  assert.deepEqual(planTurn(flexible).moves.map((m) => coord(m.i)), ['E8'])
  assert.deepEqual(flexible.board, loaded.board)
  assert.deepEqual(flexible.hand, loaded.hand)
})

test('all central Architect positions keep the opening through the review, even with Generator cards', () => {
  for (let row = 2; row < 7; row++) {
    for (let col = 2; col < 7; col++) {
      const s = initial()
      s.board[9 * row + col] = tile('architect')
      s.hand = hand('path', 'generator', 'thaumaturge', 'alchemy', 'armoury', 'garrison')
      for (const atlasReady of [false, true]) {
        const current = { ...s, atlasReady, phase: 'plan' }
        assert.match(snakeGuide(current.board, current).label, /^Build your Snake/)
        const plan = planTurn(current)
        assert.ok(plan.moves.length >= 4)
        const review = chainFor(plan.board, { ...current, phase: 'review' })
        assert.equal(review.plan.anchor, 32)
        assert.equal(review.plan.forges, false)
        assert.equal(review.adaptive, false)
      }
    }
  }
})

test('a temporary vault on the perimeter keeps the road open and saves the reroll for a worse hand', () => {
  for (const i of [2, 4, 27, 30, 43, 70]) {
    const s = initial()
    s.board[32] = tile('architect')
    s.board[i] = tile('reward')
    s.hand = hand('path')
    s.inventory = ['reroll']
    const plan = planTurn(s)
    assert.equal(plan.moves.length, 1)
    assert.equal(plan.reroll, false)
    assert.deepEqual(plan.spend, [])
    assert.match(snakeGuide(plan.board, s).label, /^Build your Snake/)
  }
})

test('the Architect only has to move while he blocks the way and there is little to lose', () => {
  const board = start()
  board[20] = tile('architect')
  for (const i of road) board[i] = tile('path')
  assert.ok(reachable(board).has(20))
  assert.ok(skipFight(board, state, 'architect'))
  assert.equal(skipFight(board, { ...state, rush: true }, 'architect'), false)
  for (const boss of [67, 75, 1, 63]) {
    const early = start()
    early[boss] = tile('architect')
    assert.equal(skipFight(early, state, 'architect'), false, coord(boss))
    assert.equal(snakeGuide(early, state).label, 'Move the Architect', coord(boss))
  }
  for (const boss of [20, 61]) {
    const mature = outer.slice()
    mature[32] = null
    mature[boss] = tile('architect')
    assert.ok(skipFight(mature, state, 'architect'), 'a grown Snake is worth more than his place')
    assert.match(snakeGuide(mature, state).label, /^Build your Snake/)
  }
})

test('the seven-room link takes the rooms that belong there and no others', () => {
  const almost = outer.slice()
  almost[69] = null
  const extra = play(almost, hand('armoury', 'alchemy'))
  assert.equal(extra.board[69]?.id, 'armoury')
  for (const i of bridge) assert.ok(!extra.board[i] || extra.board[i].id === finished[i].id, coord(i))
  const linkedUp = play(extra.board, hand('sacrifice', 'armoury', 'alchemy'), supply)
  for (const i of bridge) assert.ok(!linkedUp.board[i] || linkedUp.board[i].id === finished[i].id, coord(i))
  assert.ok(bridge.filter((i) => linkedUp.board[i]).length >= 5)
})

test('a gap of three edge rooms closes within two hands', () => {
  const board = outer.slice()
  for (const i of [72, 73, 74]) board[i] = null
  const first = play(board, hand('smithy'))
  assert.equal(first.moves.length, 1)
  assert.ok([72, 74].includes(first.moves[0].i))
  const second = play(first.board, hand('golem', 'smithy'))
  assert.deepEqual([72, 73, 74].map((i) => second.board[i]?.id), ['smithy', 'golem', 'smithy'])
})

function centerRoad() {
  const board = start()
  for (const [i, mask] of [[67, 15], [58, 15], [49, 7], [40, 13], [31, 15], [22, 15], [13, 15]])
    board[i] = tile('path', 1, mask)
  board[28] = tile('architect')
  return board
}

function crossRoads() {
  const board = centerRoad()
  for (const i of [4, 36, 37, 38, 39, 40, 41, 42, 43, 44]) board[i] = tile('path')
  return board
}

function afterBoss(board, lost, boss = 28, atziri = false, mode = {}) {
  const saved = { ...state, ...mode, board, phase: 'plan', rush: true, recovering: true, hand: hand('path') }
  const plan = planTurn(saved)
  assert.equal(plan.route.ready, true)
  const entered = { ...saved, ...recordPlan(saved, plan) }
  assert.equal(entered.run.step, atziri ? 'atziri' : 'architect')
  entered.run = { ...entered.run, step: 'update', architectDefeated: !atziri, atziri }
  const edits = Object.fromEntries(lost.map((i) => [i, null]))
  if (!atziri) edits[boss] = tile('architect')
  const matched = applyCapture(entered, { board: edits })
  const result = runLayout(matched)
  assert.equal(result.needsArchitect, false)
  for (const i of lost) assert.equal(result.board[i], null)
  return restore(JSON.stringify({ ...matched, ...completeRun(matched, result.board) }))
}

test('Full Temple builds on after a Rush up the middle instead of asking for another one', () => {
  const board = centerRoad()
  board[73] = tile('reward')
  board[12] = tile('thaumaturge')
  board[4] = tile('commander', 2)
  board[5] = tile('transcendent', 2)
  board[6] = tile('synth')
  for (const atlasReady of [false, true]) {
    const saved = { ...state, board, atlasReady, phase: 'plan' }
    const advice = recoveryPlan(board, saved.farm, atlasRules(saved))
    assert.notEqual(advice?.action, 'rush')
    const cards = hand('path', 'garrison', 'armoury', 'smithy')
    const plan = planTurn({ ...saved, hand: cards })
    assert.ok(plan.moves.length >= 3)
    assert.ok([13, 31].every((i) => plan.board[i].id === 'path'))
    const rush = planTurn({
      ...saved, rush: true, recovering: true,
      hand: hand('garrison', 'commander', 'alchemy', 'vault', 'armoury'),
      inventory: ['add:garrison', 'add:garrison', 'upgrade'],
    })
    assert.deepEqual(rush.moves.map((m) => coord(m.i)), ['D4', 'C4'])
    assert.ok(reachable(rush.board).has(28))
    const gap = board.slice()
    gap[13] = null
    const repaired = planTurn({ ...saved, board: gap, hand: hand('path', 'alchemy') })
    assert.ok(reachable(repaired.board).has(6) || reachable(repaired.board).has(12))
    gap[4] = gap[5] = gap[6] = null
    const compatible = planTurn({ ...saved, board: gap, hand: hand('path', 'alchemy') })
    assert.equal(compatible.board[13].id, 'alchemy')
    assert.ok(reachable(compatible.board).has(12))
  }
})

test('a Path on a Snake tile stays on the board until the game clears it', () => {
  const board = centerRoad()
  board[13] = board[22] = board[28] = null
  board[30] = tile('architect')
  const plan = play(board, hand('path', 'garrison', 'armoury', 'smithy'))
  assert.equal(plan.moves.length, 4)
  assert.equal(afterRun(plan.board, rules).board[31].id, 'path')
  assert.equal(recoveryPlan(board, defaultFarm, rules), null)
  assert.match(snakeGuide(board, state).label, /^Build your Snake/)
  const cleared = plan.board.map((c, i) => (i === 31 ? null : c))
  const next = play(cleared, hand('alchemy'))
  assert.ok(!next.board[31] || next.board[31].id === 'alchemy')
})

test('Snake chooses an offered blocking Path over a spare and rejects a cut that strands a room', () => {
  const board = centerRoad()
  board[13] = board[22] = null
  board[68] = tile('sacrifice')
  board[77] = tile('path')
  const event = { ...newEncounter('altar', true), tiles: [77, 31] }
  const solve = () => encounterPlan(board, event, true, false, rules)
  assert.deepEqual(solve().moves.map((m) => coord(m.i)), ['E4'])
  board[22] = tile('garrison')
  assert.deepEqual(solve().moves.map((m) => coord(m.i)), ['F9'])
  event.tiles = [31]
  assert.deepEqual(solve().moves, [])
})

test('a long road to the Architect does not count as a long chain of rooms', () => {
  const board = start()
  const road = [75, 74, 73, 72, 63, 54, 55, 56, 57, 58, 59, 60, 61, 62, 53, 44,
    43, 42, 41, 40, 39, 38, 37, 36, 27, 18, 19, 20, 21, 22, 23, 24]
  for (const i of road) board[i] = tile('path')
  board[25] = tile('architect')
  assert.equal(distance(board, 25), 33)
  assert.equal(skipFight(board, state, 'architect'), false)
  assert.equal(snakeGuide(board, state).label, 'Move the Architect')
  assert.equal(recoveryPlan(board, defaultFarm, atlasRules({ ...state, snake: false }))?.action, 'rush')
})

function* pathLosses(paths, limit, from = 0, lost = []) {
  yield lost
  if (lost.length === limit) return
  for (let j = from; j < paths.length; j++) yield* pathLosses(paths, limit, j + 1, [...lost, paths[j]])
}

test('temporary Rush does not refill a cleared slot unless the boss route needs it', () => {
  const cross = crossRoads()
  const dense = start()
  for (let i = 27; i <= 62; i++) dense[i] = tile('path')
  dense[67] = tile('path')
  dense[30] = tile('architect')
  const flexible = { snake: false }
  for (const [board, limit] of [[cross, 4], [dense, 2]]) {
    assert.equal(recoveryPlan(board, defaultFarm, atlasRules({ ...state, ...flexible }))?.action, 'rush')
    const boss = board.findIndex((c) => c?.id === 'architect')
    const paths = board.flatMap((c, i) => i !== 76 && c?.id === 'path' ? [i] : [])
    for (const lost of pathLosses(paths, limit)) {
      const label = lost.map(coord).join(', ') || 'No loss'
      const saved = afterBoss(board, lost, boss, false, flexible)
      if (!lost.length) assert.ok(saved.rush && saved.recovering, label)
      if (!saved.rush) continue
      const next = planTurn({ ...saved, hand: hand('path') })
      const active = reachable(saved.board)
      assert.equal(next.moves.length, active.has(boss) ? 0 : 1, label)
      if (!active.has(boss)) {
        const { i } = next.moves[0]
        const near = options(saved.board, active).get(i)
        assert.ok(near && eligible(saved.board, i, tile('path'), near, active), label)
        assert.ok(reachable(next.board).has(i), label)
      }
      if (lost.length === 1) assert.ok(reachable(next.board).has(boss), label)
    }
  }
  const saved = afterBoss(cross, [13], 28, false, flexible)
  const manual = planTurn({ ...saved, recovering: false, hand: hand('path') })
  assert.equal(manual.board[13]?.id, 'path')
  cross[21] = tile('access')
  assert.ok(afterBoss(cross, [36], 28, true, flexible).recovering)
  assert.equal(afterBoss(cross, [4, 13, 22, 31, 36, 43, 44], 28, true, flexible).rush, false)
})

test('stray Paths from a cross never stop the Snake from growing', () => {
  let saved = afterBoss(crossRoads(), [4, 13, 31, 36, 43, 44], 32)
  assert.equal(saved.rush, false)
  let before = snakeRooms(saved.board)
  for (let turn = 0; turn < 3; turn++) {
    saved.hand = hand('path', 'garrison', 'smithy', 'golem', 'armoury', 'commander')
    const plan = planTurn(saved)
    const entered = { ...saved, ...recordPlan(saved, plan) }
    saved = { ...entered, ...completeRun(entered, runLayout(entered).board) }
    assert.ok(snakeRooms(saved.board) > before, 'turn ' + turn)
    before = snakeRooms(saved.board)
  }
  assert.notEqual(recoveryPlan(saved.board, saved.farm, rules)?.action, 'rush')
})

test('a crowded cross turns into a Snake once its Paths clear', () => {
  const saved = afterBoss(crossRoads(), [4, 13, 22, 31, 41, 42, 43, 44], 32)
  assert.equal(saved.rush, false)
  assert.equal(saved.recovering, false)
  const done = complete(saved.board, 40)
  assert.ok(snakeRooms(done.board) >= 25, snakeRooms(done.board) + ' rooms')
  assert.equal(done.board[32].id, 'architect')
})

test('side rooms and normal losses do not change where the Snake goes', () => {
  for (const losses of [[], [51, 74]]) {
    let saved = { ...state, board: start(), phase: 'plan' }
    for (const i of [67, 58, 49, 40, 31]) saved.board[i] = tile('path')
    saved.board[30] = tile('architect')
    let rooms = 0
    for (let n = 0; n < 4; n++) {
      saved.hand = hand('path', 'garrison', 'armoury', 'smithy', 'golem', 'commander')
      const entered = { ...saved, ...recordPlan(saved, planTurn(saved)) }
      if (losses[n] && entered.board[losses[n]]) entered.run.edits[losses[n]] = null
      saved = restore(JSON.stringify({ ...entered, ...completeRun(entered, runLayout(entered).board) }))
      assert.equal(layoutFor({ ...saved, hand: [], inventory: [] }).cells.indexOf('architect'), 32)
      assert.ok(snakeRooms(saved.board) >= rooms)
      rooms = snakeRooms(saved.board)
    }
    assert.ok(rooms >= 8, rooms + ' rooms')
  }
})

test('an offered shortcut can restore the long chain without losing rooms in either offer order', () => {
  const board = finished.slice()
  for (const i of [67, 68, 58]) board[i] = tile('path')
  assert.equal(distance(board, 32), 22)
  for (const tiles of [[58, 68], [68, 58]]) {
    const cut = encounterPlan(board, { ...newEncounter('altar', true), tiles }, true, false, rules)
    assert.equal(cut.moves[0]?.i, 68)
    assert.equal(distance(cut.board, 32), 50)
    assert.equal(forecast(cut.board).count, 49)
  }
  assert.doesNotMatch(snakeGuide(board, state).label, /Reach the Architect/)
})

test('a stray Path or exposed Royal Access cannot end a temporary Rush on a crowded board', () => {
  for (const flags of [{ smithies: true }, { snake: false }]) {
    const saved = { ...state, ...flags, rush: true, recovering: true }
    const board = start()
    for (const i of [67, 58, 49, 40, 31, 22, 66, 65, 64, 55, 46, 37, 28, 19, 10, 68, 39, 30, 21])
      board[i] = tile('path')
    const finish = b => ({ ...saved, ...completeRun(saved, b) })
    assert.equal(finish(board).recovering, true)
    board[80] = tile('path')
    assert.equal(finish(board).rush, true)
    board[80] = tile('garrison')
    assert.equal(finish(board).rush, true)
    board[80] = tile('smithy', 3)
    assert.equal(finish(board).rush, false)
    board[80] = null
    board[75] = tile('access')
    assert.equal(finish(board).rush, true)
    assert.equal(finish(start()).rush, false)
  }
})

test('a temporary Rush for the Snake ends after the fight, unless Royal Access is exposed', () => {
  const saved = { ...state, rush: true, recovering: true }
  const finish = (board) => ({ ...saved, ...completeRun(saved, board) })
  assert.equal(finish(crossRoads()).rush, false)
  const exposed = centerRoad()
  exposed[21] = tile('access')
  assert.equal(finish(exposed).rush, true)
})

test('temporary Rush keeps the farming supplies and can spend surplus copies by their original slot', () => {
  const board = centerRoad()
  const saved = { ...state, board, rush: true, recovering: true, hand: hand('garrison'), inventory: supply }
  const manual = { ...saved, recovering: false }
  assert.equal(planTurn(manual).route.ready, true)
  assert.equal(planTurn(manual).spend.length, 1)
  assert.equal(spareMedallion(saved), null)
  assert.deepEqual(planTurn(saved).spend, [])
  const surplus = { ...saved, inventory: [...supply.slice(0, 4), 'add:armoury', 'add:armoury'] }
  assert.deepEqual(planTurn(surplus).spend, [{ n: 5, i: 29 }])
  const smithies = {
    ...saved, smithies: true, inventory: ['add:smithy', 'add:smithy', 'add:golem', 'add:golem', 'lock', 'lock'],
  }
  assert.equal(spareMedallion(smithies), null)
  assert.deepEqual(planTurn(smithies).spend, [])
})

test('Sacrifice Room still clears Snake blockers during temporary Rush', () => {
  const board = start()
  for (const i of [67, 58, 49, 40, 31, 68, 59]) board[i] = tile('path')
  board[75] = tile('sacrifice')
  const encounter = { ...newEncounter('altar', true), tiles: [59, 31], review: true }
  function sacrifice(rush, recovering) {
    return planEncounter({ ...state, board, encounter, rush, recovering }).moves.map((m) => coord(m.i))
  }
  assert.deepEqual(sacrifice(false, false), ['E4'])
  assert.deepEqual(sacrifice(true, true), ['E4'])
  assert.deepEqual(sacrifice(true, false), ['F7'])
})

test('seven losses on a cross are enough to go back to farming, whichever Paths they hit', () => {
  for (const lost of [[4, 13, 22, 31, 42, 43, 44], [36, 37, 38, 39, 42, 43, 44]]) {
    const { board, rush, recovering, farm } = afterBoss(crossRoads(), lost, 32)
    assert.equal(reachable(board).size, 11)
    assert.equal(rush, false)
    assert.equal(recovering, false)
    assert.notEqual(recoveryPlan(board, farm, rules)?.action, 'rush')
    const plan = play(board, hand('garrison', 'smithy', 'golem', 'armoury', 'path', 'path'))
    assert.ok(plan.moves.length >= 4)
  }
})
