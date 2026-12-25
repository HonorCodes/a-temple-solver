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
import { completeRun, initial, recordPlan, restore, runLayout, skipFight, spareMedallion } from './state.mjs'
import { applyCapture } from './capture-state.mjs'
import { calculatePlan } from './rush.mjs'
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
    const first = calculatePlan({ ...setup, hand: cards })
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
    const second = calculatePlan({ ...setup, board, hand: next })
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
  const plan = calculatePlan({ ...state, board, hand: cards, inventory })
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
const outer = outerChain()
const edge = removeRoad(outer)
const joined = play(edge, hand('sacrifice'), supply)
const turn = play(joined.board, hand('smithy', 'armoury', 'alchemy', 'thaumaturge', 'alchemy'))
const finished = play(
  turn.board,
  hand('thaumaturge', 'alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy'),
).board

test('the second Spymaster needs a follow-up and cannot reuse its Garrison at the next bend', () => {
  const opening = openingChain()
  for (const board of [opening, flip(opening)]) {
    const solo = play(board, hand('spymaster'))
    assert.equal(solo.moves.length, 0)
    const cards = hand('spymaster', 'garrison', 'armoury', 'garrison', 'commander', 'garrison')
    for (const plan of [play(board, cards), play(board, cards.slice(0, 5), ['add:garrison'])]) {
      const expected = board === opening ? [7, 8, 17, 26, 35, 44] : [1, 0, 9, 18, 27, 36]
      assert.deepEqual(plan.moves.map((m) => m.i), expected)
      assert.deepEqual(expected.map((i) => plan.board[i].id), [
        'spymaster', 'legion', 'armoury', 'garrison', 'commander', 'garrison',
      ])
      assert.deepEqual(afterRun(plan.board, rules).spies, [])
    }
  }
})

test('the three-Spymaster Snake trades some rarity for more rares and preserves the final approach', () => {
  let board = openingChain()
  function turn(cards, inventory) {
    const plan = play(board, cards, inventory)
    assert.deepEqual(plan.skipped, [])
    const closed = afterRun(plan.board, rules)
    assert.deepEqual(closed.spies, [])
    assert.deepEqual(closed.changes, [])
    board = closed.board
  }
  turn(hand('spymaster', 'garrison', 'armoury', 'garrison', 'spymaster', 'garrison'))
  turn(hand('armoury', 'garrison', 'commander', 'garrison', 'commander', 'garrison'))
  turn(hand('armoury'))
  board = removeRoad(board)
  turn(hand('sacrifice'), supply)
  turn(hand('garrison', 'commander', 'garrison', 'commander', 'garrison', 'armoury'))
  turn(hand('alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy'))
  assert.equal(board.filter((c) => c?.id === 'legion').length, 6)
  assert.equal(board[31].id, 'alchemy')
  assert.equal(distance(board, 32), 50)
  const before = totals(finished, reachable(finished), rules)
  const now = totals(board, reachable(board), rules)
  assert.ok(now.rare > 200 && now.rare > before.rare)
  assert.ok(now.rarity < before.rarity)
  assert.ok(lootValue(now) > 1.2 * lootValue(before))
  const core = reachable(board)
  for (const i of core) {
    if (i === 32 || i === 76) continue
    const broken = afterRun(board, { ...rules, edits: { [i]: null } }).board
    const id = board[i].id === 'legion' ? 'garrison' : board[i].id
    const repair = play(broken, hand(id, 'path', 'path'))
    const closed = afterRun(repair.board, rules)
    assert.deepEqual(closed.spies, [], coord(i))
    assert.ok(reachable(closed.board).has(32), coord(i))
  }
  for (const cards of [
    hand('garrison', 'garrison', 'commander', 'commander', 'armoury', 'armoury'),
    hand('garrison', 'armoury', 'commander', 'alchemy', 'smithy', 'thaumaturge'),
    hand('golem', 'garrison', 'armoury', 'garrison', 'alchemy', 'smithy'),
  ]) {
    board = play(board, cards).board
    assert.equal(distance(board, 32), 50)
    assert.deepEqual(linked(board, 32), [31])
  }
  assert.ok([...reachable(board)].filter((i) => !core.has(i) && linked(board, i).length === 1).length >= 7)
})

