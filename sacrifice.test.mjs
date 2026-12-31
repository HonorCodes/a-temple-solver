import test from 'node:test'
import assert from 'node:assert/strict'
import { sacrificable, unsureAnchors } from './connections.mjs'
import {
  adjustTiers,
  atlasRules,
  coord,
  eligible,
  linked,
  layoutFor,
  options,
  place,
  playMoves,
  reachable,
  start,
  tile,
} from './engine.mjs'
import { followLayout } from './planner.mjs'
import { builtTiles, findSnake, wayAhead } from './snake.mjs'
import { bossRoute, calculatePlan, doorsNeed } from './rush.mjs'
import { offered, restricted } from './rooms.mjs'
import { baseRoom, encodeLayout, fits, layoutStatus } from './target.mjs'
import { blank, putRoom } from './blueprint.mjs'
import { applyCapture, openedTurn } from './capture-state.mjs'
import { understand } from './capture-story.mjs'
import { carryOut } from './progress.mjs'
import { giveUp } from './sacrifice.mjs'
import { snakeJudge } from './snake-plan.mjs'
import { newEncounter } from './encounters.mjs'
import { applyEncounter, completeRun, initial, notOffered, planTurn, recordPlan, refuse, restore, runLayout, unsureMoves } from './state.mjs'

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
function temple(layout) {
  const board = start()
  for (const entry of layout.trim().split(/\s+/)) {
    const [cells, id, t = 1] = entry.split(':')
    const [first, last = first] = cells.split('-').map(at)
    for (let i = first; i <= last; i += 9) board[i] = tile(id, Number(t))
  }
  return board
}
const hand = (...ids) => ids.map((id) => tile(id))
const turn = (layout, patch) => ({
  ...initial(),
  phase: 'review',
  atlasReady: true,
  sacrifice: true,
  board: temple(layout),
  ...patch,
})
const draw = (text) =>
  text.split(' ').reduce((cells, entry) => {
    const [cell, id] = entry.split(':')
    return putRoom(cells, at(cell), id).cells
  }, blank())
const custom = (layout) => ({ custom: true, layout: encodeLayout(draw(layout)) })
const reload = (state) => restore(JSON.stringify(state))
const given = (plan) => (plan.sacrifice ? coord(plan.sacrifice.i) : 'nothing')
const chamber = (board) => board.find((c) => c?.id === 'sacrifice')
const thrown = (plan) => plan.moves.filter((m) => m.spare)
function choices(state) {
  const picks = []
  for (let next = state; ; next = { ...next, ...notOffered(next, planTurn(next)) }) {
    const pick = given(planTurn(next))
    assert.ok(!picks.includes(pick), pick + ' was refused before')
    picks.push(pick)
    if (picks.at(-1) === 'nothing') return picks
  }
}

const road = 'E3-E8:path D8:sacrifice F8:garrison F6:path C2:architect'

test('Rush gives up a dead end and never its road, whatever the game offers', () => {
  assert.deepEqual(choices(turn(road, { rush: true })), ['F6', 'nothing'])
  const plan = planTurn(turn(road, { rush: true }))
  assert.equal(plan.board[at('F6')], null)
  assert.equal(chamber(plan.board).t, 2)
  assert.deepEqual(plan.route, bossRoute(temple(road)))
})

test('Rush keeps the tile that guards the open end of its road', () => {
  const guarded = 'E3-E8:path D8:sacrifice F3:path C2:architect'
  assert.deepEqual(choices(turn(guarded, { rush: true })), ['nothing'])
})

test('Rush clears a room its road would have to go around', () => {
  const board = temple('E5-E8:path D8:sacrifice E4:vault E2:architect')
  assert.equal(bossRoute(board).gaps.length, 4)
  const plan = planTurn(turn('E5-E8:path D8:sacrifice E4:vault E2:architect', { rush: true }))
  assert.equal(given(plan), 'E4')
  assert.deepEqual(plan.route.gaps.map(coord).sort(), ['E3', 'E4'])
})

const surgeons = 'E8:path E7:path D8:sacrifice D7:surgeon F8:surgeon F7:'

test('a layout loses what is in the way and nothing it wants', () => {
  const plan = planTurn(turn(surgeons + 'surgeon', custom(surgeons + 'commander')))
  assert.equal(given(plan), 'F7')
  assert.equal(plan.sacrifice.card.id, 'surgeon')
  assert.deepEqual(choices(turn(surgeons + 'surgeon', custom(surgeons + 'surgeon'))), ['nothing'])
  const spare = custom('E8:path E7:path D8:sacrifice F8:surgeon F7:surgeon')
  assert.deepEqual(choices(turn(surgeons + 'surgeon', spare)), ['nothing'], 'a spare room still takes losses')
  assert.deepEqual(choices(turn(surgeons + 'reward', custom(surgeons + 'commander'))), ['nothing'], 'never a reward room')
})

test('a rebuilt road tile stays while the layout can use it', () => {
  const state = turn('E8:path E7:path E6:path D8:sacrifice', custom('E8:path E7:path E6:path D8:sacrifice'))
  state.board[at('E6')].converted = true
  assert.deepEqual(choices(state), ['nothing'])
  const blocked = { ...state, ...custom('E8:path E7:path E6:commander D8:sacrifice') }
  assert.equal(given(planTurn(blocked)), 'E6')
})

test('without a layout only a Path that leads nowhere goes', () => {
  const ring = 'E6-E8:path D8:smithy C8:golem C7:smithy D6:golem D7:path F8:sacrifice'
  const sheltered = ring + ' F7:garrison F6:garrison D9:garrison F9:commander'
  for (const mode of [{ smithies: true }, { snake: false }]) {
    assert.deepEqual(choices(turn(sheltered, mode)), ['D7', 'nothing'])
    assert.deepEqual(choices(turn(sheltered.replace(' D6:golem', ''), mode)), ['nothing'], 'D6 is still open')
  }
  assert.deepEqual(choices(turn(ring, { smithies: true })), ['nothing'], 'here it still shelters the forges')
})

