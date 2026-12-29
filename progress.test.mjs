import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasRules, markSpentUpgrades, paths, place, raiseRoom, start, tile } from './engine.mjs'
import { medallionRooms, offered } from './rooms.mjs'
import { initial, medallionUse, planTurn, refuse, restore } from './state.mjs'
import { beginning, carryOut, restOfTurn } from './progress.mjs'
import { chamber, cleared } from './sacrifice.mjs'
import { advise, finishTurn } from './visits.mjs'
import { understand } from './capture-story.mjs'

const kind = (c) => (c.id === 'path' ? c.id + c.mask : c.id)
const shape = (board) => board.map((c) => c && [c.id, c.t])
const photo = (board, hand, inventory) => ({
  board: Object.fromEntries(board.map((c, i) => [i, c && { id: c.id, t: c.t, mask: c.mask, ...(c.upgraded ? { upgraded: true } : {}) }])),
  hand,
  inventory,
  lit: [],
})
const labels = (state, plan) => [
  ...plan.moves.map((m) => `${kind(plan.cards[m.index])}@${m.i}`),
  ...plan.spend.flatMap(({ n, i }) => (state.inventory[n].startsWith('add:') ? [] : [`${state.inventory[n]}>${i}`])),
  ...(plan.sacrifice ? ['cut ' + plan.sacrifice.i] : []),
  ...advise(state, plan).discards.map(({ item }) => 'discard ' + item),
  ...Array(medallionUse(state, plan).added).fill('zantipi'),
]

function* follow(state, plan) {
  const { cap } = atlasRules(state)
  const hand = state.hand.slice()
  const bag = state.inventory.slice()
  let board = markSpentUpgrades(state.board)
  let red = state.sacrifice
  const drop = (list, item) => list.splice(list.findIndex((c) => (c.id ? kind(c) : c) === item), 1)
  const shown = (label) => [label, photo(board, red ? [...hand, { id: 'sacrificial' }] : hand.slice(), bag.slice())]
  function put({ index, i }) {
    const card = plan.cards[index]
    if (card.source) drop(bag, 'add:' + card.id)
    else drop(hand, kind(card))
    board = place(board, i, tile(card.id, card.t, card.mask), cap)
    red ||= card.id === 'sacrifice'
    return shown(`${kind(card)}@${i}`)
  }
  for (const move of plan.moves) if (!move.after) yield put(move)
  if (plan.reroll) return
  for (const { n, i } of plan.spend) {
    const item = state.inventory[n]
    if (item.startsWith('add:')) continue
    drop(bag, item)
    board = item === 'lock' ? board.with(i, { ...board[i], locked: true }) : raiseRoom(board, i, cap)
    yield shown(`${item}>${i}`)
  }
  if (plan.sacrifice) {
    board = cleared(board, plan.sacrifice.i, chamber(board), cap)
    red = false
    yield shown('cut ' + plan.sacrifice.i)
  }
  for (const move of plan.moves) if (move.after) yield put(move)
  for (let n = medallionUse(state, plan).added; n > 0; n--) {
    drop(bag, 'waystone')
    yield shown('zantipi')
  }
  for (const { item } of advise(state, plan).discards) {
    drop(bag, item)
    yield shown('discard ' + item)
  }
}

function dice(seed) {
  let s = seed * 7919 + 13
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  return { next, pick: (list) => list[Math.floor(next() * list.length)] }
}
const strategies = [{ atlasReady: true }, { atlasReady: true, snake: false }, { atlasReady: true, smithies: true }, { rush: true }]
const items = ['upgrade', 'waystone', 'lock', 'extra', 'reward', 'add']

function* turns(rounds) {
  for (const mode of strategies)
    for (const seed of [3, 4, 5]) {
      const { next: roll, pick } = dice(seed)
      const board = start()
      board[pick([12, 13, 14, 21, 22, 30])] = tile('architect')
      let state = { ...initial(), ...mode, phase: 'review', skipReroll: true, board }
      for (let turn = 0; turn < rounds; turn++) {
        const drawn = offered.filter((id) => id !== 'path' && (id !== 'sacrifice' || !state.board.some((c) => c?.id === id)))
        const hand = Array.from({ length: 6 }, () => (roll() < 1 / 3 ? tile('path', 1, pick(paths)) : tile(pick(drawn))))
        const inventory = Array.from({ length: Math.floor(roll() * 5) }, () => pick(items)).map((k) => (k === 'add' ? 'add:' + pick(medallionRooms) : k))
        const single = hand.filter((c, n) => c.id !== 'sacrifice' || hand.findIndex((x) => x.id === c.id) === n)
        state = { ...state, hand: single, inventory, begun: null, turnStart: null, sacrifice: false }
        const plan = planTurn(state)
        yield { state, plan, label: `${JSON.stringify(mode)} game ${seed} turn ${turn + 1}` }
        state = { ...state, board: plan.board.map((c) => (c ? tile(c.id, c.t, c.mask) : null)) }
      }
    }
}

test('carrying out a turn step by step leads to the board the plan promised', () => {
  let cuts = 0
  for (const { state, plan, label } of turns(8)) {
    if (plan.sacrifice) cuts++
    assert.deepEqual(shape(carryOut(state, plan)), shape(plan.board), label)
  }
  assert.ok(cuts > 3, cuts + ' turns with a sacrifice')
})

