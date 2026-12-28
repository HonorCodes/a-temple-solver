import test from 'node:test'
import assert from 'node:assert/strict'
import { coord, unsureAnchors, matchExits } from './connections.mjs'
import { defaultFarm, eligible, options, paths, place, reachable, start, tile } from './engine.mjs'
import { applyCapture } from './capture-state.mjs'
import { layoutCells, chooseLayout } from './layouts.mjs'
import { encodeLayout } from './target.mjs'
import {
  beginRun,
  completeRun,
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

function playable(state) {
  const plan = planTurn(state)
  let board = state.board
  for (const { index, i } of plan.moves) {
    const active = reachable(board)
    const near = options(board, active).get(i)
    if (!near || !eligible(board, i, plan.cards[index], near, active)) return false
    board = place(board, i, plan.cards[index], 4)
  }
  return true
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
  const board = layout(beforeArchitect)
  const after = (name, mask) => !!matchExits(board, board[at(name)], at(name), mask).converted
  assert.equal(after('E6', straight), true)
  assert.equal(after('E3', straight), true)
  assert.equal(after('E4', straight), false)
  assert.equal(after('E7', 15), false)
  assert.equal(after('E4', straight | NW), false)
  assert.equal(after('E3', straight | NW), false)
  const mark = rebuilt(straight | SE)
  assert.equal(matchExits(board, mark, at('E5'), straight | SE), mark)
  assert.equal(matchExits(board, tile('path'), at('E8'), straight | NW).converted, undefined)
})

test('choosing the old exits again takes the mark back', () => {
  const board = layout(beforeArchitect)
  const wrong = matchExits(board, board[at('E3')], at('E3'), straight)
  assert.equal(wrong.converted, true)
  assert.equal(matchExits(board, wrong, at('E3'), 15), board[at('E3')])
  const saved = layout({ ...beforeArchitect, E3: rebuilt(15) })
  assert.equal(matchExits(saved, rebuilt(straight), at('E3'), 15).converted, true)
})

test('a screenshot after a run finds rebuilt Paths by their exits and keeps them after a reload', () => {
  const state = { ...rushing(beforeArchitect, []), phase: 'plan', scanned: 15 }
  state.run = { ...beginRun(state.board), step: 'update' }
  const seen = Object.fromEntries(
    ['E8', 'E6', 'E4', 'E3'].map((name) => [at(name), tile('path', 1, straight)]).concat([[at('E7'), tile('path')]]),
  )
  const next = applyCapture(state, { board: seen })
  const done = restore(JSON.stringify({ ...next, ...completeRun(next, runLayout(next).board) }))
  const marked = done.board.flatMap((c, i) => (c?.converted ? [coord(i)] : []))
  assert.deepEqual(marked, ['E3', 'E6'])
  assert.equal(done.scanned, 16)
  const proven = applyCapture(state, {
    board: { ...seen, [at('E4')]: rebuilt(straight), [at('E8')]: rebuilt(straight) },
  })
  assert.deepEqual(
    runLayout(proven).board.flatMap((c, i) => (c?.converted ? [coord(i)] : [])),
    ['E3', 'E4', 'E6', 'E8'],
  )
})

test('exits only prove a loss when the board before the run came from a screenshot too', () => {
  const fixed = { board: { [at('E6')]: tile('path', 1, straight) } }
  const byHand = { ...rushing(beforeArchitect, []), phase: 'plan' }
  byHand.run = { ...beginRun(byHand.board), step: 'update' }
  const next = runLayout(applyCapture(byHand, fixed)).board[at('E6')]
  assert.equal(next.mask, straight)
  assert.ok(!next.converted, 'the exits were a rough guess')
  const twice = applyCapture({ ...rushing(beforeArchitect, []), phase: 'plan', scanned: 16 }, fixed)
  assert.equal(twice.board[at('E6')].mask, straight)
  assert.ok(!twice.board[at('E6')].converted, 'nothing was lost since the last screenshot')
})