const own = `A1:armoury:2 B1:garrison:4 C1:commander:3 D1:garrison:2 E1:commander:2 F1:garrison:3 G1:commander
  A2:alchemy:2 E2-E8:path A3:thaumaturge A4:path G4:architect A5:thaumaturge B5:alchemy:2 C5:sacrifice
  D5:generator:2 F5:golem:2 G5:smithy:2 I3:uniques I5:reward G7:armoury D8:synth F8:spymaster G8:legion:4`
const leftover = () => [tile('path', 1, 10), tile('path', 1, 10)]

test('a Path that carries power to a room stays', () => {
  const chain = 'E7-E9:path E6:generator D7:path C7:path C6:golem:2 C8:path D8:sacrifice F8:garrison F7:garrison F9:garrison'
  const fed = temple(chain)
  assert.ok(sacrificable(fed).includes(at('C8')))
  for (const mode of [{ smithies: true }, { snake: false }, {}])
    for (const pick of choices(turn(chain, mode)).slice(0, -1)) {
      const next = temple(chain).with(at(pick), null)
      const power = adjustTiers(fed, next, 4)
      assert.equal(power[at('C6')]?.t ?? 2, 2, pick)
    }
})

test('a spare room never goes, however many there are, and Paths only pay for an upgrade', () => {
  const small = custom('E8:path E7:path D8:sacrifice')
  const crowd = 'E8:path E7:path D8:sacrifice F8:garrison F7:garrison D7:garrison E6:garrison D9:garrison F9:garrison'
  assert.deepEqual(choices(turn(crowd, small)), ['nothing'])
  const cross = 'E1-E8:path A5:path B5:path C5:path D5:path F5:path G5:path H5:path I5:path A6:path I6:path A7:path I7:path A8:path I8:path D8:sacrifice'
  assert.notEqual(given(planTurn(turn(cross, small))), 'nothing')
  assert.equal(given(planTurn(turn(cross.replace('sacrifice', 'sacrifice:3'), small))), 'nothing')
})

test('a Path that powers a room of the Snake stays', () => {
  const state = turn(
    `C4:synth B5:path C5:path D5:corruption A6:synth B6:path C6:path D6:architect C7:path D7:path E7:sacrifice
     C8:golem:2 D8:path E8:generator:2 C9:golem:2 D9:path F9:synth:2`,
    { hand: hand('path', 'generator') },
  )
  for (const mode of [{}, { smithies: true }, { snake: false }])
    assert.ok(planTurn({ ...state, ...mode }).board[at('C8')].t >= 2)
})

test('the way to her door is road too', () => {
  const arms = 'E3-E8:path D6:path C6:path B6:architect D8:sacrifice F8:garrison'
  assert.ok(!choices(turn(arms, { rush: true })).includes('E3'))
})

function solved(state, cards, patch) {
  return { board: state.board, cards, moves: [], skipped: [...cards.keys()], spend: [], reroll: false, ...patch }
}

test('what is thrown in, what is put back and when nothing happens at all', () => {
  const state = turn(own, {})
  const cards = [tile('path', 1, 10), tile('garrison')]
  const plan = giveUp(state, solved(state, cards), null)
  assert.deepEqual([thrown(plan)[0].index, plan.skipped], [1, [0]], 'a room before a Path')
  assert.equal(giveUp(state, solved(state, cards, { reroll: true }), null).sacrifice, undefined, 'the reroll takes the cards')
  const top = { ...state, board: state.board.with(at('C5'), tile('sacrifice', 3)) }
  assert.equal(giveUp(top, solved(top, cards), null).sacrifice, undefined, 'no tier left to pay for')
  const risky = turn('E8:path E7:path D8:sacrifice D7:access F7:path', { rush: true })
  assert.equal(giveUp(risky, solved(risky, [tile('garrison')])).sacrifice, undefined, 'Royal Access comes first')
  const rush = turn('E3-E8:path D8:sacrifice F8:garrison C2:architect', { rush: true })
  for (const [id, count] of [['path', 0], ['garrison', 1]])
    assert.equal(thrown(giveUp(rush, solved(rush, [tile(id)]))).length, count, 'Rush leaves no spare Path behind')
  const layout = { cells: draw(surgeons + 'commander'), moveBoss: false, keepHome: true }
  const taken = turn(surgeons + 'surgeon', {})
  const filled = giveUp(taken, solved(taken, [tile('commander')]), layout)
  assert.deepEqual([filled.board[at('F7')].id, filled.skipped], ['commander', []])
  const other = giveUp(taken, solved(taken, [tile('garrison')]), layout)
  assert.deepEqual([given(other), other.board[at('F7')], other.skipped], ['F7', null, [0]], 'only the card that belongs there')
  const forge = turn('E8:path E7:path D8:sacrifice F8:smithy:2 F7:golem', custom('E8:path E7:path D8:sacrifice F8:smithy F7:commander'))
  assert.equal(given(planTurn(forge)), 'nothing', 'the Smithy would lose its second tier')
  const closed = 'E5-E8:path D8:sacrifice D9:garrison F9:garrison F8:garrison D7:garrison F7:garrison D6:garrison F6:garrison A1:architect'
  const landing = { cells: draw('E8:path E7:path E6:path E5:path E4:architect D8:sacrifice'), moveBoss: false, keepHome: true }
  const packed = turn(closed, {})
  assert.deepEqual(thrown(giveUp(packed, solved(packed, [tile('vault')]), landing)), [], 'the Architect should land there')
  assert.equal(thrown(giveUp(packed, solved(packed, [tile('vault')]), { ...landing, cells: draw('E8:path D8:sacrifice') })).length, 1)
  const paid = turn(surgeons.replace('sacrifice', 'sacrifice:2') + 'surgeon', { ...custom(surgeons + 'surgeon'), inventory: ['upgrade'] })
  assert.deepEqual([planTurn(paid).spend.length, planTurn(paid).sacrifice], [1, undefined], 'nothing given up, so the Quipolatl works')
})

test('a turn that ends at his console uses up the card', () => {
  const state = turn('E5-E8:path D8:sacrifice E4:architect', { phase: 'plan' })
  state.encounter = { ...newEncounter('console', true), cards: [{ id: 'reward' }], tiles: [0], review: true }
  assert.equal(applyEncounter(state, state.board.with(0, tile('reward'))).sacrifice, false)
})