test('a picture after every step ticks it off and never changes the rest of the turn', () => {
  let steps = 0
  for (const { state, plan, label } of turns(6)) {
    let now = state
    let left = labels(state, plan)
    for (const [done, picture] of follow(state, plan)) {
      const story = understand(now, planTurn(now), picture)
      now = restore(JSON.stringify(story.next))
      now.skipReroll = true
      left.splice(left.indexOf(done), 1)
      const rest = planTurn(now)
      assert.deepEqual(labels(now, rest).sort(), left.slice().sort(), `${label} after ${done}`)
      const stored = rest.moves.filter(({ index }) => rest.cards[index].source)
      assert.deepEqual(stored.map(({ i }) => i).sort(), rest.spend.filter(({ n }) => now.inventory[n].startsWith('add:')).map(({ i }) => i).sort())
      if (story.plan) assert.deepEqual(story.plan, planTurn(story.next), `${label} shows the same plan as a reload`)
      assert.deepEqual([now.turn, now.run], [state.turn, null])
      steps++
    }
    assert.deepEqual(left, [], label)
    assert.deepEqual(shape(now.board), shape(plan.board), label)
  }
  assert.ok(steps > 250, steps + ' steps')
})

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
function reviewing(hand, more) {
  const board = start()
  for (const cell of ['E8', 'E7', 'E6', 'E5']) board[at(cell)] = tile('path')
  board[at('D8')] = tile('golem')
  board[at('A2')] = tile('architect')
  return { ...initial(), atlasReady: true, snake: false, phase: 'review', skipReroll: true, turn: 5, board, hand, ...more }
}

test('a player who leaves the plan gets a new one from where the temple stands', () => {
  const state = reviewing([tile('garrison'), tile('commander'), tile('armoury')])
  const plan = planTurn(state)
  const elsewhere = [at('F6'), at('D6'), at('F7'), at('D7')].find((i) => plan.moves.every((m) => m.i !== i))
  const now = { ...state, board: place(state.board, elsewhere, tile('garrison')), hand: state.hand.slice(1) }
  assert.equal(restOfTurn(state, plan, now), null)
  const { next } = understand(state, plan, photo(now.board, now.hand, []))
  assert.equal(next.begun, null)
  assert.ok(planTurn(next).moves.every((m) => m.i !== elsewhere))
})

test('the rest of a turn only counts while everything fits', () => {
  const state = reviewing([tile('garrison'), tile('armoury'), tile('commander')])
  const plan = planTurn(state)
  assert.ok(restOfTurn(state, plan, state))
  const free = [at('A9'), at('I9'), at('A5')].find((i) => plan.moves.every((m) => m.i !== i))
  assert.equal(restOfTurn(state, plan, { ...state, board: state.board.with(free, tile('smithy')) }), null, 'a room nobody planned')
  const [, picture] = follow(state, plan).next().value
  const { next } = understand(state, plan, picture)
  assert.ok(next.begun)
  const edited = planTurn({ ...next, hand: [tile('vault')] })
  assert.deepEqual(edited.cards.map((c) => c.id), ['vault'], 'he changed his cards by hand')
  assert.equal(finishTurn(next, planTurn(next)).begun, null)
})

test('a Uromoti that already turned into a card keeps its place', () => {
  const state = reviewing([], { inventory: ['add:garrison', 'lock'] })
  const plan = planTurn(state)
  const [{ i }] = plan.moves
  const { next } = understand(state, plan, photo(state.board, [tile('garrison')], ['lock']))
  const rest = restOfTurn(state, plan, next)
  assert.deepEqual([rest.moves.map((m) => m.i), rest.cards[rest.moves[0].index].source], [[i], undefined])
  assert.deepEqual(planTurn(next).moves, rest.moves)
})

test('the start of the turn survives a reload, and a broken one is dropped', () => {
  const state = reviewing([tile('garrison'), tile('armoury'), tile('path', 1, 5)], { inventory: ['lock'] })
  const plan = planTurn(state)
  const [, picture] = follow(state, plan).next().value
  const { next } = understand(state, plan, picture)
  assert.deepEqual(next.begun, beginning(state))
  const loaded = restore(JSON.stringify(next))
  assert.deepEqual(planTurn(loaded).moves, planTurn(next).moves)
  for (const begun of [{ ...next.begun, board: [] }, { ...next.begun, hand: [{ id: 'reward' }] }, { ...next.begun, inventory: ['gold'] }, 7])
    assert.equal(restore(JSON.stringify({ ...next, begun })).begun, null)
})

test('a refused tile and a finished turn both start over', () => {
  const state = reviewing([tile('path', 1, 15), tile('garrison')], { rush: true, atlasReady: false })
  const board = state.board.map((c) => (c?.id === 'path' ? { ...c, seen: true } : c))
  const begun = { ...state, board, begun: beginning(state) }
  const plan = planTurn(begun)
  const target = plan.moves.find((m) => plan.cards[m.index].id === 'path')
  assert.equal(refuse(begun, plan, target.i).begun, null)
})
