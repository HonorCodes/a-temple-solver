import test from 'node:test'
import assert from 'node:assert/strict'
import { roomPrices, roomsInRow } from './chain.mjs'
import { routesTo } from './routes.mjs'
import { builtTiles, findSnake, roadTiles, wayAhead } from './snake.mjs'
import { snakeEstimate, snakeGuide } from './snake-plan.mjs'
import { looseTiles } from './connections.mjs'
import {
  adj,
  afterRun,
  atlasRules,
  coord,
  defaultFarm,
  disconnected,
  displayedTotals,
  eligible,
  farmValue,
  hasPathOpening,
  linked,
  options,
  paths,
  place,
  reachable,
  recoveryPlan,
  royalAtRisk,
  solve,
  start,
  tile,
  turnCards,
} from './engine.mjs'
import { completeRun, initial, planTurn, recordPlan, restore, runLayout, skipFight } from './state.mjs'
import { encounterPlan, newEncounter } from './encounters.mjs'
import { advise } from './visits.mjs'
import { offered } from './rooms.mjs'

const state = { ...initial(), atlasReady: true }
const rules = atlasRules(state)
const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (cell[1] - 1)
const hand = (...ids) => ids.map((id) => tile(id))
const flip = (board) => board.map((_, i) => board[i + 8 - 2 * (i % 9)])

const entries = (text) => text.trim().split(/\s+/).map((entry) => entry.split(':'))
const temple = (text) => entries(text).reduce((board, [cell, id]) => place(board, at(cell), tile(id), 4), start())

function build(text, board = start()) {
  for (const [cell, id] of entries(text)) {
    const active = reachable(board)
    const near = adj[at(cell)].filter((j) => active.has(j))
    assert.ok(id === 'architect' || eligible(board, at(cell), tile(id), near, active), id + ' at ' + cell)
    board = place(board, at(cell), tile(id), 4)
  }
  return board
}
const long = `F9:thaumaturge G9:alchemy H9:armoury I9:garrison I8:spymaster I7:garrison I6:armoury I5:smithy I4:golem
  I3:smithy I2:armoury I1:garrison H1:spymaster G1:garrison F1:armoury E1:garrison D1:commander C1:garrison
  B1:armoury A1:smithy A2:golem A3:smithy A4:armoury A5:alchemy B5:thaumaturge C5:alchemy C4:armoury
  C3:garrison D3:commander E3:garrison F3:armoury`.trim().split(/\s+/)
const short = 'D9:golem C9:smithy B9:armoury A9:alchemy A8:thaumaturge A7:corruption'
const along = long.map((entry) => at(entry.slice(0, 2)))
const snake = (rooms = long.length) => build([...long.slice(0, rooms), 'F4:architect'].join(' '))
const mature = build(short, snake())

function play(board, cards, more = {}) {
  const plan = planTurn({ ...state, board, hand: cards, ...more })
  let current = board
  for (const { i, index, after } of plan.moves) {
    if (after) current = current.with(plan.sacrifice.i, null)
    const active = reachable(current)
    const near = options(current, active).get(i)
    assert.ok(near && eligible(current, i, plan.cards[index], near, active), plan.cards[index].id + ' at ' + coord(i))
    current = place(current, i, plan.cards[index], 4)
    const next = reachable(current)
    assert.ok(next.has(i) && [...active].every((j) => next.has(j)))
  }
  assert.ok(!royalAtRisk(current))
  return plan
}
const label = (board, more) => snakeGuide(board, { ...state, ...more })?.label
const inSnake = (board) => findSnake(board).arms.flatMap(builtTiles)
const ahead = ({ tiles, built }) => tiles.slice(built)
const rebuilt = { ...tile('path'), converted: true }
const worn = build(short, snake(12)).with(at('I5'), rebuilt)
const preview = (board) => planTurn({ ...state, board, hand: null, inventory: [] })

function stepsToArchitect(board) {
  const steps = new Map([[76, 0]])
  for (const [i, n] of steps) for (const j of linked(board, i)) if (!steps.has(j)) steps.set(j, n + 1)
  return steps.get(board.findIndex((c) => c?.id === 'architect'))
}

const older = temple(`D9:golem C9:smithy B9:golem A9:smithy A8:golem A7:smithy A6:golem A5:smithy A4:golem A3:smithy
  A2:golem A1:smithy B1:armoury C1:garrison D1:spymaster E1:garrison F1:armoury G1:garrison H1:commander I1:garrison
  I2:commander I3:garrison I4:commander I5:garrison I6:commander I7:garrison I8:commander I9:garrison H9:commander
  G9:garrison G8:armoury H8:alchemy H7:thaumaturge H6:corruption H5:sacrifice H4:thaumaturge H3:alchemy H2:armoury
  G2:smithy F2:armoury E2:alchemy D2:thaumaturge C2:alchemy B2:thaumaturge B3:alchemy B4:thaumaturge C4:alchemy
  D4:thaumaturge E4:alchemy F4:architect`)
const forges = temple(`E8:path F8:generator G8:thaumaturge G9:alchemy H9:armoury I9:garrison I8:spymaster I7:garrison
  I6:armoury I5:smithy I4:golem I3:smithy I2:golem I1:smithy H1:golem G1:smithy F1:golem E1:smithy D1:golem C1:smithy
  B1:golem A1:smithy A2:golem A3:smithy A4:golem A5:smithy B5:armoury C5:alchemy C6:thaumaturge D6:sacrifice
  E6:corruption F6:thaumaturge G6:alchemy G7:armoury H7:smithy H6:golem H5:smithy G5:golem F5:smithy F4:armoury
  G4:garrison H4:commander H3:garrison H2:commander G2:garrison F2:commander E2:garrison D2:commander D3:garrison
  D4:architect`)