test('no Quipolatl goes into a tier the red card brings for free', () => {
  const layout = custom('E8:path E7:path D8:sacrifice D7:thaumaturge F8:surgeon F7:commander')
  const state = turn('E8:path E7:path D8:sacrifice:2 D7:thaumaturge:2 F8:surgeon F7:surgeon', { ...layout, inventory: ['upgrade'] })
  const without = planTurn({ ...state, sacrifice: false })
  assert.deepEqual(without.spend, [{ n: 0, i: at('D8') }])
  const plan = planTurn(state)
  assert.deepEqual([given(plan), plan.spend, chamber(plan.board).t], ['F7', [], 3])
  assert.equal(plan.board[at('D7')].t, 3, 'the Thaumaturge still follows')
  assert.equal(chamber(plan.board).upgraded, undefined)
  const { inventory } = recordPlan(state, plan)
  assert.deepEqual(inventory, ['upgrade'])
  const third = { ...state, board: state.board.map((c) => (c && ['sacrifice', 'thaumaturge'].includes(c.id) ? { ...c, t: 3 } : c)) }
  const fourth = planTurn(third)
  assert.deepEqual([given(fourth), chamber(fourth.board).t, fourth.spend.length], ['F7', 4, 1], 'tier IV only comes from a Quipolatl')
})

test('moving a spare room onto the freed tile leaves the other rooms as the game has them', () => {
  const labs = custom('E8:path E7:path D8:sacrifice D7:garrison F7:synth')
  const state = turn('E8:path E7:path D8:sacrifice D7:garrison F7:surgeon', { ...labs, hand: hand('synth') })
  const plan = planTurn(state)
  assert.equal(given(plan), 'F7')
  assert.deepEqual(playedInGame(state, plan), plan.board.map((c) => c?.id))
  const forge = custom('E8:path E7:path D8:sacrifice D7:smithy F7:golem')
  const works = turn('E8:path E7:path D8:sacrifice D7:smithy F7:surgeon', { ...forge, hand: hand('golem') })
  const moved = planTurn(works)
  const base = planTurn({ ...works, sacrifice: false })
  assert.ok(moved.board[at('D7')].t >= base.board[at('D7')].t, 'the Smithy keeps the tier of this turn')
  assert.deepEqual(playedInGame(works, moved), moved.board.map((c) => c?.id))
})

test('a leftover card can pay for the upgrade and leaves nothing behind', () => {
  const state = turn(own, { snake: false, hand: leftover() })
  const without = planTurn({ ...state, sacrifice: false })
  assert.deepEqual([without.moves.length, without.skipped.length], [1, 1], 'nothing needs the second Path')
  const plan = planTurn(state)
  assert.deepEqual([thrown(plan).map((m) => m.i), plan.skipped], [[plan.sacrifice.i], []])
  const raised = without.board.slice()
  raised[at('C5')] = { ...raised[at('C5')], t: 2 }
  assert.deepEqual(plan.board, raised)
})

test('a throwaway never stands where it would hurt if it stayed', () => {
  for (const mode of [{ snake: false }, { smithies: true }]) {
    const state = turn(own, { ...mode, hand: leftover() })
    const plan = planTurn(state)
    for (const { i } of thrown(plan)) {
      const stuck = reachable(place(state.board, i, tile('path', 1, 10)))
      for (const j of [at('I3'), at('I5')]) assert.ok(!stuck.has(j), 'a reward room must stay cut off')
    }
    if (!mode.smithies) assert.equal(thrown(plan).length, 1)
  }
})

test('a leftover card that belongs on the freed tile goes there right away', () => {
  const state = turn(surgeons + 'surgeon', { ...custom(surgeons + 'commander'), hand: hand('commander') })
  const plan = planTurn(state)
  const refill = plan.moves.at(-1)
  assert.deepEqual([given(plan), coord(refill.i), refill.after], ['F7', 'F7', true])
  assert.equal(plan.board[at('F7')].id, 'commander')
  assert.deepEqual([plan.skipped, chamber(plan.board).t], [[], 2])
  const done = { ...state, ...recordPlan(state, plan) }
  assert.equal(done.board[at('F7')].id, 'commander')
  const next = { ...state, ...notOffered(state, plan) }
  assert.equal(next.board[at('F7')].id, 'surgeon', 'nothing went down after the card')
  assert.deepEqual(next.hand.map((c) => c.id), ['commander'])
  const stored = planTurn({ ...state, hand: [], inventory: ['add:commander'] })
  assert.deepEqual([coord(stored.moves.at(-1).i), stored.moves.at(-1).after], ['F7', true])
  assert.deepEqual(recordPlan({ ...state, hand: [], inventory: ['add:commander', 'lock'] }, stored).inventory, ['lock'])
  assert.deepEqual(notOffered({ ...state, hand: [], inventory: ['add:commander'] }, stored).inventory, ['add:commander'])
})

test('screenshots follow the sacrifice and the card that takes its place', () => {
  const state = turn(surgeons + 'surgeon', { ...custom(surgeons + 'commander'), hand: hand('commander') })
  const plan = planTurn(state)
  assert.deepEqual(carryOut(state, plan).map((c) => c && [c.id, c.t]), plan.board.map((c) => c && [c.id, c.t]))
  const photo = (board, cards) => ({ board: Object.fromEntries(board.map((c, i) => [i, c && { id: c.id, t: c.t, mask: c.mask }])), hand: cards, inventory: [], lit: [] })
  const altar = state.board.findIndex((c) => c?.id === 'sacrifice')
  const cut = state.board.with(at('F7'), null)
  cut[altar] = { ...cut[altar], t: 2 }
  const freed = understand(state, plan, photo(cut, hand('commander')))
  const rest = planTurn(reload(freed.next))
  assert.equal(chamber(freed.next.board).t, 2)
  assert.deepEqual([freed.next.turn, rest.sacrifice, rest.moves.map((m) => coord(m.i))], [state.turn, undefined, ['F7']])
  const done = understand(freed.next, rest, photo(plan.board, []))
  assert.deepEqual([planTurn(done.next).moves, done.next.hand, done.next.sacrifice], [[], [], false])
})

