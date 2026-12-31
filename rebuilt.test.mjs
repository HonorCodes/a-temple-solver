import test from 'node:test'
import assert from 'node:assert/strict'
import { adj, coord, direction, matchExits, rebuild, unsureAnchors } from './connections.mjs'
import { defaultFarm, eligible, layoutFor, options, paths, place, reachable, start, tile } from './engine.mjs'
import { applyCapture, storedTile } from './capture-state.mjs'
import {
  beginRun,
  completeRun,
  editTile,
  initial,
  planTurn,
  recordPlan,
  refuse,
  restore,
  runLayout,
  unsureMoves,
} from './state.mjs'

const at = (name) => 'ABCDEFGHI'.indexOf(name[0]) + 9 * (Number(name[1]) - 1)
const [NE, SE, SW, NW] = [1, 2, 4, 8]
const straight = NE | SW
const rebuilt = (mask) => ({ ...tile('path', 1, mask), converted: true })

function layout(cells) {
  const board = start()
  for (const [name, card] of Object.entries(cells)) board[at(name)] = typeof card === 'number' ? tile('path', 1, card) : card
  return board
}

const photo = (cells) => layout(cells).map((c) => (c?.id === 'path' ? { ...c, seen: true } : c))
const marked = (board) => board.flatMap((c, i) => (c?.converted ? [coord(i)] : [])).sort()
const read = (cells) => Object.fromEntries(Object.entries(cells).map(([name, mask]) => [at(name), tile('path', 1, mask)]))
const updating = (board, turn = 16) => ({
  ...initial(),
  phase: 'plan',
  turn,
  board,
  run: { ...beginRun(board), step: 'update' },
})
const current = (state) => (state.run ? runLayout(state).board : state.board)

const beforeArchitect = {
  E8: straight,
  E7: 15,
  E6: straight | NW,
  E5: straight | SE,
  E4: straight,
  E3: 15,
  E2: tile('armoury', 2),
  E1: tile('smithy'),
  C4: tile('architect'),
}
const inGame = { ...beforeArchitect, E8: rebuilt(straight), E6: rebuilt(straight), E4: rebuilt(straight), E3: rebuilt(straight) }
const afterArchitect = {
  E8: straight,
  E7: 15,
  E6: straight | NW,
  E5: straight | SE,
  E4: straight | NW,
  D4: tile('garrison'),
  E2: tile('architect'),
  G1: tile('access'),
}

function spots(board, card) {
  const active = reachable(board)
  return [...options(board, active)]
    .filter(([i, near]) => eligible(board, i, card, near, active))
    .map(([i]) => coord(i))
    .sort()
}

function refusedInGame(state) {
  const plan = planTurn(state)
  const board = state.board.slice()
  return plan.moves.flatMap(({ index, i }) => {
    const card = plan.cards[index]
    const joins = (j) =>
      board[j]?.id === 'path' &&
      !board[j].converted &&
      (card.id === 'path' ? card.mask & direction(i, j) : board[j].mask & direction(j, i))
    const fits = !['path', 'generator'].includes(card.id) || adj[i].some(joins)
    board[i] = card
    return fits ? [] : [card.id + '@' + coord(i)]
  })
}

const placed = ({ moves, cards }) => moves.map(({ index, i }) => cards[index].id + '@' + coord(i))
const rushing = (cells, hand) => ({ ...initial(), rush: true, phase: 'review', turn: 16, board: layout(cells), hand })

test('new Paths light up beside road tiles the game never rebuilt, and nowhere else', () => {
  const first = layout({ ...inGame, D4: tile('garrison') })
  assert.deepEqual(spots(first, tile('path')), ['D5', 'D7', 'D9', 'F5', 'F7', 'F9'])
  const second = layout({ ...afterArchitect, E8: rebuilt(straight), E6: rebuilt(straight), E4: rebuilt(straight | NW) })
  assert.deepEqual(spots(second, tile('path', 1, SE | SW)), ['D5', 'D7', 'D9'])
  assert.deepEqual(spots(second, tile('garrison')), ['D5', 'D6', 'D7', 'D8', 'D9', 'E3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9'])
})