test('the connection hint counts cards in hand, medallions and rooms already in place', () => {
  const saved = { ...state, inventory: supply, phase: 'plan' }
  assert.equal(snakeGuide(edge, saved).label, 'Wait for a Sacrificial Chamber')
  const ready = { ...saved, hand: hand('sacrifice') }
  assert.equal(snakeGuide(edge, ready).label, 'Finish the chain to H2')
  const short = snakeGuide(edge, { ...ready, inventory: supply.slice(1) })
  assert.match(short.detail, /Alchemy Lab/)
  assert.doesNotMatch(short.detail, /Sacrificial Chamber/)
  const partial = edge.slice()
  for (const i of bridge.slice(0, 4)) partial[i] = joined.board[i]
  assert.doesNotMatch(snakeGuide(partial, state).detail, /Sacrificial Chamber/)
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

test('builds both arms, then uses six stored cards for the seven-room connection', () => {
  assert.equal(outer[1].id, 'armoury')
  assert.equal(outer[2].id, 'legion')
  assert.equal(outer[4].id, 'legion')
  assert.ok(road.every((i) => outer[i].id === 'path'))
  assert.equal(edge[69].id, 'armoury')
  assert.equal(spareMedallion({ ...state, board: edge, inventory: supply }), null)
  for (let n = 0; n < supply.length; n++) {
    const short = supply.filter((_, k) => k !== n)
    const waiting = play(edge, hand('sacrifice'), short)
    assert.ok(bridge.every((i) => !waiting.board[i]))
    assert.deepEqual(waiting.spend, [])
    const complete = play(edge, hand('sacrifice', supply[n].slice(4)), short)
    assert.deepEqual(
      complete.moves.map((m) => m.i),
      bridge,
    )
    assert.equal(complete.spend.length, 5)
  }
  assert.deepEqual(
    joined.moves.map((m) => m.i),
    bridge,
  )
  assert.deepEqual(joined.spend.map((m) => m.n).sort(), [0, 1, 2, 3, 4, 5])
  assert.deepEqual(
    [70, 25].map((i) => joined.board[i].t),
    [2, 2],
  )
  assert.equal(finished[31].id, 'alchemy')
  assert.equal(reachable(finished).size, 51)
  assert.ok(skipFight(finished, state, 'architect'))
  assert.ok(!skipFight(finished, { ...state, rush: true }, 'architect'))
  assert.ok(
    [...reachable(finished)].every((i) => linked(finished, i).length === ([32, 76].includes(i) ? 1 : 2)),
  )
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
  assert.ok(!canMark({ ...board, 10: { ...board[10], converted: true } }, 'altar', 10))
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

test('a poor opening can earn loot without occupying the entrance to the chain', () => {
  const board = start()
  board[37] = tile('architect')
  const plan = play(board, hand('vault', 'armoury', 'synth', 'synth'), [
    'lock',
    'upgrade',
    'extra',
    'lock',
    'upgrade',
  ])
  assert.equal(plan.board[77].id, 'vault')
  assert.equal(plan.board[67], null)
  assert.equal(plan.board[75], null)
  assert.equal(play(plan.board, hand('path')).board[67].id, 'path')
  const slow = { ...defaultFarm, history: Array(3).fill({ before: 0, sent: 0, kept: 0 }) }
  const skip = solve(start(), hand('commander', 'armoury'), [], defaultFarm, rules)
  assert.equal(skip.moves.length, 0)
  assert.equal(skip.noPlacement, false)
  assert.ok(!solve(start(), hand('commander', 'armoury'), [], slow, rules).board[77])
  assert.equal(solve(start(), hand('vault'), [], slow, rules).board[77].id, 'vault')
})

test('the same Path count can be temporary access or a reason to clear space', () => {
  const board = start()
  for (const i of road) board[i] = tile('path')
  const farm = { ...defaultFarm, history: Array(3).fill({ before: 0, sent: 0, kept: 0 }) }
  assert.equal(recoveryPlan(board, farm, rules), null)
  const crowded = start()
  for (const i of [67, 58, 49, 40, 31, 22, 13, 4, 75, 77]) crowded[i] = tile('path')
  assert.equal(recoveryPlan(crowded, farm, rules)?.action, 'rush')
  assert.equal(snakeGuide(crowded, { ...state, rush: true }), null)
  assert.equal(snakeGuide(crowded, { ...state, smithies: true }), null)
  assert.equal(snakeGuide(crowded, { ...state, snake: false }), null)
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
    if (mask & 4) assert.equal(entry.board[67]?.mask, mask)
    else assert.equal(entry.board[67], null)
    for (const mode of [{}, { smithies: true }, { rush: true }]) {
      const hand = [tile('path', 1, mask), tile('garrison'), tile('smithy')]
      const plan = calculatePlan({ ...state, board, hand, ...mode })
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
      const plan = calculatePlan({ ...state, smithies: true, board, hand: cards })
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

test('ordinary losses keep both the opening and the finished chain intact', () => {
  const board = start()
  board[32] = tile('architect')
  for (const i of [67, 66, 65, 64]) board[i] = tile('path')
  const cards = hand('alchemy', 'garrison', 'commander', 'path', 'spymaster')
  const history = [5, 6, 7].map((before) => ({ before, sent: before + 3, kept: before + 1 }))
  const farm = { ...defaultFarm, history }
  const growing = solve(board, cards, [], defaultFarm, rules)
  const repairing = solve(board, cards, [], farm, rules)
  assert.equal(growing.board[55].id, 'path')
  assert.equal(repairing.board[55].id, 'path')
  assert.equal(snakeGuide(repairing.board, { ...state, farm }).label, 'Build toward B1')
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

test('a D4 Architect keeps the B1 opening while an established mirrored chain can still finish', () => {
  let board = start()
  board[30] = tile('architect')
  assert.equal(snakeGuide(board, state).label, 'Build toward B1')
  const opening = play(board, Array(5).fill(tile('path')))
  assert.deepEqual(
    opening.moves.map((m) => coord(m.i)),
    ['E8', 'D8', 'C8', 'B8', 'B7'],
  )
  board = flip(edge)
  assert.equal(
    snakeGuide(board, { ...state, hand: hand('sacrifice'), inventory: supply }).label,
    'Finish the chain to B2',
  )
  const connection = play(board, hand('sacrifice'), supply)
  assert.deepEqual(
    connection.moves.map((m) => coord(m.i)),
    ['B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2'],
  )
  const inner = play(connection.board, hand('smithy', 'armoury', 'alchemy', 'thaumaturge', 'alchemy'))
  const result = play(
    inner.board,
    hand('thaumaturge', 'alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy'),
  )
  assert.equal(distance(result.board, 30), 50)
  assert.ok(skipFight(result.board, state, 'architect'))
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
  assert.equal(snakeGuide(saved.board, saved).label, 'Build toward B1')
  assert.notEqual(calculatePlan(saved).board[68]?.id, 'generator')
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

test('a partial center road keeps the same opening in the preview and with stored cards', () => {
  const board = start()
  board[30] = tile('architect')
  for (const i of [67, 58, 49]) board[i] = tile('path')
  assert.equal(snakeGuide(board, state).label, 'Build toward B1')
  const preview = future(board, defaultFarm, rules)
  assert.equal(preview.board[1].id, 'armoury')
  const saved = { ...state, board, inventory: supply }
  assert.equal(snakeGuide(board, saved).label, 'Build toward B1')
  assert.equal(spareMedallion(saved), null)
  const opening = play(board, hand('generator', 'thaumaturge', 'alchemy'))
  assert.equal(snakeGuide(opening.board, saved).label, 'Build toward B1')
})

test('the Smithy chain reserves pairs while building and releases excess Uromoti', () => {
  const board = start()
  board[30] = tile('architect')
  board[67] = tile('path')
  board[68] = tile('generator')
  board[69] = tile('thaumaturge')
  const inventory = ['add:golem', 'add:golem', 'add:smithy', 'add:smithy', 'upgrade', 'lock']
  const saved = { ...state, board, inventory }
  assert.equal(spareMedallion(saved), null)
  assert.equal(spareMedallion({ ...saved, inventory: inventory.with(5, 'add:smithy') })?.n, 5)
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
  const opening = calculatePlan(loaded)
  assert.deepEqual(opening.moves.map((m) => coord(m.i)), ['E8', 'D8', 'C8'])
  assert.equal(chainFor(opening.board, { ...loaded, phase: 'review' }).plan.anchor, 32)
  const flexible = restore(JSON.stringify({ ...loaded, bannerDismissed: true, snake: false, atlasReady: true }))
  assert.ok(flexible.bannerDismissed)
  assert.equal(flexible.snake, false)
  assert.equal(snakeGuide(flexible.board, flexible), null)
  assert.equal(atlasRules(flexible).cap, 4)
  assert.deepEqual(calculatePlan(flexible).moves.map((m) => coord(m.i)), ['E8'])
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
        assert.equal(snakeGuide(current.board, current).label, 'Build toward B1')
        const plan = calculatePlan(current)
        assert.equal(plan.board[67]?.id, 'path')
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
    const plan = calculatePlan(s)
    assert.equal(plan.board[67]?.id, 'path')
    assert.equal(plan.reroll, false)
    assert.deepEqual(plan.spend, [])
    assert.equal(snakeGuide(plan.board, s).label, 'Build toward B1')
  }
})

test('keep the Architect on incidental contact and relocate when the outer arm is ready', () => {
  const board = start()
  board[20] = tile('architect')
  for (const i of road) board[i] = tile('path')
  assert.ok(reachable(board).has(20))
  assert.ok(skipFight(board, state, 'architect'))
  const relocate = outer.slice()
  relocate[32] = null
  relocate[20] = tile('architect')
  assert.equal(skipFight(relocate, state, 'architect'), false)
  assert.match(snakeGuide(relocate, state).detail, /Keep F4/)
  assert.equal(skipFight(board, { ...state, rush: true }, 'architect'), false)
})

test('spare rooms leave the seven-card link and final approach playable', () => {
  const almost = outer.slice()
  almost[69] = null
  const extra = play(almost, hand('armoury', 'alchemy'))
  assert.equal(extra.board[69]?.id, 'armoury')
  assert.notEqual(extra.board[60]?.id, 'alchemy')
  const linked = play(extra.board, hand('sacrifice'), supply)
  assert.deepEqual(linked.moves.map((m) => m.i), bridge)
  const late = joined.board.slice()
  late[77] = tile('surgeon')
  const enter = play(late, hand('smithy', 'armoury', 'alchemy', 'thaumaturge', 'alchemy', 'corruption'))
  assert.notEqual(enter.board[21]?.id, 'corruption')
  const end = play(enter.board, hand('thaumaturge', 'alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy'))
  assert.equal(distance(end.board, 32), 50)
})

test('a Smithy fills the A9 corner at once and the rest of the gap closes on the next hand', () => {
  const board = outer.slice()
  for (const i of [72, 73, 74]) board[i] = null
  const first = play(board, hand('smithy'))
  assert.deepEqual(first.moves.map((m) => coord(m.i)), ['A9'])
  const second = play(first.board, hand('golem', 'smithy'))
  assert.deepEqual(second.moves.map((m) => coord(m.i)), ['B9', 'C9'])
  assert.deepEqual([72, 73, 74].map((i) => second.board[i].id), ['smithy', 'golem', 'smithy'])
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

function afterBoss(board, lost, boss = 28, atziri = false) {
  const saved = { ...state, board, phase: 'plan', rush: true, recovering: true, hand: hand('path') }
  const plan = calculatePlan(saved)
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

test('Snake spots the blocked center road and keeps the B1 approach open', () => {
  const board = centerRoad()
  board[73] = tile('reward')
  board[12] = tile('thaumaturge')
  board[4] = tile('commander', 2)
  board[5] = tile('transcendent', 2)
  board[6] = tile('synth')
  for (const atlasReady of [false, true]) {
    const saved = { ...state, board, atlasReady, phase: 'plan' }
    const advice = recoveryPlan(board, saved.farm, atlasRules(saved))
    assert.equal(advice?.action, 'rush')
    assert.deepEqual(advice.conflicts.map(coord), ['E2', 'E4'])
    const cards = hand('path', 'garrison', 'armoury', 'smithy')
    const plan = calculatePlan({ ...saved, hand: cards })
    assert.equal(plan.board[66]?.id, 'path')
    for (const i of [65, 64]) assert.equal(plan.board[i], null)
    const rush = calculatePlan({
      ...saved, rush: true, recovering: true,
      hand: hand('garrison', 'commander', 'alchemy', 'vault', 'armoury'),
      inventory: ['add:garrison', 'add:garrison', 'upgrade'],
    })
    assert.deepEqual(rush.moves.map((m) => coord(m.i)), ['D4', 'C4'])
    assert.ok(reachable(rush.board).has(28))
    const gap = board.slice()
    gap[13] = null
    const repaired = calculatePlan({ ...saved, board: gap, hand: hand('path', 'alchemy') })
    assert.ok(reachable(repaired.board).has(6))
    assert.ok(reachable(repaired.board).has(12))
    gap[4] = gap[5] = gap[6] = null
    const compatible = calculatePlan({ ...saved, board: gap, hand: hand('path', 'alchemy') })
    assert.equal(compatible.board[13].id, 'alchemy')
    assert.ok(reachable(compatible.board).has(12))
  }
})

test('Snake keeps a single misplaced Path until it actually clears', () => {
  const board = centerRoad()
  board[13] = board[22] = board[28] = null
  board[30] = tile('architect')
  const plan = play(board, hand('path', 'garrison', 'armoury', 'smithy'))
  assert.equal(plan.board[66]?.id, 'path')
  assert.equal(afterRun(plan.board, rules).board[31].id, 'path')
  assert.equal(recoveryPlan(board, defaultFarm, rules), null)
  assert.equal(snakeGuide(board, state).label, 'Build toward B1')
  const smithy = plan.board.findIndex((c) => c?.id === 'smithy')
  assert.ok(smithy >= 0)
  for (const change of [null, { ...tile('path'), converted: true }]) {
    const lost = afterRun(plan.board, { ...rules, edits: { [smithy]: change } }).board
    const next = play(lost, hand('path', 'garrison', 'armoury', 'smithy'))
    assert.equal(next.board[31].id, 'path')
    assert.equal(next.board[65].id, 'path')
    if (change) assert.ok(next.board[smithy].converted)
  }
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
  assert.equal(recoveryPlan(board, defaultFarm, rules)?.action, 'rush')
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
  for (const [board, limit] of [[cross, 4], [dense, 2]]) {
    assert.equal(recoveryPlan(board, defaultFarm, rules)?.action, 'rush')
    const boss = board.findIndex((c) => c?.id === 'architect')
    const paths = board.flatMap((c, i) => i !== 76 && c?.id === 'path' ? [i] : [])
    for (const lost of pathLosses(paths, limit)) {
      const label = lost.map(coord).join(', ') || 'No loss'
      const saved = afterBoss(board, lost, boss)
      assert.ok(saved.rush && saved.recovering, label)
      const next = calculatePlan({ ...saved, hand: hand('path') })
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
  const saved = afterBoss(cross, [13])
  const manual = calculatePlan({ ...saved, recovering: false, hand: hand('path') })
  assert.equal(manual.board[13]?.id, 'path')
  cross[21] = tile('access')
  assert.ok(afterBoss(cross, [36], 28, true).recovering)
  assert.equal(afterBoss(cross, [4, 13, 22, 31, 36, 43, 44], 28, true).rush, false)
})

test('Snake keeps an isolated stray Path out of the route through three road-building turns', () => {
  let saved = afterBoss(crossRoads(), [4, 13, 31, 36, 43, 44], 32)
  for (let turn = 0; turn < 3; turn++) {
    assert.equal(saved.rush, false)
    saved.hand = hand('path', 'path', 'path')
    const plan = calculatePlan(saved)
    assert.ok(plan.moves.length)
    assert.equal(plan.board[31], null)
    const entered = { ...saved, ...recordPlan(saved, plan) }
    saved = { ...entered, ...completeRun(entered, runLayout(entered).board) }
  }
  assert.equal(recoveryPlan(saved.board, saved.farm, rules), null)
  assert.equal(play(saved.board, hand('armoury')).board[1]?.id, 'armoury')
})

test('a crowded cross can return to a 50-step Snake given specific losses, draws and a new Architect', () => {
  const saved = afterBoss(crossRoads(), [4, 13, 22, 31, 41, 42, 43, 44], 32)
  assert.equal(saved.rush, false)
  assert.equal(saved.recovering, false)
  let board = saved.board
  for (const n of [5, 3]) board = play(board, Array(n).fill(tile('path'))).board
  for (const i of road) assert.equal(board[i]?.id, 'path')
  function lose(i) {
    const before = reachable(board)
    assert.equal(board[i].id, 'path')
    board = afterRun(board, { ...rules, edits: { [i]: null } }).board
    const remaining = reachable(board)
    assert.ok([...before].every((j) => j === i || remaining.has(j)), coord(i))
  }
  lose(36)
  board = outerChain(board, [])
  for (const i of [38, 39, 40, 49, 58, ...road.toReversed()]) lose(i)
  board = play(board, hand('sacrifice'), supply).board
  board = play(board, hand('smithy', 'armoury', 'alchemy', 'thaumaturge', 'alchemy')).board
  board = play(board, hand('thaumaturge', 'alchemy', 'thaumaturge', 'alchemy', 'thaumaturge', 'alchemy')).board
  assert.equal(distance(board, 32), 50)
  assert.equal(forecast(board).count, 49)
  assert.equal(board.filter((c) => c?.id === 'path').length, 1)
  assert.deepEqual(board.map((c) => c?.id), finished.map((c) => c?.id))
  assert.equal(snakeGuide(board, saved).label, 'Keep the Architect alive')
})

test('side rooms and normal losses do not redirect a road already heading for B1', () => {
  for (const losses of [[], [51, 74]]) {
    let saved = { ...state, board: start(), phase: 'plan' }
    for (const i of [67, 58, 49, 40, 31]) saved.board[i] = tile('path')
    saved.board[30] = tile('architect')
    for (let n = 0; n < 2; n++) {
      saved.hand = hand('path', 'garrison', 'armoury', 'smithy')
      const plan = calculatePlan(saved)
      const entered = { ...saved, ...recordPlan(saved, plan) }
      if (losses.length) {
        assert.ok(entered.board[losses[n]])
        entered.run.edits[losses[n]] = null
      }
      saved = restore(JSON.stringify({ ...entered, ...completeRun(entered, runLayout(entered).board) }))
    }
    assert.equal(saved.board[65]?.id, 'path')
    const mixed = hand('path', 'commander', 'garrison', 'armoury', 'smithy', 'golem')
    const step = calculatePlan({ ...saved, hand: mixed })
    assert.equal(step.board[64]?.id, 'path')
    for (const i of road.slice(4)) assert.ok(!step.board[i] || step.board[i].id === 'path', coord(i))
    let board = saved.board
    for (const count of [3, 3, 1]) board = play(board, Array(count).fill(tile('path'))).board
    assert.ok(reachable(board).has(10))
    assert.equal(play(board, hand('armoury')).board[1]?.id, 'armoury')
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
  for (const flags of [{}, { smithies: true }, { snake: false }]) {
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

test('temporary Rush keeps the farming supplies and can spend surplus copies by their original slot', () => {
  const board = centerRoad()
  const saved = { ...state, board, rush: true, recovering: true, hand: hand('garrison'), inventory: supply }
  const manual = { ...saved, recovering: false }
  assert.equal(calculatePlan(manual).route.ready, true)
  assert.equal(calculatePlan(manual).spend.length, 1)
  assert.equal(spareMedallion(saved), null)
  assert.deepEqual(calculatePlan(saved).spend, [])
  const surplus = { ...saved, inventory: [...supply.slice(0, 4), 'add:armoury', 'add:armoury'] }
  assert.deepEqual(calculatePlan(surplus).spend, [{ n: 5, i: 29 }])
  const smithies = {
    ...saved, smithies: true, inventory: ['add:smithy', 'add:smithy', 'add:golem', 'add:golem', 'lock', 'lock'],
  }
  assert.equal(spareMedallion(smithies), null)
  assert.deepEqual(calculatePlan(smithies).spend, [])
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

test('seven losses on the same cross can call for different strategies with the Architect at F4', () => {
  const open = afterBoss(crossRoads(), [4, 13, 22, 31, 42, 43, 44], 32)
  const blocked = afterBoss(crossRoads(), [36, 37, 38, 39, 42, 43, 44], 32)
  for (const result of [open, blocked]) {
    assert.equal(reachable(result.board).size, 11)
    assert.equal(result.board[32].id, 'architect')
  }
  assert.equal(open.rush, false)
  assert.equal(open.recovering, false)
  assert.equal(blocked.rush, true)
  assert.equal(blocked.recovering, true)
  const advice = recoveryPlan(blocked.board, blocked.farm, rules)
  assert.deepEqual(advice.conflicts.map(coord).sort(), ['E1', 'E2', 'E4'])
})