test('Rush gives up nothing while it does not know where the road goes', () => {
  assert.deepEqual(choices(turn('E3-E8:path D8:sacrifice F8:garrison F6:path', { rush: true })), ['nothing'])
})

test('the card comes with a Chamber placed this turn and never decides that turn', () => {
  const layout = custom(surgeons + 'commander')
  const state = turn('E8:path E7:path F8:surgeon F7:surgeon', { ...layout, sacrifice: false, hand: hand('sacrifice') })
  const plan = planTurn(state)
  assert.deepEqual(plan.moves.map((m) => coord(m.i)), ['D8'])
  assert.deepEqual([given(plan), chamber(plan.board).t], ['F7', 2])
  const standing = { ...state, board: temple('E8:path E7:path D8:sacrifice F8:surgeon F7:surgeon'), hand: [] }
  assert.equal(given(planTurn(standing)), 'nothing', 'no card, no sacrifice')
  const idle = turn('E8:path E7:path D9:golem F4:architect', { sacrifice: false, hand: hand('sacrifice') })
  const plain = followLayout(idle, layoutFor(idle))
  assert.deepEqual(planTurn(idle).moves, plain.moves, 'the card has no say in where the Chamber goes')
})

test('the card keeps Paths connected to the entrance even when rooms give a way around', () => {
  const lit = (layout) => sacrificable(temple(layout)).map(coord).sort().join(' ')
  const ring = 'E7-E8:path D8:path C8:path C7:path D7:smithy B8:garrison'
  assert.equal(lit(ring), 'B8 C7 D7 E7')
  assert.equal(lit(ring + ' C9:path'), 'B8 C7 C9 D7 E7')
  assert.equal(lit(ring + ' D9:path C9:path'), 'B8 C7 C9 D7 D8 D9 E7')
  assert.equal(lit('E7-E8:path D7:sacrifice E6:architect F8:garrison'), 'D7 F8')
})

const small = `B4:architect H7:path G7:path E7:path D7:golem E6:vault F7:smithy:2 G6:garrison D6:smithy G8:path F8:path
  E8:path D8:path F9:path D9:golem C9:smithy:2 H6:generator:2`

test('a room can keep another room connected, but cannot replace a link between Paths', () => {
  const board = temple(`B3:golem C3:smithy D3:architect F3:alchemy G3:armoury H3:legion A4:armoury B4:smithy
    E4:alchemy F4:thaumaturge G4:alchemy H4:spymaster B5:armoury E5:thaumaturge F5:sacrifice G5:armoury H5:legion
    A6:commander B6:garrison:4 E6:golem F6:path G6:surgeon H6:spymaster I6:legion B7:commander C7:garrison D7:golem
    E7:path F7:path G7:path I7:armoury B8:synth C8:commander D8:path E8:path F8:path G8:corruption I8:armoury
    B9:path C9:path D9:path F9:commander G9:garrison H9:commander I9:garrison`)
  assert.equal(sacrificable(board).map(coord).sort().join(' '), 'A4 A6 B8 D7 D8 E4 E5 E6 E7 F3 F8 G3 G4 G5 G6 G7 G8 H3 H4 I7 I8')
})

test('a spare four-way Path raises the Chamber without touching a shortcut', () => {
  const state = turn(
    'H4:architect B5:thaumaturge A6:sacrifice B6:generator:3 C6:garrison E6:vault F6:smithy:2 A7:thaumaturge B7:path C7:path D7:smithy:2 E7:path F7:golem B8:garrison D8:path E8:path D9:path F9:golem G9:smithy:2',
    { turn: 3, hand: [tile('path', 1, 6), tile('path', 1, 15)] },
  )
  state.board[at('C8')] = tile('path', 1, 11)
  state.board[at('F8')] = tile('path', 1, 10)
  assert.equal(sacrificable(state.board).map(coord).sort().join(' '), 'A6 A7 B5 B8 C6 D7 D9 E6 F6 F8 G9')
  const plan = planTurn(state)
  assert.equal(given(plan), 'G8')
  assert.deepEqual(thrown(plan), [{ index: 1, i: at('G8'), spare: true }])
  assert.equal(chamber(plan.board).t, 2)
  assert.deepEqual(playedInGame(state, plan), plan.board.map((c) => c?.id))
})

test('a better Chamber is worth it in a small temple too', () => {
  for (const [layout, spots] of [
    [small, 'G9 C8 H8 I7 H5 I6'],
    ['B4:architect G7:path E7:path F7:smithy G8:path F8:path E8:path D8:path F9:path D9:golem C9:smithy:2', 'G9 E6 D7 H7'],
  ])
    for (const cell of spots.split(' ')) {
      const board = temple(`${layout} ${cell}:sacrifice`)
      const { lift } = snakeJudge(board, atlasRules(turn('E8:path', {})))
      const better = place(board, at(cell), tile('sacrifice', 2), 4)
      assert.ok(lift(better) > 0, cell)
      assert.ok(lift(place(board, at(cell), tile('sacrifice', 3), 4)) > lift(better), cell)
    }
})

test('a Chamber placed in a small temple clears a loose Path right away', () => {
  const state = turn(small, { sacrifice: false, hand: hand('sacrifice') })
  const plan = planTurn(state)
  const { i, card } = plan.sacrifice
  assert.equal(card.id, 'path')
  assert.ok(sacrificable(state.board).includes(i))
  assert.deepEqual([plan.board[i], chamber(plan.board).t], [null, 2])
})

test('a tier III Chamber only clears what is in the way, a cut-off one does nothing', () => {
  const layout = custom(surgeons + 'commander')
  const full = turn((surgeons + 'surgeon').replace('sacrifice', 'sacrifice:3'), layout)
  assert.deepEqual([given(planTurn(full)), chamber(planTurn(full).board).t], ['F7', 3])
  const cards = { rush: turn(road.replace('sacrifice', 'sacrifice:3'), { rush: true }) }
  cards.layout = turn('E8:path E7:path D8:sacrifice:3 F8:path F7:path E6:path', custom('E8:path E7:path D8:sacrifice'))
  for (const state of Object.values(cards)) {
    assert.equal(given(planTurn(state)), 'nothing', 'a dead end still takes a loss')
    const lower = state.board.map((c) => (c?.id === 'sacrifice' ? { ...c, t: 1 } : c))
    assert.notEqual(given(planTurn({ ...state, board: lower })), 'nothing')
  }
  const done = { ...full, ...custom(surgeons + 'surgeon'), hand: hand('synth') }
  assert.deepEqual([given(planTurn(done)), thrown(planTurn(done))], ['nothing', []])
  const apart = turn('E8:path E7:path B3:sacrifice D7:surgeon F8:surgeon F7:surgeon', layout)
  assert.equal(given(planTurn(apart)), 'nothing')
})