test('a Path that lost its unused exits was rebuilt', () => {
  const board = photo({ ...beforeArchitect, D4: tile('garrison'), F6: tile('smithy') })
  const after = (name, mask) => matchExits(board, board[at(name)], at(name), mask).converted
  assert.equal(after('E6', straight), true)
  assert.equal(after('E3', straight), true)
  assert.equal(after('E6', straight | SE), true, 'F6 opened an exit, the unused one is gone')
  assert.equal(after('E4', straight | NW), undefined, 'the Garrison at D4 only opened an exit')
  assert.equal(after('E4', straight), undefined)
  assert.equal(after('E7', 15), undefined)
  assert.equal(after('E3', straight | NW), undefined, 'nothing uses the exit to D3')
})

test('choosing the old exits again takes the mark back', () => {
  const board = photo(beforeArchitect)
  const wrong = matchExits(board, board[at('E3')], at('E3'), straight)
  assert.deepEqual(wrong, rebuilt(straight))
  assert.equal(matchExits(board, wrong, at('E3'), 15), board[at('E3')])
  const mark = rebuilt(straight | SE)
  assert.equal(matchExits(board, mark, at('E5'), straight | SE), mark)
  const saved = photo({ ...beforeArchitect, E3: rebuilt(15) })
  assert.equal(matchExits(saved, rebuilt(straight), at('E3'), 15).converted, true)
})

test('a screenshot after a run finds rebuilt Paths by their exits and keeps them after a reload', () => {
  const state = updating(photo(beforeArchitect))
  const next = applyCapture(state, { board: read({ E8: straight, E7: 15, E6: straight, E4: straight, E3: straight }) })
  const done = restore(JSON.stringify({ ...next, ...completeRun(next, current(next)) }))
  assert.deepEqual(marked(done.board), ['E3', 'E6'])
  assert.equal(done.board[at('E6')].seen, true)
  const green = { ...read({ E7: 15, E6: straight, E3: straight }), [at('E4')]: rebuilt(straight), [at('E8')]: rebuilt(straight) }
  assert.deepEqual(marked(current(applyCapture(state, { board: green }))), ['E3', 'E4', 'E6', 'E8'])
})

test('a second screenshot adds what the first one missed and corrects what it got wrong', () => {
  const state = updating(photo(beforeArchitect))
  const covered = applyCapture(state, { board: read({ E7: 15, E6: straight }) })
  assert.deepEqual(marked(current(covered)), ['E6'])
  const whole = applyCapture(covered, { board: read({ E7: 15, E6: straight, E3: straight }) })
  assert.deepEqual(marked(current(whole)), ['E3', 'E6'])
  const corrected = applyCapture(whole, { board: read({ E7: 15, E6: straight | NW, E3: straight }) })
  assert.deepEqual(marked(current(corrected)), ['E3'])
  assert.equal(current(corrected)[at('E6')].mask, straight | NW)
})

test('exits only prove a loss when a screenshot or a placed card showed them before', () => {
  const lost = { board: read({ E6: straight, E3: straight }) }
  assert.deepEqual(marked(current(applyCapture(updating(layout(beforeArchitect)), lost))), [])
  const typed = photo(beforeArchitect)
  typed[at('E6')] = matchExits([], { ...typed[at('E6')], proven: true }, at('E6'), 15)
  assert.deepEqual(typed[at('E6')], tile('path'))
  assert.deepEqual(marked(current(applyCapture(updating(typed), lost))), ['E3'])
  const state = rushing({ E8: straight, E7: 15, C4: tile('architect') }, [tile('path')])
  const sent = { ...state, ...recordPlan(state, planTurn(state)) }
  const [spot] = planTurn(state).moves.map(({ i }) => coord(i))
  assert.equal(spot, 'E6')
  sent.board[at('E5')] = tile('smithy')
  sent.run.step = 'update'
  assert.deepEqual(marked(current(applyCapture(sent, { board: read({ E6: straight }) }))), ['E6'])
})

