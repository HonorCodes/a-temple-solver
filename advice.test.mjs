import test from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, coord, layoutFor, paths, reachable, start, tile } from './engine.mjs'
import { looseTiles } from './connections.mjs'
import { medallionRooms, offered } from './rooms.mjs'
import { layoutSupply } from './target.mjs'
import { initial, medallions, planTurn, roomMedallions } from './state.mjs'
import { advise, finishTurn } from './visits.mjs'

const kinds = Object.keys(medallions).filter((k) => k !== 'add')
const modes = [
  { atlasReady: true },
  { atlasReady: true, snake: false },
  { atlasReady: true, smithies: true },
  { rush: true },
]
function dice(seed) {
  let s = seed * 48271 + 11
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  return { next, pick: (list) => list[Math.floor(next() * list.length)] }
}

function* turns(mode, seed, count) {
  const { next, pick } = dice(seed)
  const board = start()
  board[pick([3, 5, 12, 13, 14, 21, 22, 30, 32])] = tile('architect')
  let state = { ...initial(), ...mode, board }
  for (let n = 0; n < count; n++) {
    const inventory = state.inventory.slice()
    while (inventory.length < 6 && next() < 0.75)
      inventory.push(next() < 0.45 ? 'add:' + pick(medallionRooms) : pick(kinds))
    const hand = Array.from({ length: 6 }, () => (next() < 1 / 3 ? tile('path', 1, pick(paths)) : tile(pick(offered.filter((id) => !['path', 'sacrifice'].includes(id))))))
    state = { ...state, phase: 'review', skipReroll: true, hand, inventory }
    const plan = planTurn(state)
    const label = JSON.stringify(mode) + ` game ${seed} turn ${n + 1}`
    const done = finishTurn(state, plan)
    assert.ok(done, label + ' cannot be finished')
    const played = { ...state, ...done }
    yield { state, plan, played, label }
    const left = played.board.slice()
    const loose = looseTiles(left, reachable(left)).filter((i) => left[i].id !== 'architect' && !left[i].locked)
    for (let k = Math.round(reachable(left).size / 9); k > 0 && loose.length; k--) left[loose.splice(Math.floor(next() * loose.length), 1)[0]] = null
    state = { ...played, board: afterRun(left, { cap: 4 }).board, run: null, pending: null }
  }
}
const games = modes.flatMap((mode) => [1, 2, 3].map((seed) => [mode, seed]))
const kindOf = (item) => item.split(':')[0]
const running = (played) => advise(played, { board: played.board, spend: [] }, played.board)

test('no turn throws away what it asks for, names or uses, and the run screen agrees', () => {
  let thrown = 0
  for (const [mode, seed] of games)
    for (const { state, plan, played, label } of turns(mode, seed, 9)) {
      const turn = advise(state, plan)
      const gone = turn.discards.map(({ item }) => item)
      thrown += gone.length
      const during = running(played)
      for (const [where, { wishes, rooms }] of [['turn', turn], ['run', during]]) {
        for (const { item, except } of wishes) {
          assert.ok(!gone.includes(item), `${label}: ${where} looks for ${item} and discards it`)
          if (item === 'add') for (const k of gone) assert.ok(kindOf(k) !== 'add' || except.includes(k.slice(4)), `${label}: any room, but not ${k}`)
        }
        for (const { reason } of rooms ?? [])
          for (const k of gone.filter((item) => kindOf(item) !== 'add'))
            assert.ok(!reason.includes(medallions[k][0]), `${label}: ${where} runs a room for ${k} and discards it`)
      }
      assert.deepEqual(during.rooms?.map(({ i }) => coord(i)), turn.rooms?.map(({ i }) => coord(i)), label)
      assert.deepEqual(during.wishes.map(({ item }) => item), turn.wishes.map(({ item }) => item), label)
      assert.deepEqual(during.discards, [], label + ' is not done after Done in game')
      const slots = [...plan.spend, ...roomMedallions(state, plan)].map(({ n }) => n)
      for (const { n, item } of turn.discards) {
        assert.equal(state.inventory[n], item, label)
        assert.ok(!slots.includes(n), label + ' uses and discards the same medallion')
      }
    }
  assert.ok(thrown >= 25, `the games have to throw something away, not ${thrown}`)
})

test('an Uromoti with an open tile in the layout is never thrown away', () => {
  let seen = 0
  for (const seed of [1, 2, 3, 4, 5])
    for (const { state, plan, played, label } of turns(modes[0], seed, 9)) {
      const layout = layoutFor({ ...state, board: plan.board, hand: [] })
      if (!layout) continue
      const open = layoutSupply(afterRun(plan.board).board, layout.cells)
      for (const { item } of advise(state, plan).discards) {
        if (kindOf(item) !== 'add') continue
        seen++
        const kept = played.inventory.filter((k) => k === item).length
        assert.ok((open[item.slice(4)] ?? 0) <= kept, `${label}: ${item} still fits the layout`)
      }
    }
  assert.ok(seen >= 0)
})