function lottery(seed) {
  let s = seed * 7919 + 1
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  return { next, pick: (list) => list[Math.floor(next() * list.length)] }
}
function randomTemple({ next, pick }, cards) {
  let board = start()
  const spots = Array.from({ length: 54 }, (_, i) => i).filter((i) => i !== 4)
  board[pick(spots)] = tile('architect')
  for (let n = 0; n < cards; n++) {
    const card = next() < 0.4 ? tile('path', 1, pick([5, 10, 7, 14, 15])) : tile(pick(offered))
    const active = reachable(board)
    const free = [...options(board, active)].filter(([i, near]) => i !== 4 && eligible(board, i, card, near, active))
    if (free.length) board = place(board, pick(free)[0], card)
  }
  if (!chamber(board)) {
    const active = reachable(board)
    const free = [...options(board, active)].filter(([i, near]) => eligible(board, i, tile('sacrifice'), near, active))
    if (free.length) board = place(board, pick(free)[0], tile('sacrifice'))
  }
  return board
}
function toDoor(board) {
  const goal = board.map((c) => (['architect', 'access'].includes(c?.id) ? null : c))
  goal[at('E1')] = tile('architect')
  return bossRoute(goal).cost
}
function playedInGame(state, plan) {
  let board = state.board
  const put = ({ index, i }) => {
    const near = options(board, reachable(board)).get(i)
    assert.ok(near && eligible(board, i, plan.cards[index], near), plan.cards[index].id + ' at ' + coord(i))
    board = place(board, i, plan.cards[index], 4)
  }
  plan.moves.filter((m) => !m.after).forEach(put)
  assert.ok(sacrificable(board).includes(plan.sacrifice.i), 'the game does not light it up')
  assert.equal(board[plan.sacrifice.i].id, plan.sacrifice.card.id)
  board = board.with(plan.sacrifice.i, null)
  plan.moves.filter((m) => m.after).forEach(put)
  return board.map((c) => c?.id)
}
const temples = [...Array(150).keys(), 254, 310, 2307]
const layout = 'TS11B5h4FJRVXI1RAhL3JqwEEKtvWsuYsoLT7ZIZB9C5Q4o9QmCjZVg0tZNN'
const modes = {
  rush: { rush: true },
  smithies: { smithies: true },
  snake: {},
  open: { snake: false },
  custom: { custom: true, layout },
}

test('a spare room that holds the temple together stays where it is', () => {
  const state = turn(
    'G2:architect F5:path G5:path H5:sacrifice:2 F6:smithy:2 G6:path G7:path F8:smithy:2 G8:path H8:alchemy C9:smithy:2 D9:golem F9:path G9:path',
    {
      ...modes.custom,
      hand: hand('armoury', 'corruption', 'surgeon', 'synth', 'smithy'),
      inventory: ['upgrade', 'add:thaumaturge'],
    },
  )
  const plain = planTurn({ ...state, sacrifice: false })
  assert.ok(plain.moves.some((m) => coord(m.i) === 'F7'), 'the Armoury at F7 closes the loop that frees G8')
  const plan = planTurn(state)
  assert.ok(!sacrificable(plain.board).includes(at('G8')))
  assert.equal(given(plan), 'E8')
  assert.equal(plan.sacrifice.card.id, 'surgeon')
  assert.equal(plan.board[at('G8')].id, 'path')
  assert.equal(plan.board[at('F7')].id, 'armoury')
  assert.deepEqual(playedInGame(state, plan), plan.board.map((c) => c?.id))
})