test('a screenshot only vouches for exits it could read', () => {
  const board = layout({ E8: straight, E7: 15, E6: 15 })
  board[at('E6')].seen = true
  const cells = { ...read({ E8: straight }), [at('E7')]: { id: 'path' }, [at('E6')]: { id: 'path' } }
  const run = applyCapture(updating(board), { board: cells })
  const turn = applyCapture({ ...initial(), phase: 'plan', turn: 9, board }, { board: cells })
  for (const after of [completeRun(run, current(run)).board, turn.board])
    assert.deepEqual(['E8', 'E7', 'E6'].map((name) => after[at(name)].seen), [true, undefined, true])
})

test('a run nobody confirmed still shows in the next screenshot', () => {
  const state = { ...initial(), phase: 'review', turn: 9, board: photo(beforeArchitect) }
  state.board[at('E3')].proven = true
  const next = applyCapture(state, { board: read({ E6: straight, E3: straight, E7: straight | NW }) })
  assert.deepEqual(marked(next.board), ['E3', 'E6'])
  assert.equal(next.board[at('E3')].proven, undefined)
  const short = applyCapture({ ...state, board: photo({ E8: straight, E7: 15 }) }, { board: read({ E8: 15, E7: straight }) })
  assert.deepEqual(marked(short.board), [], 'nothing is known beyond E7')
})

test('green tiles only vouch for a Path until the next screenshot', () => {
  const green = { [at('E8')]: { ...tile('path'), converted: false, proven: true } }
  const state = { ...rushing({ E8: 15, C4: tile('architect') }, [tile('path')]), phase: 'plan' }
  const first = applyCapture(state, { board: { ...read({ E9: 15 }), ...green } })
  assert.equal(first.board[at('E8')].proven, true)
  assert.deepEqual(unsureMoves(first, planTurn(first)), [])
  const covered = applyCapture(first, { board: read({ E9: 15 }) })
  assert.equal(covered.board[at('E8')].proven, true)
  const later = applyCapture(first, { board: read({ E9: 15, E8: 15 }) })
  assert.equal('proven' in later.board[at('E8')], false)
  const plan = planTurn(later)
  assert.deepEqual(unsureMoves(later, plan), plan.moves.map(({ i }) => i))
})

test('the screenshot dialog shows a tile the way it gets stored', () => {
  const state = { ...initial(), phase: 'plan', turn: 9, board: photo({ ...beforeArchitect, D8: tile('smithy'), D7: rebuild(tile('path')) }) }
  const card = (mask, facts) => ({ ...tile('path', 1, mask), ...facts })
  const cases = [
    ['E6', card(straight), true],
    ['E6', card(straight | NW), false],
    ['E6', card(straight, { converted: false }), false],
    ['E6', card(straight | NW, { converted: true }), true],
    ['D8', card(15), true],
    ['D8', card(15, { converted: false, proven: true }), false],
    ['D7', card(15), true],
    ['D7', card(15, { converted: false }), false],
    ['F8', card(15), false],
  ]
  for (const [name, seen, converted] of cases) {
    const shown = storedTile(state, at(name), seen)
    assert.equal(!!shown.converted, converted, name + JSON.stringify(seen))
    assert.deepEqual(applyCapture(state, { board: { [at(name)]: seen } }).board[at(name)], shown)
    const { board } = restore(JSON.stringify({ ...state, board: Object.assign(state.board.slice(), { [at(name)]: shown }) }))
    assert.deepEqual(board[at(name)], { ...shown, locked: false })
  }
  assert.equal(storedTile(state, at('E6'), null), null)
  assert.deepEqual(storedTile(state, at('F8'), { id: 'path' }), { id: 'path' })
})

test('the entrance is never rebuilt', () => {
  const board = photo({ E8: 15 })
  board[at('E9')] = { ...tile('path'), seen: true }
  const next = applyCapture(updating(board), { board: read({ E9: straight, E8: 15 }) })
  assert.equal(current(next)[at('E9')].mask, straight)
  assert.deepEqual(marked(current(next)), [])
})

