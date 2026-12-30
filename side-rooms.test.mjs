import test from 'node:test'
import assert from 'node:assert/strict'
import { adj, coord, eligible, options, paths, place, reachable, royalAtRisk, start, tile } from './engine.mjs'
import { looseTiles } from './connections.mjs'
import { offered } from './rooms.mjs'
import { bossRoute, calculatePlan, doorsNeed } from './rush.mjs'
import { encodeLayout, blank } from './target.mjs'
import { initial, planTurn } from './state.mjs'

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
const hand = (...ids) => ids.map((id) => tile(id))
const loose = (board) => looseTiles(board, reachable(board))
function temple(layout) {
  const board = start()
  for (const entry of layout.trim().split(/\s+/)) {
    const [cells, id, t = 1] = entry.split(':')
    const [first, last = first] = cells.split('-').map(at)
    for (let i = first; i <= last; i += 9) board[i] = tile(id, Number(t))
  }
  return board
}
const rushing = (layout, cards, more) => ({
  ...initial(),
  phase: 'review',
  rush: true,
  board: temple(layout),
  hand: cards,
  ...more,
})

function replay(state, plan) {
  let board = state.board
  for (const { index, i } of plan.moves) {
    const active = reachable(board)
    const near = options(board, active).get(i)
    assert.ok(near && eligible(board, i, plan.cards[index], near, active), coord(i) + ' is refused')
    board = place(board, i, plan.cards[index], state.atlasReady ? 4 : 3)
  }
  return board
}
const ids = (board) => board.map((c) => c?.id ?? null)
const sides = (plan) => plan.moves.filter((m) => m.side)
const openEnds = (board) => loose(board).filter((i) => board[i].id === 'path')

test('Rush puts spare rooms beside the road, where the temple loses them before the road', () => {
  const state = rushing('E4-E8:path A1:architect', hand('garrison', 'vault', 'path', 'alchemy', 'path', 'synth'))
  const plan = calculatePlan(state)
  const board = replay(state, plan)
  assert.equal(sides(plan).length, 4)
  assert.deepEqual(plan.moves.slice(-4), sides(plan), 'the road comes first')
  const [end] = openEnds(replay(state, { ...plan, moves: plan.moves.slice(0, -4) }))
  assert.ok(adj[end].includes(sides(plan)[0].i), 'the first one guards the open end')
  assert.deepEqual(openEnds(board), [])
  for (const { index, i } of sides(plan)) {
    assert.notEqual(plan.cards[index].id, 'path')
    assert.ok(i >= 45 || adj[end].includes(i), coord(i) + ' is too close to the bosses')
    assert.ok(adj[i].some((j) => i !== j && board[j]?.id === 'path'))
    assert.ok(loose(board).includes(i), coord(i) + ' holds something up')
  }
})

test('Rush puts stored rooms beside the road only when the bag gets crowded, and drawn cards come first', () => {
  const road = 'E4-E8:path A1:architect'
  const stored = ['add:vault', 'add:synth', 'upgrade']
  const placed = (cards, inventory) => {
    const state = rushing(road, cards, { inventory })
    const plan = calculatePlan(state)
    replay(state, plan)
    return sides(plan).map(({ index }) => plan.cards[index])
  }
  assert.deepEqual(placed([], stored), [])
  const crowded = placed([], [...stored, 'upgrade'])
  assert.deepEqual(crowded.map((c) => c.id).sort(), ['synth', 'vault'])
  const mixed = placed(hand('garrison', 'garrison'), [...stored, 'upgrade'])
  assert.deepEqual(mixed.slice(0, 2).map((c) => [c.id, c.source]), [['garrison', undefined], ['garrison', undefined]])
})

test('side rooms use drawn cards and stop when the road has enough of them', () => {
  const inventory = ['add:garrison', 'add:vault', 'add:smithy']
  const stored = calculatePlan(rushing('E4-E8:path B2:architect', hand('path'), { inventory }))
  assert.deepEqual(stored.spend, [])
  assert.ok(stored.moves.every((m) => stored.cards[m.index].id === 'path'))
  const full = 'E4-E8:path D9:vault F9:surgeon D8:vault F8:corruption D7:surgeon B2:architect'
  const cards = hand('vault', 'surgeon', 'corruption')
  assert.equal(loose(temple(full)).length, 6)
  const last = calculatePlan(rushing(full, cards)).moves
  assert.equal(last.length, 1)
  assert.ok(adj[at('E4')].includes(last[0].i), 'only the open end still needs a guard')
  assert.ok(calculatePlan(rushing('E4-E8:path B2:architect', cards)).moves.length === 3)
})