for (const [name, mode] of Object.entries(modes))
  test(`in ${name} random temples keep every tile they need`, () => {
    let used = 0
    for (const seed of temples) {
      const luck = lottery(seed)
      const cards = Array.from({ length: 3 }, () => tile(luck.pick(offered.filter((id) => id !== 'sacrifice'))))
      const board = randomTemple(luck, 8 + (seed % 20))
      const state = { ...initial(), phase: 'review', atlasReady: true, sacrifice: true, ...mode, board, hand: cards }
      const plan = planTurn(state)
      const layout = mode.rush ? null : layoutFor(state)
      const plain = layout ? followLayout(state, layout) : calculatePlan(state)
      const list = (moves) => moves.map((m) => m.index + '@' + coord(m.i)).sort()
      const [temporary] = thrown(plan)
      const extra = plan.moves.filter((m) => (m.after && !temporary) || !plain.moves.some((x) => x.index === m.index))
      const kept = plain.moves.filter((m) => !extra.some((x) => x.index === m.index))
      assert.deepEqual(list(plan.moves), list([...kept, ...extra]), 'the card never changes what goes down')
      if (!plan.sacrifice) {
        assert.deepEqual(extra, [])
        continue
      }
      used++
      const { i, card } = plan.sacrifice
      const label = `${name} ${seed}: ${card.id} at ${coord(i)}`
      const before = plain.board
      const moved = plain.moves.find((m) => extra.some((x) => x.index === m.index))?.i
      if (!mode.rush)
        for (const [j, c] of before.entries())
          if (c && j !== i && j !== moved) assert.ok(plan.board[j].t >= c.t, label + ' costs ' + c.id + ' at ' + coord(j) + ' a tier')
      assert.deepEqual(playedInGame(state, plan), plan.board.map((c) => c?.id), label)
      assert.ok(extra.length < 2 && extra.every((m) => m.i === i), label)
      const listed = plan.moves.find((m) => m.i === i && !m.after)
      assert.ok(!listed || (listed.spare && !listed.side && listed === plan.moves.filter((m) => !m.after).at(-1)), label + ' is listed immediately before sacrifice')
      if (temporary && plan.moves.some((m) => m.after)) {
        const placed = plan.moves.slice(0, plan.moves.indexOf(temporary))
        const prefix = playMoves(state, plan.cards, placed)
        assert.deepEqual(unsureAnchors(state.board, prefix, i, card), [], label + ' needs an uncertain Path')
        assert.deepEqual(list(plan.moves.filter((m) => m !== temporary)), list(plain.moves), label)
        assert.deepEqual(plan.board.map((c) => c?.id), plain.board.map((c) => c?.id), label)
        assert.deepEqual(carryOut(state, plan).map((c) => c?.t), plan.board.map((c) => c?.t), label)
        assert.equal(chamber(plan.board).t, Math.min(3, chamber(before).t + 1), label)
        assert.equal(notOffered(state, plan).board[i].id, card.id)
        continue
      }
      const refill = extra.find((m) => m.after)
      assert.equal(plan.board[i] ? baseRoom(plan.board[i].id) : undefined, refill && plan.cards[refill.index].id, label)
      assert.ok(!['architect', 'sacrifice', ...restricted].includes(card.id), label)
      const left = reachable(plan.board)
      for (const j of reachable(before)) if (j !== i && j !== moved) assert.ok(left.has(j), label + ' cut off ' + coord(j))
      assert.equal(chamber(plan.board).t, Math.min(3, chamber(before).t + 1), label)
      if (!before[i]) {
        const [move] = thrown(plan)
        const stuck = place(before, i, plan.cards[move.index], 4)
        if (linked(stuck, i).length > 1) {
          const ends = [...options(before, left)].filter(([j]) => !plain.moves.some((m) => m.i === j) && linked(place(before, j, card, 4), j).length === 1)
          assert.ok(ends.every(([j, near]) => !eligible(before, j, card, near)), label + ' closes a loop for nothing')
        }
        if (name === 'snake' && findSnake(before).arms.flatMap(wayAhead).includes(i)) {
          assert.equal(card.id, 'path', label + ' is a tile the Snake needs')
          assert.deepEqual(unsureAnchors(state.board, before, i, card), [], label + ' needs an uncertain Path')
          assert.deepEqual(carryOut(state, plan).map((c) => c?.id), before.map((c) => c?.id), label)
        }
        if (mode.custom) {
          const { landing } = layoutStatus(before, layout.cells)
          assert.ok(!layout.cells[i] && !landing.has(i), label + ' is a tile the layout needs')
        }
        if (mode.rush) assert.ok(card.id !== 'path' && i >= 45 && !bossRoute(before).tiles.includes(i), label)
        const spots = (board, id) =>
          [...options(board, reachable(board))].filter(([j, near]) => eligible(board, j, tile(id), near)).length
        if (mode.smithies)
          for (const id of ['smithy', 'golem', 'generator'])
            assert.ok(spots(stuck, id) >= Math.min(2, spots(before, id)), label + ' leaves no room for a ' + id)
        continue
      }
      if (mode.rush) {
        const [now, then] = [bossRoute(before), bossRoute(plan.board)]
        assert.deepEqual(plan.route, then, label)
        assert.ok(!now.tiles.includes(i), label + ' is road')
        assert.ok(then.steps <= now.steps && then.cost <= now.cost, label)
        assert.ok(doorsNeed(plan.board) <= doorsNeed(before), label)
        assert.ok(card.id === 'path' || then.cost < now.cost || toDoor(plan.board) < toDoor(before), label)
      } else if (mode.custom) {
        assert.ok(!fits(before, layout.cells, i), label + ' is part of the layout')
        assert.ok(card.id === 'path' || layout.cells[i], label + ' is a spare room')
      } else {
        assert.equal(card.id, 'path', label)
        assert.ok(name !== 'snake' || !findSnake(before).arms.flatMap(builtTiles).includes(i), label + ' is in the Snake')
      }
    }
    assert.ok(used >= 5, used + ' temples used the card')
  })

test('a tile the game does not offer stays, with every card placed so far', () => {
  const state = turn(own, { snake: false, hand: leftover() })
  const plan = planTurn(state)
  const [move] = thrown(plan)
  const next = { ...state, ...notOffered(state, plan) }
  assert.equal(next.board[move.i].id, plan.cards[move.index].id)
  assert.equal(chamber(next.board).t, 1)
  assert.equal(next.hand.length, state.hand.length - plan.moves.length)
  assert.deepEqual([next.sacrifice, next.unoffered], [true, [move.i]])
  assert.ok(next.turnStart > 0)
  assert.notEqual(planTurn(next).sacrifice?.i, move.i)
  assert.deepEqual(reload(next).unoffered, [move.i])
  assert.equal(notOffered(state, planTurn({ ...state, sacrifice: false })), null)
})

test('after a refusal the next best tile follows, but no throwaway', () => {
  const dead = 'E3-E8:path D8:sacrifice F8:garrison F6:path D4:path C2:architect'
  assert.deepEqual(choices(turn(dead, { rush: true })).sort(), ['D4', 'F6', 'nothing'])
  const thrownFirst = choices(turn(own, { snake: false, hand: leftover() }))
  assert.deepEqual([thrownFirst.length, thrownFirst[1]], [2, 'nothing'])
  const spare = { snake: false, hand: hand('path', 'path', 'path') }
  const first = turn('E8:path F8:vault D9:sacrifice D2:architect', spare)
  const second = { ...first, ...notOffered(first, planTurn(first)) }
  assert.deepEqual([thrown(planTurn(first)).length, thrown(planTurn(second)).length], [1, 0])
  assert.ok(second.hand.length, 'there is still a card to throw in')
  const rooms = turn('E8:path E7:path D8:sacrifice D7:surgeon F8:surgeon F7:surgeon', custom(surgeons + 'commander'))
  const layout = custom('E8:path E7:path D8:sacrifice D7:commander F8:commander F7:commander')
  assert.equal(new Set(choices({ ...rooms, ...layout })).size, 4, 'other rooms in the way still get their turn')
})