test('with Snake off an early Full Temple keeps its bonuses and an opening for the next hand', () => {
  for (const mode of [{}, { atlasReady: true }]) {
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

const covered = adj.flatMap((_, boss) => (routesTo(boss).length ? [boss] : []))

test('every way to the Architect is one chain that never touches itself', () => {
  assert.equal(covered.length, 35)
  for (const boss of covered)
    for (const way of routesTo(boss)) {
      const name = coord(boss) + ' from ' + coord(way[0])
      assert.ok([75, 77].includes(way[0]), name)
      assert.ok(way.length >= 29, name)
      assert.ok(![...roadTiles, 76, boss].some((i) => way.includes(i)), name)
      way.forEach((i, n) => {
        const near = adj[i].map((j) => way.indexOf(j)).filter((m) => m >= 0)
        assert.deepEqual(near.sort((a, b) => a - b), [n - 1, n + 1].filter((m) => m >= 0 && m < way.length), name)
        assert.equal(adj[i].includes(boss), n === way.length - 1, name)
      })
    }
})

test('the first card already heads for the Architect, on the side with more space', () => {
  for (const boss of covered) {
    const [{ tiles }, ...others] = findSnake(start().with(boss, tile('architect'))).arms
    assert.ok(tiles.length >= 29 && adj[boss].includes(tiles.at(-1)), coord(boss))
    assert.ok(!others.flatMap(ahead).some((i) => adj[boss].includes(i)), 'only one chain leads to ' + coord(boss))
  }
  const middle = start().with(at('E3'), tile('architect'))
  for (const [taken, first] of [['G9', 'D9'], ['C9', 'F9']])
    assert.equal(coord(findSnake(middle.with(at(taken), tile('reward'))).arms[0].tiles[0]), first)
})

test('a lost room in the middle stays part of the Snake, a lost end and the road do not', () => {
  const worn = (n) => inSnake(snake(12).with(along[n], rebuilt))
  assert.deepEqual(worn(5), along.slice(0, 12))
  assert.deepEqual(worn(11), along.slice(0, 11))
  const road = build('E8:path E7:path D7:armoury D6:smithy D5:golem F8:smithy G8:golem')
  for (const board of [road, road.with(at('E8'), rebuilt).with(at('E7'), rebuilt)])
    assert.ok(inSnake(board).length >= 3 && inSnake(board).every((i) => board[i].id !== 'path'))
})

test('chains keep their distance, and a finished Snake gets no second way to the Architect', () => {
  for (const board of along.map((_, n) => snake(n)).flatMap((b) => [b, flip(b)])) {
    const [first, ...others] = findSnake(board).arms
    for (const i of others.flatMap(ahead)) assert.ok(!adj[i].some((j) => first.tiles.includes(j)), coord(i))
  }
  const left = build(`D9:golem D8:smithy D7:armoury D6:garrison D5:commander E5:garrison F5:commander
    F4:architect F9:thaumaturge G9:alchemy`)
  const right = build(`F9:golem G9:smithy G8:armoury G7:garrison G6:commander G5:garrison F5:architect
    D9:thaumaturge C9:alchemy B9:armoury A9:garrison A8:spymaster A7:garrison A6:armoury A5:smithy B5:golem C5:smithy`)
  for (const board of [left, right]) {
    const { arms, complete, boss } = findSnake(board)
    assert.ok(complete)
    assert.ok(arms.flatMap(ahead).length > 0)
    for (const i of arms.flatMap(ahead)) assert.ok(!adj[i].includes(boss), coord(i))
  }
})

test('a spare room at the end or a side branch never hides that the Snake is finished', () => {
  const spare = build('G3:smithy', snake())
  const branch = build('D9:golem D8:smithy D7:armoury D6:garrison D5:commander E6:commander F6:architect')
  for (const board of [spare, branch].flatMap((b) => [b, flip(b)]))
    assert.equal(label(board), 'Keep the Architect alive')
})

test('a room counts for what both neighbors make of it, and for less with every copy', () => {
  const tiers = (...ids) => roomsInRow(ids).map(({ t }) => t)
  assert.deepEqual(tiers('garrison', 'commander'), [3, 2])
  assert.deepEqual(tiers('armoury', 'garrison', 'commander'), [2, 4, 2])
  assert.equal(roomsInRow(['commander', 'garrison', 'spymaster'])[1].id, 'legion')
  const commander = { id: 'commander', t: 2 }
  const priceIn = (board) => roomPrices(board, findSnake(board).arms, rules)(commander)
  assert.ok(priceIn(start()) > 2 * priceIn(older))
})

test('a tier III Smithy counts for its Infuser in the Snake, other strategies keep their own value', () => {
  const board = build('F9:golem G9:smithy')
  const gain = (mode) => {
    const worth = (t) => {
      const next = board.with(at('G9'), tile('smithy', t))
      return farmValue(next, reachable(next), atlasRules({ ...state, ...mode }))
    }
    return worth(3) - worth(2)
  }
  assert.ok(gain({}) > 57)
  assert.ok(gain({ snake: false }) < 20)
})

test('a new Snake starts beside the entrance and every room fits the one before it', () => {
  const board = start().with(at('F4'), tile('architect'))
  const plan = play(board, hand('alchemy', 'thaumaturge', 'corruption', 'sacrifice', 'armoury', 'path'))
  assert.equal(plan.moves.length, 6)
  const { arms } = findSnake(plan.board)
  assert.ok(inSnake(plan.board).length >= 4)
  for (const arm of arms)
    builtTiles(arm).forEach((i, n, tiles) => assert.ok(linked(plan.board, i).includes(tiles[n - 1] ?? arm.from)))
  for (const i of roadTiles) assert.ok(!plan.board[i] || plan.board[i].id === 'path')
})

test('a Path only goes where its exits meet another Path, in every strategy', () => {
  for (const mask of paths) {
    const { moves } = play(start(), [tile('path', 1, mask)])
    assert.deepEqual(moves.map((m) => coord(m.i)), mask & 4 ? ['E8'] : [])
  }
  const board = build('E8:path E7:path E6:path E5:path E4:path D4:garrison C4:commander B4:garrison A4:architect')
  for (const mask of paths)
    for (const mode of [{}, { snake: false }, { smithies: true }, { rush: true }]) {
      const cards = [tile('path', 1, mask), tile('garrison'), tile('smithy')]
      const plan = planTurn({ ...state, ...mode, board, hand: cards })
      const active = reachable(plan.board)
      assert.ok([...reachable(board)].every((i) => active.has(i)))
      for (const { i } of plan.moves.filter((m) => m.index === 0))
        assert.ok([i - 9, i + 1, i + 9, i - 1].some((j, n) => board[j]?.id === 'path' && mask & (1 << n)))
    }
})

test('wherever the Architect stands, the first hand starts a Snake', () => {
  const cards = hand('path', 'generator', 'thaumaturge', 'alchemy', 'armoury', 'garrison')
  for (const boss of [...adj.keys()].filter((i) => ![76, ...roadTiles, ...adj[76]].includes(i))) {
    const plan = play(start().with(boss, tile('architect')), cards)
    assert.ok(plan.moves.length >= 4, coord(boss))
    assert.ok(inSnake(plan.board).length > 1, coord(boss))
  }
})

test('a reward room in the way changes nothing about the road and is not worth a reroll', () => {
  for (const cell of ['C1', 'E1', 'A4', 'D4', 'H5', 'H8', 'D9', 'F9']) {
    const board = start().with(at('F4'), tile('architect')).with(at(cell), tile('reward'))
    const plan = play(board, hand('path'), { inventory: ['reroll'] })
    assert.deepEqual(plan.moves.map((m) => coord(m.i)), ['E8'], cell)
    assert.deepEqual([plan.reroll, plan.spend], [false, []], cell)
  }
})

test('the Snake goes on with the room that fits its end, on both sides', () => {
  for (const [rooms, other, card, placed] of [
    [4, 'smithy', 'commander', 'commander'],
    [8, 'garrison', 'golem', 'golem'],
    [13, 'golem', 'garrison', 'legion'],
  ])
    for (const [board, next] of [
      [snake(rooms), along[rooms]],
      [flip(snake(rooms)), flip([...adj.keys()])[along[rooms]]],
    ])
      assert.equal(play(board, hand(other, card)).board[next]?.id, placed, coord(next))
})

test('when two rooms fit the end, the one that gains more goes in, whatever comes first in the hand', () => {
  const board = build('F9:garrison G9:armoury F4:architect')
  for (const cards of [hand('smithy', 'garrison'), hand('garrison', 'smithy')])
    assert.equal(play(board, cards).board[at('H9')].id, 'garrison')
})

test('spare cards stay off the next three tiles of the Snake', () => {
  const board = snake(12)
  const plan = play(board, hand('path', 'path', 'path', 'vault', 'synth', 'generator'))
  assert.equal(plan.moves.length, 6)
  for (const i of findSnake(board).arms.flatMap(wayAhead)) assert.equal(plan.board[i], null, coord(i))
  assert.deepEqual(inSnake(plan.board), inSnake(board), 'and none of them opens a shortcut')
})

test('a gap closes with a room that fits both sides, wherever it is', () => {
  assert.equal(inSnake(mature).length, 37)
  for (const i of inSnake(mature).filter((j) => mature[j].id !== 'spymaster')) {
    const broken = afterRun(mature, { ...rules, edits: { [i]: null } }).board
    const { id } = mature[i]
    const { board } = play(broken, hand(id === 'legion' ? 'garrison' : id, 'path', 'path'))
    assert.deepEqual(disconnected(board), [], coord(i))
    assert.equal(inSnake(board).length, 37, coord(i))
    assert.ok(findSnake(board).complete)
  }
})

test('a gap of two rooms closes without giving up a part of the Snake', () => {
  const isFree = (i) => mature[i].id !== 'spymaster'
  const pairs = (tiles) => tiles.slice(1).map((i, n) => [tiles[n], i])
  for (const tiles of findSnake(mature).arms.map(builtTiles))
    for (const gap of pairs(tiles).filter((pair) => pair.every(isFree))) {
      const edits = Object.fromEntries(gap.map((i) => [i, null]))
      const cards = gap.map((i) => (mature[i].id === 'legion' ? 'garrison' : mature[i].id))
      const { board } = play(afterRun(mature, { ...rules, edits }).board, hand(...cards, 'path', 'path'))
      assert.deepEqual(disconnected(board), [], gap.map(coord).join())
      assert.equal(inSnake(board).length, 37, gap.map(coord).join())
    }
})

test('a gap takes no more cards than it needs, the others go on with the Snake', () => {
  const broken = afterRun(snake(17), { ...rules, edits: { [at('I4')]: null } }).board
  const { board } = play(broken, hand('golem', 'commander', 'garrison', 'garrison'))
  assert.deepEqual(['I4', 'C1'].map((cell) => board[at(cell)]?.id), ['golem', 'garrison'])
})

test('two gaps close in the same turn', () => {
  const close = (...gaps) => {
    const edits = Object.fromEntries(gaps.map((cell) => [at(cell), null]))
    const cards = hand(...gaps.map((cell) => mature[at(cell)].id), 'path')
    return play(afterRun(mature, { ...rules, edits }).board, cards).board
  }
  assert.equal(inSnake(close('I4', 'B9')).length, 37)
  for (const gaps of [['I4', 'B9'], ['A1', 'A5'], ['A5', 'C4'], ['D1', 'A5']])
    assert.deepEqual(disconnected(close(...gaps)), [], gaps.join())
})

test('the Snake waits while the next room would open Royal Access too early', () => {
  const board = snake(8).with(at('H4'), tile('access'))
  assert.equal(play(board, hand('golem')).board[at('I4')], null)
  assert.equal(play(board.with(at('H4'), null), hand('golem')).board[at('I4')].id, 'golem')
  assert.deepEqual(play(snake(7).with(at('C9'), tile('access')), hand('spymaster')).moves, [])
})

test('Paths lead back to rooms that are cut off, but only when the hand can reach them', () => {
  const lost = ['F9', 'G9', 'H9'].reduce((board, cell) => board.with(at(cell), null), snake(16))
  assert.equal(label(lost), 'Reconnect the chain')
  const { board } = play(lost, hand('path', 'path', 'path', 'path'))
  assert.ok(reachable(board).has(at('I9')))
  assert.notEqual(label(board), 'Reconnect the chain')
  const far = play(lost, hand('path', 'path')).board
  assert.ok(!reachable(far).has(at('I9')))
})

test('the last opening for a Path waits for one', () => {
  const closed = temple('D9:garrison F9:alchemy G9:thaumaturge F8:commander A1:architect')
  const cards = hand('garrison', 'armoury', 'commander')
  const atEntrance = (board, more = []) =>
    adj[76].flatMap((i) => play(board, [...cards, ...more]).board[i]?.id ?? []).toSorted()
  assert.deepEqual(atEntrance(closed), ['alchemy', 'garrison'])
  assert.deepEqual(atEntrance(closed, [tile('path', 1, 5)]), ['alchemy', 'garrison', 'path'])
  assert.deepEqual(atEntrance(closed.with(at('D9'), null)), ['alchemy', 'garrison'], 'the other tile takes a room')
  assert.deepEqual(atEntrance(closed.with(at('D9'), tile('path'))), ['alchemy', 'garrison', 'path'], 'D8 is open')
  assert.deepEqual(atEntrance(closed.with(at('D9'), rebuilt)), ['alchemy', 'path'], 'rebuilt, so nothing fits beside it')
})

test('a temple without an opening for a Path grows on', () => {
  const closed = temple('D9:golem E8:garrison F9:thaumaturge')
  assert.ok(!hasPathOpening(closed, reachable(closed)))
  const { board } = play(closed, hand('alchemy', 'smithy', 'commander'))
  assert.deepEqual(['G9', 'C9', 'F8'].map((cell) => board[at(cell)]?.id), ['alchemy', 'smithy', 'commander'])
})

test('a detour leads around a room that turned into a Path, and the Sacrifice Room clears the old tile', () => {
  for (const flipped of [false, true]) {
    const turned = (board) => (flipped ? flip(board) : board)
    const cells = (...names) => names.map((cell) => turned([...adj.keys()])[at(cell)])
    const cards = hand('smithy', 'golem', 'smithy')
    const { board, moves } = play(turned(worn), cards)
    assert.deepEqual(cells('H6', 'H5', 'H4').map((i) => board[i]?.id), ['smithy', 'golem', 'smithy'])
    assert.ok(!moves.some(({ side }) => side), 'the detour belongs to the Snake')
    const altar = turned(build('E8:path E7:path D8:sacrifice', worn))
    const plan = play(altar, cards, { sacrifice: true })
    assert.deepEqual([plan.sacrifice.i], cells('I5'))
    assert.deepEqual(disconnected(plan.board), [])
    assert.ok(cells('I6', 'H6', 'H5', 'H4', 'I4').every((i) => inSnake(plan.board).includes(i)))
  }
})

test('a detour takes no reward room or Path along, and one lost tile is enough to finish it', () => {
  for (const id of ['reward', 'path'])
    assert.equal(play(worn.with(at('H5'), tile(id)), hand('smithy', 'smithy')).cells[at('H5')], null, id)
  const twoPaths = worn.with(at('I6'), rebuilt)
  const later = play(twoPaths, hand('armoury', 'smithy', 'golem', 'smithy')).board.with(at('I5'), null)
  const middle = findSnake(later).arms.flatMap((arm) => builtTiles(arm).slice(0, -1))
  assert.ok(['H6', 'H5', 'H4'].every((cell) => middle.includes(at(cell))))
  assert.ok(!looseTiles(later, reachable(later)).some((i) => middle.includes(i)))
})

test('no detour while a room hangs on the old Path, and none that shortens the way to the Architect', () => {
  const column = build(`F9:thaumaturge G9:alchemy G8:armoury G7:smithy G6:golem G5:smithy G4:armoury
    C2:architect`).with(at('G7'), rebuilt)
  const goesAround = (board) => {
    const own = inSnake(play(board, hand('smithy', 'golem', 'smithy')).board)
    return ['H8', 'H7', 'H6'].every((cell) => own.includes(at(cell)))
  }
  assert.ok(goesAround(column))
  assert.ok(!goesAround(column.with(at('F7'), tile('vault'))))
  const late = snake(31).with(at('D3'), rebuilt)
  for (const board of [late, late.with(at('D2'), tile('vault')), snake(31).with(at('E1'), rebuilt)])
    for (const ids of [['alchemy', 'armoury', 'garrison'], ['garrison', 'commander', 'garrison']])
      assert.ok(stepsToArchitect(play(board, hand(...ids)).board) >= stepsToArchitect(board))
})

test('rooms behind a Path that lost its road still belong to the Snake', () => {
  const behind = build(`E8:path E7:path E6:path D7:armoury D6:smithy D5:golem D4:smithy
    F8:path F7:path F9:garrison C2:architect`)
  const cut = behind.with(at('E8'), null)
  assert.ok(reachable(cut).has(at('D4')))
  assert.ok(['D7', 'D6', 'D5', 'D4'].every((cell) => inSnake(cut).includes(at(cell))))
})

test('the estimate follows the unfinished chain to the Architect, excluding side rooms and preview extras', () => {
  const early = snakeEstimate(snake(1), state)
  assert.equal(early.remaining, 30)
  assert.equal(snakeEstimate(build(short, snake(1)), state).remaining, early.remaining)
  const near = snake(25)
  const turns = snakeEstimate(near, state)
  assert.equal(turns.status, 'building')
  assert.equal(turns.remaining, 6)
  assert.ok(turns.low > 0 && turns.low < turns.high)
  assert.ok(turns.low < early.low && turns.high < early.high)
  const later = preview(near)
  assert.ok(later.steps.length > turns.remaining)
  assert.deepEqual(snakeEstimate(near, state, later), turns)
  const last = snakeEstimate(snake(30), state)
  assert.equal(last.remaining, 1)
  assert.equal(last.low, 1)
  assert.ok(last.high > 1, 'the next hand may not fit')
  assert.deepEqual(snakeEstimate(mature, state), { status: 'complete', remaining: 0, low: 0, high: 0 })
})

test('a second chain near the Architect can finish early if the way is open', () => {
  const first = 'D9:spymaster E8:path E7:path F7:golem H4:architect'
  const lone = snakeEstimate(temple(first), state)
  const branch = temple(first + ' F6:smithy')
  const nearby = snakeEstimate(branch, state)
  const detour = snakeEstimate(branch.with(at('F5'), tile('reward')).with(at('G6'), tile('reward')), state)
  assert.equal(nearby.remaining, lone.remaining)
  assert.equal(nearby.high, lone.high)
  assert.ok(nearby.low < detour.low && detour.low < lone.low)
})

test('the Snake estimate waits for a usable route before giving a turn range', () => {
  const cases = [
    ['missing', start()],
    ['move', start().with(at('D9'), tile('architect'))],
    ['reconnect', snake(5).with(at('F9'), null)],
    ['blocked', snake(12).with(at('H1'), tile('reward'))],
    ['blocked', snake(12), { board: snake(20) }],
  ]
  for (const [status, board, future] of cases)
    assert.deepEqual(snakeEstimate(board, state, future), { status, remaining: null, low: null, high: null })
  for (const mode of [{ rush: true }, { smithies: true }, { custom: true }, { snake: false }])
    assert.equal(snakeEstimate(snake(1), { ...state, ...mode }), null)
})

test('the Architect at the end of the Snake lives, and only moves early when no way leads to him', () => {
  assert.equal(label(mature), 'Keep the Architect alive')
  assert.ok(skipFight(mature, state, 'architect'))
  assert.ok(!skipFight(mature, { ...state, rush: true }, 'architect'))
  const early = start().with(at('F4'), tile('architect'))
  assert.ok(skipFight(early, state, 'architect'))
  assert.equal(label(early), 'Build your Snake · 0 rooms')
  assert.equal(label(snake(1)), 'Build your Snake · 1 room')
  assert.equal(label(snake(20)), 'Build your Snake · 20 rooms')
  for (const cell of ['E8', 'D9', 'A7', 'G6']) {
    const stray = start().with(at(cell), tile('architect'))
    assert.equal(label(stray), 'Move the Architect', cell)
    assert.equal(skipFight(stray, state, 'architect'), false, cell)
  }
  const chased = start().with(at('E8'), tile('architect')).with(at('C3'), tile('access'))
  assert.equal(skipFight(chased, state, 'architect'), false, 'a stored Royal Access does not keep him there')
  const grown = snake(24).with(at('F4'), null).with(at('G6'), tile('architect'))
  assert.match(label(grown), /^Build your Snake/, 'a grown Snake is worth more than his place')
  assert.ok(skipFight(grown, state, 'architect'))
  const settled = snake(24).with(at('F4'), null).with(at('E8'), tile('architect'))
  assert.match(label(settled), /^Build your Snake/)
  const ran = { ...state, run: { atziri: true } }
  assert.ok(skipFight(mature, ran, 'architect'))
  assert.ok(!skipFight(mature, { ...ran, snake: false }, 'architect'))
  for (const mode of [{ rush: true }, { smithies: true }, { snake: false }])
    assert.equal(label(mature, mode), undefined)
})

test('the preview grows the Snake on empty tiles', () => {
  const board = start().with(at('F4'), tile('architect'))
  for (const i of roadTiles) board[i] = tile('path')
  const { steps, board: grown } = preview(board)
  assert.ok(steps.length >= 30, steps.length + ' rooms')
  assert.equal(new Set(steps.map((m) => m.i)).size, steps.length)
  for (const { i } of steps) assert.equal(board[i], null)
  assert.ok(findSnake(grown).complete)
  assert.deepEqual(disconnected(grown), [])
})

test('the future route leads to the Architect past everything that is in the way today', () => {
  const crowded = build('E8:path E7:path E6:path E5:path E4:path D4:path D5:synth D6:garrison', snake(9))
  const blocked = crowded.with(at('I3'), tile('path')).with(at('H3'), tile('vault'))
  const deadEnd = build([...long.slice(0, 25), 'C5:corruption F4:architect E8:path E7:path D7:sacrifice'].join(' '))
  for (const board of [crowded, blocked, deadEnd].flatMap((b) => [b, flip(b)])) {
    const { board: later, steps } = preview(board)
    assert.ok(findSnake(later).complete)
    assert.ok(reachable(later).has(later.findIndex((c) => c?.id === 'architect')))
    assert.equal(new Set(steps.map((m) => m.i)).size, steps.length)
    for (const i of inSnake(board)) assert.ok(later[i], coord(i))
  }
})

test('temples built along the older fixed layout keep every room and go on from there', () => {
  assert.equal(inSnake(older).length, 49)
  assert.equal(label(older), 'Keep the Architect alive')
  const { board, moves } = play(older, hand('path', 'path', 'garrison', 'smithy', 'vault'))
  assert.ok(moves.length >= 3)
  assert.deepEqual(inSnake(board), inSnake(older))
  const half = older.map((c, i) => (i % 9 > 4 && i !== at('F4') ? null : c))
  const next = play(half, hand('armoury', 'smithy', 'garrison', 'path'))
  assert.ok(next.moves.length >= 3)
  assert.ok(inSnake(next.board).length > inSnake(half).length)
})

test('chains that start at a Generator or beside the road belong to the Snake too', () => {
  for (const board of [forges, flip(forges)]) {
    assert.equal(label(board), 'Keep the Architect alive')
    assert.ok(skipFight(board, state, 'architect'))
    assert.ok(inSnake(board).length >= 47)
  }
  const mixed = temple(`E8:path E7:path D8:garrison C8:commander G8:smithy F8:golem H8:golem H7:smithy G7:generator F7:path
    E6:path D6:alchemy C6:thaumaturge E5:path E4:garrison F4:architect`)
  assert.ok(['F8', 'G8', 'H8', 'H7'].every((cell) => inSnake(mixed).includes(at(cell))))
  const { board, moves } = play(mixed, hand('garrison', 'smithy', 'golem', 'armoury', 'commander', 'path'))
  assert.equal(moves.length, 6)
  for (const [i, c] of mixed.entries()) assert.equal(board[i]?.id ?? null, c?.id ?? board[i]?.id ?? null, coord(i))
  assert.ok(inSnake(board).length > inSnake(mixed).length)
})

test('no card and no preview cuts the way to a connected Architect short', () => {
  const bent = [tile('path', 1, 3), tile('path', 1, 11), ...hand('smithy', 'synth', 'golem', 'thaumaturge')]
  for (const board of [mature, older, forges].flatMap((b) => [b, flip(b)])) {
    const steps = stepsToArchitect(board)
    for (const cards of [bent, hand('path', 'path', 'path', 'garrison')])
      assert.equal(stepsToArchitect(play(board, cards).board), steps)
    assert.equal(stepsToArchitect(preview(board).board), steps)
  }
})

test('a shortcut to the Architect goes with the Sacrifice Room', () => {
  const short = ['E8', 'F8', 'E7'].reduce((board, cell) => board.with(at(cell), tile('path')), older)
  assert.equal(stepsToArchitect(short), 22)
  const plan = planTurn({ ...state, board: short, hand: [], sacrifice: true })
  assert.equal(coord(plan.sacrifice.i), 'F8')
  assert.equal(stepsToArchitect(plan.board), 50)
})

test('a mirrored temple gets the mirrored Snake', () => {
  for (const rooms of [6, 14, 22, 31]) {
    const [plain, turned] = [snake(rooms), flip(snake(rooms))].map((board) => findSnake(board))
    assert.equal(turned.complete, plain.complete)
    assert.deepEqual(builtTiles(turned.arms[0]).map((i) => i + 8 - 2 * (i % 9)), builtTiles(plain.arms[0]))
  }
})

function crossRoads() {
  const board = start()
  for (const cell of ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8']) board[at(cell)] = tile('path')
  for (let i = at('A5'); i <= at('I5'); i++) board[i] = tile('path')
  board[at('B4')] = tile('architect')
  return board
}

test('every strategy builds on when Paths crowd the temple', () => {
  const board = crossRoads()
  const cards = hand('garrison', 'smithy', 'golem', 'armoury', 'path', 'commander')
  let saved = { ...state, board, phase: 'plan' }
  let before = 0
  for (let turn = 0; turn < 3; turn++) {
    saved.hand = cards
    const entered = { ...saved, ...recordPlan(saved, planTurn(saved)) }
    saved = { ...entered, ...completeRun(entered, runLayout(entered).board) }
    const rooms = inSnake(saved.board).length
    assert.ok(rooms > before, 'turn ' + turn)
    before = rooms
  }
  for (const mode of [{ smithies: true }, { snake: false }]) {
    assert.deepEqual(recoveryPlan(board, defaultFarm, atlasRules({ ...state, ...mode })), { action: 'crowded', paths: 16 })
    assert.ok(planTurn({ ...state, ...mode, board, hand: cards }).moves.length >= 3)
  }
})

test('Paths on the way stay until the game clears them, or the Sacrifice Room does', () => {
  const board = snake(8).with(at('I3'), tile('path')).with(at('I4'), tile('path'))
  const plan = play(board, hand('golem', 'garrison', 'smithy'))
  assert.ok(plan.moves.length >= 2)
  for (const cell of ['I3', 'I4']) assert.equal(plan.board[at(cell)].id, 'path')
  const altar = build('E8:path E7:path D8:sacrifice', snake(8))
  const blocked = altar.with(at('I4'), tile('path')).with(at('H5'), tile('path'))
  const cut = (temple) => coord(planTurn({ ...state, board: temple, hand: [], sacrifice: true }).sacrifice?.i ?? 0)
  assert.equal(cut(blocked), 'I4')
  assert.notEqual(cut(blocked.with(at('I3'), tile('garrison'))), 'I4', 'a room hangs on it')
})

test('after a Rush up the middle the Snake starts beside the road, and a gap in the road closes', () => {
  const road = Object.entries({ E8: 15, E7: 15, E6: 7, E5: 13, E4: 15, E3: 15, E2: 15 })
  const board = start()
  for (const [cell, mask] of road) board[at(cell)] = tile('path', 1, mask)
  for (const [cell, id] of entries('B4:architect B9:reward D2:thaumaturge E1:commander F1:transcendent G1:synth'))
    board[at(cell)] = tile(id, 2)
  assert.equal(recoveryPlan(board, defaultFarm, rules), null)
  const plan = play(board, hand('path', 'garrison', 'armoury', 'smithy'))
  assert.ok(plan.moves.length >= 3)
  assert.ok(inSnake(plan.board).length >= 2)
  assert.ok(road.every(([cell]) => plan.board[at(cell)].id === 'path'))
  const { board: closed } = play(board.with(at('E2'), null), hand('path', 'alchemy'))
  assert.ok(['D2', 'E1', 'F1', 'G1'].every((cell) => reachable(closed).has(at(cell))))
})

test('reward rooms leave the next tiles of the Snake free, in Full Temple only', () => {
  const board = build('E8:path E7:architect', snake(12).with(at('F4'), null))
  const [next] = findSnake(board).arms.map(wayAhead)
  const elsewhere = at('H5')
  const offer = { ...newEncounter('console', true), tiles: [next[0], elsewhere], cards: hand('gems') }
  const pick = (mode) => encounterPlan(board, offer, true, false, atlasRules({ ...state, ...mode })).moves[0].i
  assert.equal(pick({}), elsewhere)
  assert.equal(pick({ snake: false }), next[0])
})

const chestRarity = (board) => displayedTotals(board, undefined, rules).chestRarity ?? 0
const poor = build('E8:path E7:path E6:path F4:architect', snake(6).with(at('F4'), null))
const rich = snake(20).map((c) => (c?.id === 'smithy' ? { ...c, t: 3 } : c))

test('the console saves Kishara’s Vault off the temple until its chests pay', () => {
  const met = (board) => build('E8:path E7:architect', board.with(at('F4'), null))
  const [early, late] = [met(snake(6)), met(rich)]
  const [next] = findSnake(early).arms.map(wayAhead)
  const place = (board, ids, ...cells) => {
    const offer = { ...newEncounter('console', true), tiles: cells.map(at), cards: hand(...ids.split(' ')) }
    const { moves, optional } = encounterPlan(board, offer, true, false, rules)
    return [moves.map((m) => coord(m.i) + (m.saved === true ? ' for later' : m.saved ? ` until ${m.saved}%` : '')), optional.map((m) => coord(m.i))]
  }
  assert.ok(chestRarity(early) < 100 && chestRarity(late) >= 100)
  assert.deepEqual(place(early, 'reward', 'D8', 'C5'), [['C5 until 100%'], []])
  assert.deepEqual(place(early, 'reward', 'C5', 'A1', 'C6'), [['A1 until 100%'], []], 'far out of the way')
  assert.deepEqual(place(early, 'gems', 'D8', 'C5'), [['D8'], []])
  assert.deepEqual(place(early, 'gems', 'A1'), [['A1 for later'], []], 'a gem is worth a tile for later')
  assert.deepEqual(place(early, 'augments', 'A1'), [[], ['A1']])
  const saving = early.with(at('C8'), tile('reward'))
  assert.deepEqual(place(saving, 'gems', 'D8', 'D9'), [['D9'], []], 'D8 would open the vault at C8')
  assert.deepEqual(place(saving, 'gems', 'D8'), [[], ['D8']])
  assert.deepEqual(place(saving, 'uniques', 'D8', 'D9'), [[], ['D9']])
  assert.deepEqual(place(met(rich).with(at('C8'), tile('reward')), 'gems', 'D8', 'D9'), [['D8'], []])
  assert.deepEqual(place(met(rich).with(at('C8'), tile('reward')), 'uniques', 'D8', 'D9'), [[], ['D8']])
  const his = early.with(at('C8'), { ...tile('reward'), wanted: true })
  assert.deepEqual(place(his, 'gems', 'D8', 'D9'), [['D8'], []], 'he put this vault there himself')
  const open = early.with(at('D8'), { ...tile('reward'), locked: true })
  assert.deepEqual(place(open, 'gems', 'D9'), [['D9'], []], 'an open vault holds nothing back')
  assert.deepEqual(place(early, 'reward uniques', 'C8', 'D8'), [['C8 until 100%'], ['D8']], 'open is better than gone')
  assert.deepEqual(place(saving, 'gems uniques', 'D9', 'D8'), [['D9'], ['D9']], 'a gem goes before the vault opens')
  const atziri = met(snake(16)).with(at('C8'), tile('reward'))
  assert.ok(chestRarity(atziri) < 100 && reachable(atziri).has(at('E1')))
  assert.deepEqual(place(atziri, 'access', 'D8'), [[], ['D8']], 'Royal Access may open it')
  assert.deepEqual(place(atziri, 'access', 'D8', 'D9'), [[], ['D9']], 'but only without another tile')
  assert.deepEqual(place(atziri, 'access gems', 'D8', 'D9'), [['D9'], ['D9']], 'and never to keep a gem')
  const behind = temple('E8:path E7:architect D7:smithy C7:golem B7:smithy A7:golem A8:smithy')
  const forges = behind.map((c) => (c?.id === 'smithy' ? { ...c, t: 3 } : c))
  assert.ok(chestRarity(forges) >= 100, 'all of it goes with the Architect')
  assert.deepEqual(place(forges, 'reward', 'D8', 'H5'), [['H5 until 100%'], []])
  assert.deepEqual(place(early, 'reward', 'D8'), [[], ['D8']])
  assert.deepEqual(place(early, 'reward', coord(next[1])), [[], [coord(next[1])]])
  assert.deepEqual(place(late, 'reward', 'D8', 'C5'), [['D8'], []])
})

test('side rooms leave a waiting vault closed until its chests pay, then open it', () => {
  const random = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const kinds = offered.filter((id) => !['path', 'smithy', 'sacrifice'].includes(id))
  function openings(board, cell, more) {
    const vault = at(cell)
    assert.ok(!board[vault] && !adj[vault].some((i) => reachable(board).has(i)))
    return Array.from({ length: 25 }, (_, n) => {
      const next = random(n * 7907 + 31)
      const pick = (list) => list[Math.floor(next() * list.length)]
      const cards = Array.from({ length: 6 }, () => (next() < 1 / 3 ? tile('path', 1, pick(paths)) : tile(pick(kinds))))
      const waiting = board.with(vault, { ...tile('reward'), ...more })
      return reachable(play(waiting, cards).board).has(vault)
    }).filter(Boolean).length
  }
  assert.equal(openings(poor, 'C6'), 0)
  for (const more of [{ wanted: true }, { id: 'gems' }]) assert.ok(openings(poor, 'C6', more) >= 5, Object.keys(more)[0])
  const open = place(place(place(rich, at('E8'), tile('path'), 4), at('E7'), tile('path'), 4), at('E6'), tile('path'), 4)
  assert.ok(openings(open, 'C6') >= 5)
})

test('cut-off rooms come before the note about too many Paths', () => {
  const road = 'E1:path E2:path E3:path E4:path E5:path E6:path E7:path E8:path A5:path B5:path C5:path D5:path F5:path'
  assert.equal(recoveryPlan(temple(road), defaultFarm, rules).action, 'crowded')
  assert.equal(recoveryPlan(temple(road + ' H2:garrison'), defaultFarm, rules), null)
  assert.equal(recoveryPlan(temple(road + ' H2:path'), defaultFarm, rules).action, 'crowded')
})

test('stored rooms go into the Snake at once and beside it only when the bag fills up', () => {
  const board = build('E8:path E7:path', snake(8))
  const fits = play(board, [], { inventory: ['add:golem', 'add:vault'] })
  assert.deepEqual(fits.moves.map((m) => fits.cards[m.index].id), ['golem'])
  const idle = ['add:vault', 'add:synth', 'waystone']
  assert.deepEqual(play(board, [], { inventory: idle }).spend, [])
  assert.ok(play(board, [], { inventory: [...idle, 'extra'] }).spend.length > 0)
  const kept = advise({ ...state, board, inventory: ['add:golem', 'add:smithy', 'add:garrison'] }, { board, spend: [] })
  assert.deepEqual(kept.discards, [])
  const detour = (add, ...ids) => play(worn, hand(...ids), { inventory: ['add:' + add] }).spend.length
  assert.equal(detour('golem', 'smithy', 'smithy'), 1)
  assert.equal(detour('armoury', 'armoury', 'smithy'), 0, 'too little to gain')
})

test('the reroll waits for a hand that cannot grow the Snake', () => {
  const board = snake(8).with(at('D9'), tile('vault'))
  const inventory = ['reroll']
  const rerolls = (board, ...ids) => planTurn({ ...state, board, hand: hand(...ids), inventory }).reroll
  const useless = ['commander', 'corruption', 'spymaster', 'thaumaturge']
  assert.equal(rerolls(board, 'golem', ...useless), false)
  assert.equal(rerolls(board, ...useless), true)
  assert.equal(rerolls(board, ...useless.slice(1)), false, 'a short hand is not worth it')
  const blocked = board.with(at('I4'), tile('path')).with(at('H5'), tile('path'))
  assert.equal(rerolls(blocked, ...useless), false, 'no other card would fit either')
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

test('old saves open with Snake on and only the Atlas bonuses they earned', () => {
  const saved = initial()
  assert.ok(saved.snake)
  assert.equal(saved.bannerDismissed, false)
  delete saved.snake
  delete saved.bannerDismissed
  saved.board[31] = tile('architect')
  saved.hand = hand('path', 'path', 'path')
  saved.farm = { target: 20, crystals: 3, mapMinutes: 2, runMinutes: 6, history: [] }
  const loaded = restore(JSON.stringify(saved))
  assert.ok(loaded.snake)
  assert.equal(loaded.bannerDismissed, false)
  assert.deepEqual(atlasRules(loaded), { snake: true, fullAtlas: false, cap: 3, retention: 0 })
  assert.equal(planTurn(loaded).moves.length, 3)
  const flexible = restore(JSON.stringify({ ...loaded, bannerDismissed: true, snake: false, atlasReady: true }))
  assert.ok(flexible.bannerDismissed)
  assert.equal(flexible.snake, false)
  assert.equal(label(flexible.board, flexible), undefined)
  assert.equal(atlasRules(flexible).cap, 4)
  assert.deepEqual(planTurn(flexible).moves.map((m) => coord(m.i)), ['E8'])
  assert.deepEqual(flexible.board, loaded.board)
  assert.deepEqual(flexible.hand, loaded.hand)
})

test('an old invalid medallion does not erase a temple', () => {
  const inventory = ['add:sacrifice', 'add:armoury', 'reroll']
  const restored = restore(JSON.stringify({ ...state, phase: 'review', board: mature, inventory }))
  assert.deepEqual(restored.inventory, ['add:armoury', 'reroll'])
  assert.equal(restored.phase, 'plan')
  assert.equal(restored.board[at('I7')].id, 'legion')
  assert.deepEqual(turnCards([], inventory).map((c) => c.id), ['armoury'])
})

function lottery(seed) {
  let s = seed
  const random = () => (s = (s * 48271) % 2147483647) / 2147483647
  return { random, pick: (list) => list[Math.floor(random() * list.length)] }
}

test('over thirty runs the Snake grows, takes no illegal step and keeps its rooms connected', () => {
  const rooms = offered.filter((id) => id !== 'path')
  const from = (cell) => start().with(at(cell), tile('architect'))
  let length = 0
  for (const [seed, first] of [
    [11, from('C3')],
    [4242, from('F4')],
    [7, crossRoads()],
  ]) {
    const { random, pick } = lottery(seed)
    const draw = () => (random() < 1 / 3 ? tile('path', 1, pick(paths)) : tile(pick(rooms)))
    let board = first
    for (let run = 0; run < 30; run++) {
      const cards = Array.from({ length: 6 }, draw)
      const altar = cards.findIndex((c) => c.id === 'sacrifice')
      board = play(board, cards.filter((c, n) => c.id !== 'sacrifice' || n === altar)).board.slice()
      assert.deepEqual(disconnected(board), [], 'run ' + run)
      if (run >= 20) length += inSnake(board).length / 30
      for (let lost = Math.round(reachable(board).size / 8); lost > 0; lost--) {
        const loose = looseTiles(board, reachable(board))
        if (loose.length) board[pick(loose)] = null
      }
      board = afterRun(board, rules).board
    }
  }
  assert.ok(length >= 10, length + ' rooms on average')
})

test('Full Temple keeps the H9 Alchemy Lab open instead of spending Quipolatl on it', () => {
  for (const snake of [true, false]) {
    const board = temple('F9:sacrifice G9:thaumaturge H9:alchemy I9:armoury E1:architect')
    for (const cell of ['F9', 'G9', 'I9']) board[at(cell)].upgraded = true
    for (const t of [2, 3]) {
      board[at('H9')] = { ...tile('alchemy', t), upgraded: false }
      const plan = planTurn({ ...state, snake, board, hand: [], inventory: ['upgrade'] })
      assert.equal(plan.board[at('H9')].t, t)
      assert.deepEqual(plan.spend, [])
    }
  }
})

test('the Snake avoids a second Thaumaturge that would shut a Lab on the chain', () => {
  const board = temple('F9:path G9:thaumaturge H9:alchemy I9:armoury E1:architect F8:path I8:alchemy H8:thaumaturge')
  const i = at('I8')
  assert.equal(board[i].t, 2)
  assert.equal(place(board, at('I7'), tile('thaumaturge'))[i].t, 3)
  const plan = planTurn({ ...state, board, hand: hand('thaumaturge'), inventory: ['upgrade'] })
  assert.equal(plan.board[i].t, 2)
})

test('console loot prefers an open tile to the far side of a sealed Lab', () => {
  const board = temple('F9:sacrifice G9:thaumaturge E8:architect')
  const offer = { ...newEncounter('console', true), cards: [{ id: 'gems' }], tiles: [at('I9'), at('D9')] }
  for (const snake of [true, false]) {
    const pick = (t) => {
      const next = board.with(at('H9'), { ...tile('alchemy', t), upgraded: t === 3 })
      return encounterPlan(next, offer, true, false, atlasRules({ ...state, snake })).moves[0].i
    }
    assert.equal(pick(3), at('D9'))
    assert.equal(pick(2), at('I9'))
  }
})

test('Full Temple previews keep natural tier II Labs open with Snake off', () => {
  const board = temple('F9:sacrifice G9:thaumaturge H9:alchemy E1:architect')
  const future = planTurn({ ...state, board, snake: false, hand: null })
  assert.ok(future.steps.length)
  assert.ok(future.board.every((c) => c?.id !== 'alchemy' || c.t <= 2))
})

test('equivalent optional console rewards go on the accessible side of the Lab', () => {
  const board = temple('F9:sacrifice G9:thaumaturge E8:architect')
  board[at('H9')] = { ...tile('alchemy', 3), upgraded: true }
  for (const snake of [true, false]) {
    for (const id of snake ? ['augments', 'reward'] : ['augments']) {
      const offer = { ...newEncounter('console', true), cards: hand(id), tiles: [at('I9'), at('D9')] }
      const plan = encounterPlan(board, offer, true, false, atlasRules({ ...state, snake }))
      assert.equal(plan.optional[0].i, at('D9'))
    }
  }
})

test('a spare Thaumaturge cannot shut the way to a Smithy or block a Rush detour', () => {
  const board = temple('F9:sacrifice G9:thaumaturge H9:alchemy I9:armoury I8:smithy I7:golem E1:architect')
  board[at('I8')] = { ...tile('smithy', 3), upgraded: true }
  for (const mode of [{ smithies: true }, { rush: true }, { snake: true }, { snake: false }]) {
    const turn = { ...state, ...mode, board, hand: hand('thaumaturge') }
    const plan = planTurn(turn)
    assert.equal(plan.board[at('H9')].t, 2, JSON.stringify(mode))
    if (mode.smithies) assert.ok(advise(turn, plan).rooms.some(({ i }) => i === at('I8')))
  }
})