test('green tiles can clear a wrong mark until the temple is entered again', () => {
  const state = { ...initial(), phase: 'review', turn: 4, board: layout({ E8: rebuilt(15), E7: 15 }), hand: [tile('path')] }
  const green = { [at('E8')]: { ...tile('path'), converted: false, proven: true } }
  const seen = restore(JSON.stringify(applyCapture(state, { board: green })))
  assert.equal(seen.board[at('E8')].proven, true)
  assert.equal(seen.board[at('E8')].converted, false)
  assert.deepEqual(unsureAnchors(seen.board, seen.board, at('D8'), tile('path')), [])
  const sent = recordPlan(seen, planTurn(seen))
  assert.equal('proven' in sent.board[at('E8')], false)
  assert.deepEqual(unsureAnchors(sent.board, sent.board, at('D8'), tile('path')).map(coord), ['E8'])
  for (const converted of [true, false]) {
    const run = updating(layout({ E8: { ...tile('path'), seen: true, converted }, E7: 15 }))
    const kept = applyCapture(run, { board: green })
    assert.equal(completeRun(kept, current(kept)).board[at('E8')].proven, true)
  }
})

test('a screenshot marks rebuilt road and rooms that turned into Paths, and the Snake goes on', () => {
  const names = ['A7', 'A8', 'A9', 'B9', 'C9', 'D9']
  const lay = (card) => photo({ ...Object.fromEntries(names.map((name) => [name, card])), F4: tile('architect') })
  const dark = Object.fromEntries(names.map((name) => [at(name), rebuilt(15)]))
  const reload = (board) => {
    const state = { ...initial(), farm: defaultFarm, phase: 'review', turn: 9, board }
    return restore(JSON.stringify(applyCapture(state, { board: dark })))
  }
  const road = reload(lay(15))
  assert.deepEqual(marked(road.board), names)
  assert.ok(layoutFor(road).arms.some(({ tiles, built }) => tiles.length > built))
  const lost = applyCapture(updating(lay(tile('smithy'))), {
    board: Object.fromEntries(names.map((name) => [at(name), tile('path')])),
  })
  const rooms = reload(current(lost))
  assert.deepEqual(marked(rooms.board), names)
  assert.ok(layoutFor(rooms).arms.some(({ tiles, built }) => tiles.length > built))
})

test('a new shape for a rebuilt tile keeps what is known about it', () => {
  const board = layout({ E8: rebuild(tile('path')), E7: rebuilt(15) })
  const shaped = (name) => editTile(board, at(name), tile('path', 1, straight), 4)[at(name)]
  assert.deepEqual(shaped('E8'), rebuild(tile('path', 1, straight)))
  assert.deepEqual(shaped('E7'), rebuilt(straight))
  assert.deepEqual(rebuild({ ...tile('path'), proven: true }), rebuilt(15))
})

test('only Paths that rely on older road tiles can be refused', () => {
  const board = layout(beforeArchitect)
  const names = (after, name, card) => unsureAnchors(board, after, at(name), card).map(coord)
  assert.deepEqual(names(board, 'D4', tile('path')), ['E4'])
  assert.deepEqual(names(board, 'D9', tile('path')), [])
  assert.deepEqual(names(board, 'D4', tile('garrison')), [])
  assert.deepEqual(names(board, 'D5', tile('generator')), [])
  assert.deepEqual(names(board, 'F5', tile('generator')), ['E5'])
  const next = place(board, at('D5'), tile('path'))
  assert.deepEqual(names(next, 'D6', tile('path')), [])
  assert.deepEqual(names(next, 'D6', tile('path', 1, SE | SW)), ['E6'])
  assert.deepEqual(names(next, 'D4', tile('path', 1, SE | NW)), ['E4'])
})

test('Rush closes the last gap with a room when it cannot know if a Path still fits', () => {
  const both = planTurn(rushing(beforeArchitect, [tile('path'), tile('garrison')]))
  assert.deepEqual(placed(both), ['garrison@D4'])
  const only = planTurn(rushing(beforeArchitect, [tile('path')]))
  assert.deepEqual(placed(only), ['path@D4'])
})