test('finishing the turn books the sacrifice and uses up the card', () => {
  const state = turn(surgeons + 'surgeon', custom(surgeons + 'commander'))
  const plan = planTurn(state)
  const done = { ...state, ...recordPlan(state, plan) }
  assert.equal(done.board[at('F7')], null)
  assert.equal(chamber(done.board).t, 2)
  assert.deepEqual([done.sacrifice, done.unoffered], [false, []])
  assert.equal(done.pending.sent, 3)
  const entered = reload(done)
  assert.equal(completeRun(entered, runLayout(entered).board).farm.history.at(-1).sent, 3)
  const pasted = openedTurn(state, plan)
  assert.equal(pasted.board[at('F7')], null)
})

test('a refused Path keeps the card of a Chamber placed before it', () => {
  const layout = custom('E8:path E7:path D8:sacrifice E6:path')
  const board = temple('E8:path E7:path')
  board[at('E7')].seen = true
  const state = { ...turn('E8:path', { ...layout, sacrifice: false, hand: hand('sacrifice', 'path') }), board }
  const plan = planTurn(state)
  assert.deepEqual(plan.moves.map((m) => coord(m.i)).sort(), ['D8', 'E6'])
  const step = plan.moves.findIndex((m) => coord(m.i) === 'E6')
  const next = { ...state, ...refuse(state, plan, at('E6')) }
  assert.equal(!!chamber(next.board), step === 1)
  assert.equal(next.sacrifice, step === 1)
})

test('the card outlasts a reroll unless it was used', () => {
  const state = turn(surgeons + 'surgeon', { ...custom(surgeons + 'surgeon'), inventory: ['reroll'], hand: hand('vault') })
  const plan = { ...planTurn({ ...state, sacrifice: false }), reroll: true, skipped: [0] }
  assert.equal(recordPlan(state, plan, true).sacrifice, true)
  assert.equal(recordPlan(state, { ...plan, sacrifice: { i: at('F7') } }, true).sacrifice, false)
  assert.equal(recordPlan({ ...state, sacrifice: false }, plan, true).sacrifice, false)
  assert.equal(recordPlan(state, { ...plan, reroll: false }).sacrifice, false)
  const refused = { ...state, unoffered: [at('F7')] }
  assert.deepEqual(recordPlan(refused, plan, true).unoffered, [at('F7')], 'still the same turn')
  assert.deepEqual(recordPlan(refused, { ...plan, reroll: false }).unoffered, [])
})

test('a red card on a screenshot waits in the hand, also while the last run is still open', () => {
  const base = { ...initial(), phase: 'plan' }
  const board = { 76: tile('path'), 67: tile('sacrifice'), 58: tile('corruption') }
  const cards = [tile('path'), tile('sacrificial'), tile('spymaster')]
  const next = applyCapture(base, { board, hand: cards })
  assert.deepEqual(next.hand.map((c) => c.id), ['path', 'spymaster'])
  assert.deepEqual([next.sacrifice, next.encounter], [true, null])
  assert.equal(reload(next).sacrifice, true)
  assert.equal(applyCapture(next, { hand: hand('path') }).sacrifice, false, 'a new hand without it')
  assert.equal(applyCapture(next, { inventory: ['lock'] }).sacrifice, true, 'the hand did not change')
  const refused = { ...next, unoffered: [58] }
  assert.deepEqual(applyCapture(refused, { board, hand: cards }).unoffered, [58], 'still the same turn')
  assert.equal(applyCapture(base, { board: { ...board, 67: tile('path') }, hand: cards }).sacrifice, false)
  const closing = { ...base, board: Object.assign(base.board.slice(), board) }
  closing.run = { ...recordPlan({ ...closing, phase: 'review' }, planTurn(closing)).run, step: 'update' }
  const after = applyCapture(closing, { hand: cards })
  assert.equal(after.run.step, 'update')
  assert.equal(reload({ ...after, ...completeRun(after, runLayout(after).board) }).sacrifice, true)
})

test('a save from the old marking step still knows about the card', () => {
  const saved = { ...turn('E8:path D8:sacrifice', { phase: 'plan', sacrifice: undefined }) }
  saved.encounter = { kind: 'altar', area: '75+', secrets: true, cards: [{ id: 'sacrificial' }], tiles: [], review: false }
  const loaded = reload(saved)
  assert.deepEqual([loaded.encounter, loaded.sacrifice], [null, true])
  const apart = { ...saved, board: temple('E8:path') }
  assert.deepEqual([reload(apart).encounter, reload(apart).sacrifice], [null, false], 'no Chamber, no card')
  for (const unoffered of [undefined, 'x', [at('D8'), at('D8'), 80, -1, 'a', 'length']])
    assert.deepEqual(reload({ ...saved, unoffered }).unoffered, Array.isArray(unoffered) ? [at('D8')] : [])
})

test('a new Path stays when another Path needs it to reach the entrance', () => {
  const state = turn('E8:path E7:sacrifice F8:vault D2:architect', { hand: hand('path', 'path') })
  const plan = planTurn(state)
  assert.deepEqual(plan.moves.map((m) => coord(m.i)), ['D8', 'D7'])
  assert.equal(plan.sacrifice, undefined)
  assert.ok(playMoves(state, plan.cards, plan.moves))
})

test('a Path needed for placement stays first even when it can be sacrificed last', () => {
  const cards = [tile('path'), tile('path', 1, 6)]
  const state = turn('E8:path E7:sacrifice F8:vault D2:architect C7-C9:path D9:path', { hand: cards, unoffered: ['D9', 'C9', 'C8', 'C7', 'D7'].map(at) })
  const moves = [
    { index: 0, i: at('D8') },
    { index: 1, i: at('D7') },
  ]
  const board = playMoves(state, cards, moves)
  assert.ok(board)
  assert.equal(playMoves(state, cards, moves.toReversed()), null)
  const plan = giveUp(state, solved(state, cards, { board, moves, skipped: [] }), null)
  assert.equal(given(plan), 'D8')
  assert.deepEqual(plan.moves, moves)
})