test('a side room never closes a loop that puts the road itself at risk', () => {
  const box = 'E3-E8:path D6:path C6:path B6:path B7:path B8:path C8:path E2:architect'
  const state = rushing(box, hand('garrison', 'vault', 'alchemy', 'synth', 'surgeon'))
  const before = loose(state.board)
  const plan = calculatePlan(state)
  const added = sides(plan).map((m) => m.i)
  const after = loose(replay(state, plan))
  assert.ok(added.length >= 3)
  assert.ok(after.every((i) => before.includes(i) || added.includes(i)), after.map(coord).join(' '))
  assert.ok(after.length <= 6)
})

test('side rooms never make the way to a boss longer, close a door or open Royal Access early', () => {
  let seed = 41
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const pick = (list) => list[Math.floor(random() * list.length)]
  const rooms = offered.filter((id) => id !== 'path' && id !== 'sacrifice')
  let added = 0
  for (let game = 0; game < 14; game++) {
    let board = temple('E8:path')
    const free = () => pick(board.flatMap((c, i) => (!c && i < 54 && i !== 4 ? [i] : [])))
    board[free()] = tile('architect')
    if (game % 2) board[free()] = tile('access')
    for (let turn = 0; turn < 2; turn++) {
      const cards = Array.from({ length: 6 }, () => (random() < 0.4 ? tile('path', 1, pick(paths)) : tile(pick(rooms))))
      const state = { ...rushing('E8:path', cards, { inventory: ['add:vault', 'add:surgeon'] }), board }
      const plan = calculatePlan(state)
      const without = plan.moves.filter((m) => !m.side)
      let built = replay(state, { ...plan, moves: without })
      for (const { index, i } of sides(plan)) {
        const guards = adj[i].some((j) => openEnds(built).includes(j))
        assert.ok(i !== 4 && !plan.route.tiles.includes(i) && (i >= 45 || guards), coord(i))
        built = place(built, i, plan.cards[index])
        if (guards) assert.ok(loose(built).includes(i))
        assert.ok(plan.cards[index].id !== 'path' && !plan.cards[index].source)
        assert.ok(!plan.skipped.includes(index))
      }
      const road = replay(state, { ...plan, moves: without })
      board = replay(state, plan)
      added += plan.moves.length - without.length
      const [before, after] = [bossRoute(road), bossRoute(board)]
      assert.equal(after.steps, before.steps)
      assert.ok(after.cost <= before.cost)
      assert.ok(doorsNeed(board) <= doorsNeed(road))
      assert.equal(royalAtRisk(board), royalAtRisk(road))
      assert.equal(reachable(board).size, reachable(road).size + plan.moves.length - without.length)
    }
  }
  assert.ok(added > 30, added + ' side rooms')
})

test('a side room never stands where the road has to go', () => {
  for (const boss of ['D1', 'D4', 'F4', 'B3'])
    for (const id of ['corruption', 'garrison', 'vault']) {
      const state = rushing(boss + ':architect', hand(id))
      const plan = calculatePlan(state)
      const [spare] = sides(plan)
      assert.ok(spare && !bossRoute(state.board).tiles.includes(spare.i), `${id} at ${coord(spare?.i ?? 76)}, ${boss}`)
    }
})

test('dead ends away from the road get no guard', () => {
  const wide = 'E4-E8:path A8:path B8:path C8:path D8:path A6:path B6:path C6:path D6:path F6:path G6:path H6:path I6:path F8:path G8:path H8:path I8:path B2:architect'
  const plan = calculatePlan(rushing(wide, hand('vault', 'surgeon', 'corruption', 'alchemy', 'synth', 'garrison')))
  const ends = plan.route.tiles
  assert.ok(sides(plan).length <= 3)
  for (const { i } of sides(plan)) assert.ok(i >= 45 || adj[i].some((j) => ends.includes(j)), coord(i))
})

test('without a Path in hand the road stays free for the next one', () => {
  const state = rushing('E8:path E3:architect', hand('vault', 'surgeon', 'corruption', 'vault', 'alchemy', 'synth'))
  const plan = calculatePlan(state)
  assert.ok(sides(plan).length >= 3)
  for (const cell of ['E7', 'E6', 'E5', 'E4']) assert.equal(plan.board[at(cell)], null)
})