test('one tap on a refused Path finds another spot in both reported turns', () => {
  const four = rushing(beforeArchitect, [tile('path')])
  const plan = planTurn(four)
  const next = { ...four, ...refuse(four, plan, at('D4')) }
  assert.deepEqual(next.board[at('E4')], rebuild(four.board[at('E4')]))
  assert.ok(!placed(planTurn(next)).includes('path@D4'))
  assert.equal(four.board[at('E4')].converted, undefined)
  const five = rushing(afterArchitect, [tile('path', 1, SE | SW), tile('path', 1, NE | SE | NW)])
  const open = planTurn(five)
  assert.ok(placed(open).includes('path@E3'))
  const moved = { ...five, ...refuse(five, open, at('E3')) }
  assert.equal(moved.board[at('E4')].converted, true)
  assert.ok(!placed(planTurn(moved)).includes('path@E3'))
  assert.equal(refuse(four, planTurn(rushing(beforeArchitect, [tile('garrison')])), at('D4')), null)
})

test('a refused Path keeps the steps before it and gives back the other cards', () => {
  const board = layout({ E8: straight, E7: 15, E6: straight | NW, C4: tile('architect') })
  const hand = [tile('path', 1, NE | SE | NW), tile('path', 1, NE | SE), tile('smithy')]
  const state = { ...initial(), farm: defaultFarm, phase: 'review', turn: 9, board, hand }
  const plan = planTurn(state)
  assert.deepEqual(placed(plan), ['smithy@D9', 'path@F8', 'path@D8'])
  assert.deepEqual(unsureMoves(state, plan).map(coord), ['F8', 'D8'])
  const next = { ...state, ...refuse(state, plan, at('F8')) }
  assert.deepEqual(next.hand, hand.slice(0, 2))
  assert.equal(next.board[at('D9')].id, 'smithy')
  assert.equal(next.board[at('E8')].converted, true)
  assert.equal(next.board[at('F8')], null)
  assert.equal(next.turnStart, 0)
  assert.ok(!placed(planTurn(next)).some((move) => ['path@F8', 'path@D8'].includes(move)))
  assert.equal(refuse(state, plan, at('D9')), null)
  assert.equal(refuse(state, plan, at('F7')), null)
})

test('a refused Path only spends the medallion rooms placed before it', () => {
  const board = layout({ E8: straight, E7: 15, C4: tile('architect') })
  const state = { ...initial(), phase: 'review', turn: 9, board, hand: [tile('path')], inventory: ['synth', 'waystone', 'path'] }
  const cards = [...state.hand, { ...tile('synth'), source: 1 }, { ...tile('path'), source: 3 }]
  const plan = (...moves) => ({ cards, moves: moves.map(([index, name]) => ({ index, i: at(name) })) })
  const both = refuse(state, plan([1, 'F9'], [2, 'D9'], [0, 'E6']), at('E6'))
  assert.deepEqual(both.inventory, ['waystone'])
  assert.deepEqual(both.hand, state.hand)
  assert.equal(both.board[at('D9')].proven, true)
  const none = refuse(state, plan([0, 'E6'], [1, 'F9'], [2, 'D9']), at('E6'))
  assert.deepEqual(none.inventory, state.inventory)
  assert.equal('turnStart' in none, false)
})

test('a refused Generator from Uromoti stays in the hand and its medallion is gone', () => {
  const board = layout({
    E8: 15,
    D8: tile('smithy'),
    D7: tile('golem'),
    F7: tile('garrison'),
    E5: tile('synth'),
    C2: tile('architect'),
  })
  const inventory = ['waystone', 'add:generator']
  const turn = { ...initial(), farm: defaultFarm, smithies: true, phase: 'review', turn: 9, board, inventory }
  const state = { ...turn, hand: [tile('golem')] }
  const plan = planTurn(state)
  assert.deepEqual(placed(plan), ['golem@D9', 'generator@E7'])
  const next = { ...state, ...refuse(state, plan, at('E7')) }
  assert.deepEqual(next.hand, [tile('generator')])
  assert.deepEqual(next.inventory, ['waystone'])
  assert.deepEqual(placed(planTurn(next)), ['generator@F9'])
  const full = { ...turn, hand: Array(12).fill(tile('garrison')) }
  const first = { cards: [...full.hand, { ...tile('generator'), source: 2 }], moves: [{ index: 12, i: at('E7') }] }
  const saved = restore(JSON.stringify({ ...full, ...refuse(full, first, at('E7')) }))
  assert.equal(saved.hand.length, 12)
  assert.deepEqual(saved.inventory, ['waystone'])
})