test('the turn with four green tiles uses C9 after the Spymaster, Vault, Lab and Vault', () => {
  const state = turn(
    'H4:architect A6:sacrifice:2 B6:generator:2 C6:garrison F6:smithy:2 A7:surgeon B7:path C7:path D7:smithy:2 E7:path F7:golem:3 G7:generator B8:garrison C8:path D8:path E8:path F8:path G8:path H8:generator F9:golem:3',
    { atlasReady: false, turn: 5, hand: [...hand('vault', 'synth', 'vault'), tile('path', 1, 5), tile('spymaster')] },
  )
  state.board[at('C8')].mask = 11
  for (const cell of ['C8', 'D8', 'E7', 'G8']) state.board[at(cell)].proven = true
  const plain = planTurn({ ...state, sacrifice: false })
  const plan = planTurn(state)
  assert.deepEqual(plan.moves.map((m) => coord(m.i)), ['D9', 'G9', 'D6', 'E6', 'C9'])
  assert.equal(given(plan), 'C9')
  assert.deepEqual(plan.sacrifice.card, tile('path', 1, 5))
  assert.deepEqual(plan.board, plain.board.with(at('A6'), tile('sacrifice', 3)))
  assert.deepEqual(playedInGame(state, plan), plain.board.map((c) => c?.id))
  const refused = notOffered(state, plan)
  assert.equal(refused.board[at('C9')].id, 'path')
  assert.equal(chamber(refused.board).t, 2)
  assert.equal(refused.sacrifice, true)
})

test('use the only available Path spot before a room fills it, and replay both sides of the sacrifice', () => {
  const cards = [tile('path', 1, 5), tile('garrison')]
  const state = turn('D9:sacrifice F9:garrison', { snake: false, hand: cards })
  const i = at('E8')
  const move = { index: 1, i }
  const plain = solved(state, cards, { board: place(state.board, i, cards[1]), moves: [move], skipped: [0] })
  const plan = giveUp(state, plain, null)
  assert.deepEqual(plan.moves, [{ index: 0, i, spare: true }, { ...move, after: true }])
  assert.deepEqual(plan.skipped, [])
  assert.deepEqual(plan.board, plain.board.with(at('D9'), tile('sacrifice', 2)))
  assert.deepEqual(carryOut(state, plan), plan.board)
  const refused = notOffered(state, plan)
  assert.deepEqual(refused.hand, [cards[1]])
  assert.equal(refused.board[i].id, 'path')
  assert.equal(chamber(refused.board).t, 1)
  const picture = (board, hand) => ({ board: { ...board }, hand, inventory: [], lit: [] })
  const placed = understand(state, plan, picture(refused.board, [tile('sacrificial'), cards[1]]))
  assert.equal(placed.plan.sacrifice.i, i)
  assert.deepEqual(placed.plan.moves, [{ index: 0, i, after: true }])
  const cut = understand(state, plan, picture(plan.board.with(i, null), [cards[1]]))
  assert.equal(cut.plan.sacrifice, undefined)
  assert.deepEqual(cut.plan.moves, [{ index: 0, i }])
  assert.deepEqual(carryOut(cut.next, cut.plan), plan.board)
  const done = understand(state, plan, picture(plan.board, []))
  assert.deepEqual(done.plan.moves, [])
  assert.equal(done.next.sacrifice, false)
  assert.deepEqual(done.next.hand, [])
})

test('a stored room that replaces a temporary Path only spends its medallions after the cut', () => {
  const path = tile('path', 1, 5)
  const state = turn('D9:sacrifice F9:garrison', { snake: false, hand: [path], inventory: ['add:garrison', 'lock'] })
  const i = at('E8')
  const card = tile('garrison')
  const plain = solved(state, [path, { ...card, source: 1 }], {
    board: place(state.board, i, { ...card, locked: true }),
    moves: [{ index: 1, i }],
    spend: [{ n: 0, i }, { n: 1, i }],
    skipped: [0],
  })
  const plan = giveUp(state, plain, null)
  assert.equal(given(plan), 'E8')
  assert.deepEqual(carryOut(state, plan), plan.board)
  assert.equal(plan.board[i].locked, true)
  assert.equal(plan.board[i].id, 'garrison')
  assert.deepEqual(recordPlan(state, plan).inventory, [])
  assert.deepEqual(notOffered(state, plan).inventory, state.inventory)
})

test('refusing a Path after a sacrifice keeps the upgrade and the other unplayed cards', () => {
  const cards = [tile('garrison'), tile('path', 1, 5), tile('smithy')]
  const state = turn('D9:sacrifice E8:path', { hand: cards })
  const i = at('E7')
  const plan = solved(state, cards, {
    moves: [{ index: 0, i, spare: true }, { index: 1, i, after: true }, { index: 2, i: at('E6'), after: true }],
    sacrifice: { i, card: cards[0] },
  })
  assert.deepEqual(unsureMoves(state, plan), [i])
  const next = refuse(state, plan, i)
  assert.equal(chamber(next.board).t, 2)
  assert.equal(next.sacrifice, false)
  assert.equal(next.board[i], null)
  assert.equal(next.board[at('E8')].converted, true)
  assert.deepEqual(next.hand, cards.slice(1))
})

test('a spare Armoury can go before the Golem and screenshots resume on the correct side of the cut', () => {
  const state = turn('D2:architect D8:sacrifice E8:corruption:2 F8:smithy G8:armoury:2 C9:armoury:2 D9:smithy F9:path G9:commander', {
    hand: hand('armoury', 'armoury', 'golem'),
  })
  state.board[at('F9')].mask = 14
  const plan = planTurn(state)
  const i = at('F7')
  assert.deepEqual(plan.moves, [{ index: 0, i, spare: true }, { index: 2, i, side: true, after: true }])
  const step = (state, plan, board, hand) => understand(state, plan, { board: { ...board }, hand, inventory: [], lit: [] })
  const placed = step(state, plan, place(state.board, i, tile('armoury')), hand('armoury', 'golem', 'sacrificial'))
  const first = planTurn(reload(placed.next))
  assert.equal(given(first), 'F7')
  assert.deepEqual(first.moves, [{ index: 1, i, side: true, after: true }])
  const cut = step(placed.next, first, plan.board.with(i, null), hand('armoury', 'golem'))
  const last = planTurn(reload(cut.next))
  assert.equal(given(last), 'nothing')
  assert.deepEqual(last.moves, [{ index: 1, i, side: true }])
  const done = step(cut.next, last, plan.board, hand('armoury'))
  assert.deepEqual(planTurn(reload(done.next)).moves, [])
})