test('a farm that saves Royal Access adds no side rooms', () => {
  const cards = hand('vault', 'surgeon', 'corruption')
  const saving = planTurn({ ...rushing('E2-E8:path D2:access', cards), rush: false })
  assert.ok(saving.moves.every((m) => !m.side))
})

const snake = 'D9:golem C9:smithy:2 B9:golem A9:smithy:2 A8:golem E8:path E7:path F8:path F4:architect'
const forges = 'E8:path E7:path D8:smithy:3 D7:golem F7:generator F8:smithy:2 B1:architect'

test('tiles that take the losses come last in every strategy and hold nothing up', () => {
  const cells = blank()
  for (const [cell, id] of [['E8', 'path'], ['E7', 'path'], ['D8', 'garrison'], ['C8', 'commander'], ['F8', 'alchemy']]) cells[at(cell)] = id
  const cards = hand('path', 'garrison', 'path', 'vault', 'surgeon', 'smithy')
  for (const [mode, layout, more] of [
    ['full', snake, {}],
    ['smithies', forges, { smithies: true }],
    ['custom', 'E8:path E7:path D8:garrison F8:alchemy B1:architect', { custom: true, layout: encodeLayout(cells) }],
    ['loose', forges, { snake: false }],
  ]) {
    const state = { ...rushing(layout, cards), rush: false, atlasReady: true, ...more }
    const plan = planTurn(state)
    const board = replay(state, plan)
    assert.deepEqual(ids(board), ids(plan.board), mode)
    const last = sides(plan)
    assert.ok(last.length || mode === 'loose', mode + ' uses spare cards against the losses')
    assert.deepEqual(plan.moves.slice(plan.moves.length - last.length), last, mode)
    for (const { i } of last) assert.ok(loose(board).includes(i), mode + ' ' + coord(i))
    for (const { index, i } of plan.moves)
      if (plan.cards[index].id === 'path' && loose(board).includes(i) && !cells[i]) assert.ok(last.some((m) => m.i === i), mode + ' ' + coord(i))
  }
})

test('a spare tile others are built on stays in place, the rest still goes last', () => {
  let seed = 4
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const pick = (list) => list[Math.floor(random() * list.length)]
  const rooms = offered.filter((id) => id !== 'path' && id !== 'sacrifice')
  let kept = 0
  for (const more of [{}, { smithies: true }]) {
    let board = temple('E8:path C2:architect')
    for (let turn = 0; turn < 14; turn++) {
      const cards = Array.from({ length: 6 }, () => (random() < 0.4 ? tile('path', 1, pick(paths)) : tile(pick(rooms))))
      const state = { ...rushing('E8:path', cards), rush: false, atlasReady: true, ...more, board }
      const plan = planTurn(state)
      board = replay(state, plan)
      assert.deepEqual(ids(board), ids(plan.board))
      const last = sides(plan)
      assert.deepEqual(plan.moves.slice(plan.moves.length - last.length), last)
      const paved = plan.moves.filter((m) => !m.side && plan.cards[m.index].id === 'path' && loose(board).includes(m.i))
      if (paved.length && last.length) kept++
      for (const m of paved) {
        const later = { ...plan, moves: [...plan.moves.filter((x) => x !== m), m] }
        assert.throws(() => assert.deepEqual(replay(state, later), board), coord(m.i) + ' could have gone last')
      }
    }
  }
  assert.ok(kept, 'some turns need both')
})

test('a room of the layout or a forge never counts as a spare tile', () => {
  const full = { ...rushing(snake, hand('smithy', 'golem', 'path', 'path')), rush: false, atlasReady: true }
  const next = planTurn(full)
  const grows = next.moves.find((m) => coord(m.i) === 'A7')
  assert.equal(next.cards[grows.index].id, 'smithy')
  assert.ok(!grows.side)
  const forge = { ...rushing(forges, hand('smithy', 'golem', 'armoury', 'path', 'vault')), rush: false, smithies: true, atlasReady: true }
  const plan = planTurn(forge)
  assert.ok(sides(plan).every((m) => !['smithy', 'golem', 'generator', 'armoury'].includes(plan.cards[m.index].id)))
  assert.ok(sides(plan).length)
})