test('Paths placed before a reroll can carry new ones until the temple is entered', () => {
  const board = layout({ E8: straight, C4: tile('architect') })
  const hand = [tile('path'), ...Array(5).fill(tile('thaumaturge'))]
  const state = { ...initial(), rush: true, phase: 'review', turn: 9, board, hand, inventory: ['reroll'] }
  const plan = planTurn(state)
  const [spot] = plan.moves.map(({ i }) => i)
  const next = { ...state, ...recordPlan(state, plan, true), phase: 'review', hand: [tile('path')] }
  assert.equal(next.board[spot].proven, true)
  assert.equal(next.board[at('E8')].proven, undefined)
  assert.deepEqual(unsureMoves(next, planTurn(next)), [])
  const sent = recordPlan(next, planTurn(next))
  assert.ok(sent.board.every((c) => !c?.proven))
  assert.equal(sent.board[spot].seen, true)
})

test('a Path the player calls original can still be refused', () => {
  const state = rushing({ E8: { ...tile('path'), converted: false }, C4: tile('architect') }, [tile('path')])
  const loaded = restore(JSON.stringify(state))
  assert.equal(loaded.board[at('E8')].converted, false)
  const plan = planTurn(loaded)
  assert.deepEqual(unsureMoves(loaded, plan), plan.moves.map(({ i }) => i))
  assert.equal(refuse(loaded, plan, plan.moves[0].i).board[at('E8')].converted, true)
  const odd = { ...state, board: layout({ E8: { ...rebuilt(15), proven: true, seen: 1 } }) }
  assert.deepEqual(restore(JSON.stringify(odd)).board[at('E8')], { ...rebuilt(15), locked: false })
})

test('no strategy places a Path or Generator where the game refuses it', () => {
  let seed = 7
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n
  const rooms = ['garrison', 'commander', 'armoury', 'smithy', 'golem', 'generator', 'alchemy', 'synth']
  const snake = 'TS11B5h4FJRVXI1RAhL3JqwEEKtvWsuYsoLT7ZIZB9C5Q4o9QmCjZVg0tZNN'
  for (const mode of [{ rush: true }, { smithies: true }, {}, { snake: false }, { custom: true, layout: snake }])
    for (let game = 0; game < 6; game++) {
      const board = layout({ C2: tile('architect') })
      for (const name of ['E8', 'E7', 'E6', 'D7', 'F7', 'E5']) board[at(name)] = random(3) ? rebuilt(15) : tile('path')
      const hand = Array.from({ length: 6 }, () => (random(2) ? tile('path', 1, paths[random(11)]) : tile(rooms[random(8)])))
      const state = { ...initial(), farm: defaultFarm, ...mode, phase: 'review', turn: 9, board, hand }
      assert.deepEqual(refusedInGame(state), [], JSON.stringify({ mode, game }))
    }
})

test('Rush takes a confirmed Path when both sides make the same progress toward the boss', () => {
  const road = { E8: 15, E7: tile('vault'), D8: 15, F8: 15, E1: tile('architect') }
  for (const [source, step] of [['D8', 'D7'], ['F8', 'F7']]) {
    const state = rushing({ ...road, [source]: { ...tile('path'), proven: true } }, [tile('path')])
    const plan = planTurn(state)
    assert.deepEqual(placed(plan), ['path@' + step])
    assert.deepEqual(unsureMoves(state, plan), [])
  }
})

test('a Lab can reach Royal Access through a tier I Garrison but not a tier II one', () => {
  for (const tier of [1, 2]) {
    const board = layout({ F1: tile('garrison', tier), H1: tile('access') })
    for (let i = at('E1'); i <= at('E8'); i += 9) board[i] = tile('path')
    const active = reachable(board)
    const gap = at('G1')
    assert.equal(eligible(board, gap, tile('synth'), options(board, active).get(gap), active), tier === 1)
  }
})