test('green tiles can clear a wrong mark until the temple is entered again', () => {
  const state = { ...initial(), phase: 'review', turn: 4, board: layout({ E8: rebuilt(15), E7: 15 }), hand: [tile('path')] }
  const seen = applyCapture(state, { board: { [at('E8')]: { ...tile('path'), converted: false } } })
  assert.equal(seen.board[at('E8')].converted, false)
  assert.deepEqual(unsureAnchors(seen.board, seen.board, at('D8'), tile('path')), [])
  const sent = recordPlan(seen, planTurn(seen))
  assert.equal('converted' in sent.board[at('E8')], false)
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
  assert.equal(next.board[at('E4')].converted, true)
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
  assert.deepEqual(placed(plan), ['path@D9', 'smithy@C9', 'path@F8'])
  assert.deepEqual(unsureMoves(state, plan).map(coord), ['F8'])
  const next = { ...state, ...refuse(state, plan, at('F8')) }
  assert.deepEqual(next.hand, [hand[0]])
  assert.equal(next.board[at('C9')].id, 'smithy')
  assert.equal(next.board[at('D9')].converted, false)
  assert.equal(next.board[at('E8')].converted, true)
  assert.equal(next.board[at('F8')], null)
  assert.equal(next.turnStart, 0)
  assert.ok(!placed(planTurn(next)).includes('path@F8'))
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
  const none = refuse(state, plan([0, 'E6'], [1, 'F9'], [2, 'D9']), at('E6'))
  assert.deepEqual(none.inventory, state.inventory)
  assert.equal('turnStart' in none, false)
})

test('Paths placed before a reroll can carry new ones until the temple is entered', () => {
  const board = layout({ E8: straight, C4: tile('architect') })
  const hand = [tile('path'), ...Array(5).fill(tile('thaumaturge'))]
  const state = { ...initial(), rush: true, phase: 'review', turn: 9, board, hand, inventory: ['reroll'] }
  const plan = planTurn(state)
  const [spot] = plan.moves.map(({ i }) => i)
  const next = { ...state, ...recordPlan(state, plan, true), phase: 'review', hand: [tile('path')] }
  assert.equal(next.board[spot].converted, false)
  assert.equal(next.board[at('E8')].converted, undefined)
  assert.deepEqual(unsureMoves(next, planTurn(next)), [])
  const sent = recordPlan(next, planTurn(next))
  assert.ok(sent.board.every((c) => c?.converted === undefined))
})

test('a temple saved before rebuilt Paths were known starts without proof', () => {
  const board = layout({ E8: { ...tile('path'), converted: false }, E7: rebuilt(15) })
  const { scanned, ...old } = { ...initial(), phase: 'review', turn: 9, board }
  const loaded = restore(JSON.stringify(old))
  assert.equal(scanned, 0)
  assert.equal(loaded.scanned, 0)
  assert.equal('converted' in loaded.board[at('E8')], false)
  assert.equal(loaded.board[at('E7')].converted, true)
  assert.equal(restore(JSON.stringify({ ...old, scanned: 9 })).board[at('E8')].converted, false)
  assert.equal(restore(JSON.stringify({ ...old, scanned: 10 })).scanned, 0)
})

test('no strategy places a Path or Generator beside a rebuilt road tile', () => {
  let seed = 7
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n
  const rooms = ['garrison', 'commander', 'armoury', 'smithy', 'golem', 'generator', 'alchemy', 'synth']
  const snake = encodeLayout(layoutCells(chooseLayout(layout({ C2: tile('architect') }), at('C2')).plan))
  for (const mode of [{ rush: true }, { smithies: true }, {}, { snake: false }, { custom: true, layout: snake }])
    for (let game = 0; game < 6; game++) {
      const board = layout({ C2: tile('architect') })
      for (const name of ['E8', 'E7', 'E6', 'D7', 'F7', 'E5']) board[at(name)] = random(3) ? rebuilt(15) : tile('path')
      const hand = Array.from({ length: 6 }, () => (random(2) ? tile('path', 1, paths[random(11)]) : tile(rooms[random(8)])))
      const state = { ...initial(), farm: defaultFarm, ...mode, phase: 'review', turn: 9, board, hand }
      assert.ok(playable(state), JSON.stringify({ mode, game }))
    }
})
