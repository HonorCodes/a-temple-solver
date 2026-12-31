import test from 'node:test'
import assert from 'node:assert/strict'
import { adj, atlasRules, coord, displayedTotals, eligible, options, paths, place, reachable, start, tile } from './engine.mjs'
import { blank, encodeLayout, layoutBoard, layoutError, openTiles, parts, putRoom, roomsIn } from './blueprint.mjs'
import { layoutGuide, layoutOf, layoutStatus, layoutSupply, layoutTurns } from './target.mjs'
import { newEncounter, planEncounter } from './encounters.mjs'
import { calculatePlan } from './rush.mjs'
import { finishRun, initial, planTurn, restore, skipFight } from './state.mjs'
import { advise } from './visits.mjs'

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
const entries = (text) => text.trim().split(/\s+/).map((entry) => entry.split(':'))
const outpost = 'E8:path E7:path D9:garrison C9:commander B9:garrison F8:smithy G8:golem D7:vault F7:armoury'
function draw(text) {
  return entries(text).reduce((cells, [cell, id]) => {
    const { cells: next, error } = putRoom(cells, at(cell), id)
    assert.equal(error, undefined, cell + ' ' + id + ' ' + error)
    return next
  }, blank())
}
function boardOf(text) {
  const board = start()
  for (const [cell, id, t] of entries(text)) board[at(cell)] = tile(id, Number(t ?? 1))
  return board
}
const following = (cells, patch = {}) => ({
  ...initial(),
  phase: 'plan',
  custom: true,
  layout: encodeLayout(cells),
  ...patch,
})
function generator(seed) {
  let s = seed
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}
function randomLayout(random, size) {
  let cells = blank()
  for (let n = 0; n < size * 3 && roomsIn(cells).length < size; n++) {
    const id = parts[Math.floor(random() * parts.length)]
    const open = [...openTiles(cells, id)]
    if (open.length) cells = putRoom(cells, open[Math.floor(random() * open.length)], id).cells
  }
  return cells
}
const converted = { legion: 'garrison', transcendent: 'garrison' }

test('a saved layout comes back, and a damaged one is dropped without touching the temple', () => {
  const state = following(draw(outpost), { turn: 7 })
  const back = restore(JSON.stringify(state))
  assert.equal(back.custom, true)
  assert.equal(back.layout, state.layout)
  const damaged = [state.layout.slice(0, -2), 'TS1', 12, null, { length: 3 }, { toString: 1 }, [state.layout], '<b>TS1</b>']
  for (const layout of damaged) {
    const broken = restore(JSON.stringify({ ...state, layout }))
    assert.equal(broken.layout, '')
    assert.equal(broken.turn, 7)
  }
  const padded = restore(JSON.stringify({ ...state, layout: 'mine: ' + state.layout + ' '.repeat(5000) }))
  assert.equal(padded.layout, state.layout)
  const { custom, layout, ...older } = initial()
  assert.equal(restore(JSON.stringify(older)).custom, false)
})

test('the layout only steers the Custom strategy', async () => {
  const cells = draw(outpost)
  const state = following(cells, { hand: [tile('garrison'), tile('path'), tile('smithy')], snake: false })
  assert.deepEqual(layoutOf(state), cells)
  for (const other of [{ custom: false }, { rush: true }, { smithies: true }, { layout: '' }]) {
    assert.equal(layoutOf({ ...state, ...other }), null)
    const [steered, plain] = [await planTurn({ ...state, ...other }), calculatePlan({ ...state, ...other })]
    assert.deepEqual({ ...steered, moves: steered.moves.length }, { ...plain, moves: plain.moves.length })
  }
  const plan = await planTurn(state)
  assert.deepEqual(plan.moves.map((m) => coord(m.i) + ' ' + plan.cards[m.index].id).sort(), [
    'D9 garrison',
    'E8 path',
    'F8 smithy',
  ])
})

test('every suggested move is legal and no layout tile ever gets the wrong room', async () => {
  for (let seed = 1; seed <= 8; seed++) {
    const random = generator(seed * 7717)
    const pick = (list) => list[Math.floor(random() * list.length)]
    const cells = randomLayout(random, 8 + seed * 4)
    let state = following(cells)
    if (!cells.includes('architect')) state.board[at('E2')] = tile('architect')
    for (let turn = 0; turn < 14; turn++) {
      const rooms = parts.filter((id) => !['path', 'architect', 'sacrifice'].includes(id))
      const hand = Array.from({ length: 6 }, () =>
        random() < 0.5 ? tile('path', 1, pick(paths)) : tile(pick(rooms)),
      )
      const inventory = ['add:' + pick(rooms), 'add:' + pick(rooms)]
      const plan = await planTurn({ ...state, hand, inventory })
      assert.equal(new Set(plan.moves.map((m) => m.index)).size, plan.moves.length, 'each card is played once')
      let board = state.board
      for (const { index, i } of plan.moves) {
        const card = plan.cards[index]
        const active = reachable(board)
        const near = options(board, active).get(i)
        assert.ok(near && eligible(board, i, card, near, active), card.id + ' at ' + coord(i))
        if (cells[i] && card.id !== 'path') assert.equal(card.id, cells[i], coord(i))
        if (card.source && cells[i] !== card.id) {
          const kept = inventory.filter((item, n) => item === 'add:' + card.id && !plan.spend.some((s) => s.n === n)).length
          assert.ok((layoutSupply(plan.board, cells)[card.id] ?? 0) <= kept, card.id + ' was still needed in the layout')
        }
        const { landing } = layoutStatus(state.board, cells)
        const better = [...options(board, active)].filter(
          ([j, beside]) => cells[j] === card.id && !landing.has(j) && eligible(board, j, card, beside, active),
        )
        if (card.id !== 'path' && cells[i] !== card.id)
          assert.deepEqual(better.map(([j]) => coord(j)), [], card.id + ' belongs to the layout, not at ' + coord(i))
        board = place(board, i, card)
      }
      board = plan.board.slice()
      for (let lost = 0; lost < 3; lost++) {
        const active = reachable(board)
        const loose = [...active].filter((i) => {
          if (i === 76 || board[i].id === 'architect') return false
          const without = board.map((c, j) => (j === i ? null : c))
          return reachable(without).size === active.size - 1
        })
        if (loose.length) board[pick(loose)] = null
      }
      state = { ...state, board, turn: state.turn + 1 }
    }
  }
})

test('the area around the Architect’s new home stays clear until he lands there', async () => {
  const cells = draw(
    'E8:path E7:path E6:path E5:path D9:garrison F8:garrison F7:commander F6:garrison F5:armoury E4:architect',
  )
  const around = ['D3', 'E3', 'F3', 'D4', 'E4', 'F4', 'D5', 'E5', 'F5'].map(at)
  const hand = ['path', 'path', 'armoury', 'garrison', 'commander', 'smithy'].map((id) => tile(id))
  const board = boardOf('E8:path E7:path E6:path D9:garrison F8:garrison F7:commander B2:architect')
  const waiting = await planTurn(following(cells, { board, hand }))
  assert.ok(waiting.moves.length)
  for (const { i } of waiting.moves) assert.ok(!around.includes(i), 'blocks ' + coord(i))
  const home = board.slice()
  home[at('B2')] = null
  home[at('E4')] = tile('architect')
  const arrived = await planTurn(following(cells, { board: home, hand }))
  assert.ok(arrived.moves.some(({ i }) => i === at('E5')))
})

test('marking the Architect beside the entrance still leaves room to build', async () => {
  for (const home of ['E8', 'D8', 'E7', 'F8']) {
    const cells = draw('D9:garrison C9:commander B9:garrison F9:armoury ' + home + ':architect')
    const hand = ['garrison', 'armoury', 'commander', 'path'].map((id) => tile(id))
    const { moves } = await planTurn(following(cells, { board: boardOf('B2:architect'), hand }))
    const placed = moves.map((m) => coord(m.i))
    assert.ok(placed.includes('D9') && placed.includes('F9'), home + ': ' + placed)
  }
})

test('a chain that needs no Paths is built even when it closes the entrance', async () => {
  const chain = 'D9:garrison C9:armoury B9:garrison A9:commander A8:garrison A7:armoury A6:garrison A5:commander '
  const cells = draw(chain + 'F9:garrison E8:garrison')
  const board = boardOf('D9:garrison:2 E8:garrison')
  const hand = [tile('garrison'), tile('vault'), tile('surgeon')]
  const { moves } = await planTurn(following(cells, { board, hand }))
  assert.ok(moves.some((m) => coord(m.i) === 'F9'))
})

test('a Path that faces a Generator is kept for the tile that needs it', async () => {
  const cells = draw('E8:path E7:path E6:path D6:generator F7:generator')
  const roads = [5, 7, 12].map((mask) => tile('path', 1, mask))
  const generators = [tile('generator'), tile('generator')]
  for (const hand of [[...roads, ...generators], [...generators, ...roads.toReversed()]]) {
    const plan = await planTurn(following(cells, { hand }))
    assert.equal(plan.moves.length, 5)
    assert.equal(plan.board[at('E8')].mask, 5)
  }
})

test('spare Paths stop piling up once the temple has plenty', async () => {
  const cells = draw('E8:path D8:garrison')
  const roads = 'D7 C7 B7 A7 A6 B6 C6 D6 E7 F7 G7 H7 I7 I6 H6 G6 F6'.split(' ').map((cell) => cell + ':path')
  const board = boardOf('E8:path D8:garrison ' + roads.join(' '))
  const paths = [tile('path'), tile('path'), tile('path')]
  const { moves } = await planTurn(following(cells, { board, hand: paths }))
  assert.deepEqual(moves, [])
  const missing = await planTurn(following(draw('E8:path D8:garrison E7:path'), { board: boardOf('E8:path D8:garrison'), hand: paths }))
  assert.ok(missing.moves.some((m) => coord(m.i) === 'E7'))
})

test('a spare room goes where it raises the bonuses', async () => {
  const cells = draw('E8:path E7:path')
  const board = boardOf('E8:path E7:path F8:smithy D7:garrison')
  for (const [id, wanted] of [['golem', 'F8'], ['commander', 'D7']]) {
    const plan = await planTurn(following(cells, { board, hand: [tile(id)] }))
    assert.equal(plan.moves.length, 1)
    assert.ok(adj[plan.moves[0].i].includes(at(wanted)), id + ' at ' + coord(plan.moves[0].i))
  }
})

test('the Architect is only worth fighting when the layout needs him somewhere else', () => {
  const cells = draw('E8:path E7:path D9:garrison F8:garrison F7:armoury E6:path E5:architect')
  const almost = 'E8:path E7:path D9:garrison F8:garrison '
  const skips = (text, target = cells) => {
    const board = boardOf(text)
    return skipFight(board, following(target, { board }), 'architect')
  }
  assert.equal(skips('E8:path D8:architect'), true, 'too early to move him')
  assert.equal(skips(almost + 'D7:architect'), false, 'the rest of the layout waits for him')
  assert.equal(skips(almost + 'F7:armoury E6:path E5:architect'), true, 'already home')
  assert.equal(skips('E8:path E7:architect'), false, 'he stands on a layout tile')
  assert.equal(skips('E8:path D8:architect', draw('E8:path E7:path')), true, 'the layout has no place for him')
  assert.equal(skips('E8:path E7:architect A1:access'), false, 'a stored Royal Access does not change that')
})

test('the board tells the player what the layout is waiting for', () => {
  const cells = draw('E8:path D9:garrison C9:commander E7:architect')
  const guide = (text) => layoutGuide(boardOf(text), cells)
  assert.equal(guide('B2:architect'), null)
  assert.match(guide('E8:path D9:garrison C9:commander B2:architect').label, /Move the Architect to E7/)
  assert.match(guide('E8:path D9:garrison:2 C9:commander E7:architect').label, /complete/)
  assert.match(guide('E8:path D9:smithy E7:architect').label, /One layout tile/)
  assert.match(guide('E8:path D9:smithy E7:architect').detail, /D9/)
  assert.equal(guide('E8:path D9:path E7:architect'), null, 'a temporary Path is part of the plan')
  const legion = layoutStatus(boardOf('E8:path D9:legion:2'), cells)
  assert.equal(legion.done, 2, 'a Garrison that became Legion Barracks still counts')
})

test('rooms cut off from the entrance do not count toward the layout', () => {
  const cells = draw('E8:path D8:garrison C8:commander B8:garrison D9:garrison F9:garrison E7:architect')
  const cut = boardOf('D8:garrison C8:commander B8:garrison F9:garrison B2:architect')
  assert.equal(layoutStatus(cut, cells).done, 1, 'only F9 still reaches the entrance')
  assert.equal(layoutStatus(cut, cells).moveBoss, false, 'reconnect before fighting him')
  const short = draw('E8:path E7:generator')
  const facingAway = boardOf('E7:generator')
  facingAway[at('E8')] = tile('path', 1, 6)
  assert.equal(layoutGuide(facingAway, short), null, 'a Generator without power does not finish a layout')
  facingAway[at('E8')] = tile('path', 1, 5)
  assert.match(layoutGuide(facingAway, short).label, /complete/)
})

test('a rebuilt Path only blocks a layout while a Path or Generator still has to go beside it', () => {
  const cells = draw('E8:path E7:path D9:garrison')
  const board = boardOf('E8:path D9:garrison')
  board[at('E8')].converted = true
  assert.equal(layoutStatus(board, cells).done, 1)
  assert.equal(layoutGuide(board, cells).label, 'E8 was rebuilt after a run')
  board[at('E7')] = { ...tile('path'), converted: true }
  assert.equal(layoutStatus(board, cells).done, 3)
  assert.match(layoutGuide(board, cells).label, /complete/)
  assert.equal(layoutGuide(board, draw('E8:path E7:path D7:generator D9:garrison')).label, 'E7 was rebuilt after a run')
  assert.match(layoutGuide(board, draw('E8:path E7:commander D9:garrison')).detail, /what’s on E7/)
  assert.equal(layoutGuide(board, draw('E8:path E7:path D7:commander D9:garrison')), null)
})

test('upgrades and protection go to the layout, never to spare rooms', async () => {
  const cells = draw('E8:path E7:path D9:garrison C9:commander F8:spymaster G8:garrison F7:vault')
  const board = boardOf('E8:path E7:path D9:garrison F8:spymaster F7:vault')
  const hand = ['garrison', 'commander', 'smithy', 'alchemy'].map((id) => tile(id))
  const inventory = ['upgrade', 'lock', 'upgrade', 'lock']
  const plan = await planTurn(following(cells, { board, hand, inventory, atlasReady: true }))
  const used = plan.spend.filter(({ n }) => ['upgrade', 'lock'].includes(inventory[n]))
  assert.ok(used.length)
  for (const { i } of used) assert.ok(cells[i], coord(i) + ' is a spare room')
  const spares = boardOf('E8:path E7:path D8:alchemy F9:smithy')
  const saved = await planTurn(following(cells, { board: spares, hand: [], inventory, atlasReady: true }))
  assert.deepEqual(saved.spend, [])
})

test('a reroll comes before stored rooms, and one missing Path is worth a reroll', async () => {
  const useless = ['surgeon', 'corruption', 'thaumaturge', 'synth', 'surgeon', 'corruption'].map((id) => tile(id))
  const cells = draw('E8:path E7:path E6:path E5:path D9:garrison C9:commander F8:smithy G8:golem')
  const stored = following(cells, {
    board: boardOf('E8:path'),
    hand: useless,
    inventory: ['reroll', 'add:garrison', 'add:smithy'],
  })
  const first = await planTurn(stored)
  assert.equal(first.reroll, true)
  assert.deepEqual(first.moves, [])
  assert.equal(first.skipped.length, 6)
  const later = await planTurn({ ...stored, inventory: ['add:garrison', 'add:smithy'] })
  assert.deepEqual(later.moves.filter((m) => later.cards[m.index].source).map((m) => coord(m.i)).sort(), ['D9', 'F8'])
  const last = following(draw('E8:path D9:garrison'), { board: boardOf('D9:garrison'), hand: useless, inventory: ['reroll'] })
  assert.equal((await planTurn(last)).reroll, true)
})

test('the finished view shows every room at the tier its neighbors give', async () => {
  const cells = draw(outpost + ' C2:architect')
  const goal = await planTurn({ ...following(cells), hand: null })
  goal.board.forEach((c, i) => assert.equal(converted[c?.id] ?? c?.id ?? null, cells[i], coord(i)))
  assert.equal(goal.board[at('C9')].t, 2, 'a Commander between two Garrisons')
  assert.equal(goal.board[at('G8')].t, 1)
  const barracks = draw('E8:path E7:path D8:spymaster D7:garrison C7:armoury F7:garrison F8:commander')
  assert.equal(layoutBoard(barracks)[at('D7')].id, 'legion')
  const row = draw('D9:path C9:spymaster C8:garrison E8:path D8:commander D7:garrison')
  assert.equal(layoutBoard(row)[at('C8')].id, 'legion')
  assert.equal(layoutBoard(row)[at('D8')].t, 1, 'only one of his neighbors is still a Garrison')
})

test('an exposed Royal Access comes first, and the layout stays visible', async () => {
  const cells = draw('E8:path E7:path D9:garrison')
  const board = boardOf('E8:path E7:path E6:path E5:path E4:path E3:path D3:access')
  const state = following(cells, { board, hand: [tile('path'), tile('path'), tile('garrison')] })
  const plan = await planTurn(state)
  assert.ok(reachable(plan.board).has(at('E1')), 'opens the way to Atziri')
  const goal = await planTurn({ ...state, hand: null })
  assert.equal(goal.board[at('D9')].id, 'garrison')
  assert.equal(goal.board[at('E1')], null)
})

test('a Commander waits until the Synthflesh Lab beside its Garrison is in', async () => {
  const cells = draw('E8:path D8:garrison C8:synth D7:commander')
  const state = { ...following(cells), hand: ['path', 'garrison', 'commander'].map((id) => tile(id)) }
  const first = await planTurn(state)
  assert.equal(first.board[at('D8')]?.id, 'garrison')
  assert.equal(first.board[at('D7')], null)
  const second = await planTurn({ ...state, board: first.board, hand: [tile('commander'), tile('synth')] })
  assert.deepEqual(second.moves.map((m) => second.cards[m.index].id), ['synth', 'commander'])
  assert.equal(second.board[at('D8')].id, 'transcendent')

  const both = draw('E8:path D8:garrison C8:synth D7:commander D9:armoury')
  const hand = ['path', 'garrison', 'commander', 'armoury'].map((id) => tile(id))
  const held = await planTurn({ ...following(both), hand })
  assert.deepEqual(['D7', 'D9'].map((cell) => held.board[at(cell)]), [null, null])
  const next = await planTurn({ ...following(both), board: held.board, hand: ['synth', 'commander', 'armoury'].map((id) => tile(id)) })
  assert.ok(['C8', 'D7', 'D9'].every((cell) => next.board[at(cell)]))
})

test('a saved layout with a Lab the game refuses still gets its other rooms', async () => {
  const cells = blank()
  for (const [cell, id] of [['D9', 'commander'], ['C9', 'garrison'], ['B9', 'synth'], ['F9', 'smithy']])
    cells[at(cell)] = id
  assert.match(layoutError(cells).error, /Check the Synthflesh Lab at B9/)
  const state = { ...following(cells), hand: ['commander', 'garrison', 'synth', 'smithy'].map((id) => tile(id)) }
  const plan = await planTurn(state)
  assert.deepEqual(['D9', 'C9', 'F9'].map((cell) => plan.board[at(cell)]?.id), ['commander', 'garrison', 'smithy'])
  assert.equal(plan.board[at('B9')], null)
  assert.ok((await planTurn({ ...state, hand: null })).board[at('B9')])
})

test('Architect rewards leave layout tiles free when another tile works as well', () => {
  const board = boardOf('E8:path E7:path E6:architect D7:garrison F7:garrison')
  const tiles = [at('D8'), at('F8')]
  const offer = { ...newEncounter('console', true), cards: [{ id: 'gems' }], tiles, review: true }
  const spot = (cells) =>
    planEncounter({ ...following(cells, { atlasReady: true, board }), encounter: offer }).moves.map((m) => coord(m.i))
  assert.deepEqual(spot(draw('E8:path E7:path D8:smithy')), ['F8'])
  assert.deepEqual(spot(draw('E8:path E7:path F8:smithy')), ['D8'])
  assert.deepEqual(spot(draw('E8:path E7:path D8:smithy F8:smithy')).length, 1)
})

test('in Custom a vault waits for most of the chest rarity the layout can reach', async () => {
  const road = 'E8:path E7:path D7:garrison'
  const forges = ' F7:smithy G7:golem G8:smithy'
  const grown = road + ' F7:smithy:3 G7:golem:3 G8:smithy:3'
  const [plain, rich] = [draw(road), draw(road + forges)]
  const mine = (cells, patch) => following(cells, { atlasReady: true, phase: 'review', ...patch })
  const spots = (cells, built, ...tiles) => {
    const cards = ['reward', ...tiles.splice(2)].map((id) => ({ id }))
    const encounter = { ...newEncounter('console', true), cards, tiles: tiles.map(at), review: true }
    const { moves } = planEncounter(mine(cells, { board: boardOf(built + ' E6:architect'), encounter }))
    return moves.map((m) => [coord(m.i), m.saved])
  }
  const finished = displayedTotals(layoutBoard(rich, 4), undefined, atlasRules({ atlasReady: true })).chestRarity
  assert.ok(finished > 20 && finished < 125, String(finished))
  assert.deepEqual(spots(rich, road, 'D8', 'H5'), [['H5', Math.floor(finished * 0.8)]])
  assert.deepEqual(spots(rich, road, 'D8'), [])
  assert.deepEqual(spots(rich, road, 'C8', 'D8', 'gems').map(([cell]) => cell), ['C8'], 'a gem at D8 would connect it')
  assert.deepEqual(spots(rich, road, 'G8', 'H5').map(([cell]) => cell), ['H5'], 'G8 is for a Smithy')
  assert.deepEqual(spots(rich, grown, 'D8', 'H5'), [['D8', undefined]])
  assert.deepEqual(spots(plain, road, 'D8', 'H5'), [['D8', undefined]], 'nothing to wait for')
  const opens = async (cells, built, patch) => {
    const board = boardOf(built + ' B2:architect').with(at('D5'), { ...tile('reward'), ...patch })
    const cards = ['commander', 'armoury'].map((id) => tile(id))
    return reachable((await planTurn(mine(cells, { board, hand: cards }))).board).has(at('D5'))
  }
  assert.equal(await opens(rich, road), false)
  assert.equal(await opens(rich, road, { wanted: true }), true)
  assert.equal(await opens(rich, grown), true)
  assert.equal(await opens(plain, road), true)
})

test('one useless card is not worth a reroll just because a Path would fit, four are', async () => {
  const cells = draw('E8:path E7:path E6:path E5:path D5:garrison')
  const plan = (n) => planTurn(following(cells, { phase: 'review', hand: Array(n).fill(tile('vault')), inventory: ['reroll'], board: boardOf('D2:architect') }))
  assert.equal((await plan(1)).reroll, false)
  assert.equal((await plan(4)).reroll, true)
})

test('Uromoti copies the layout still needs are not offered up as spares', () => {
  const cells = draw('E8:path E7:path D8:smithy D7:smithy F8:smithy')
  const spares = (patch) => {
    const state = { ...following(cells, patch), atlasReady: true }
    return advise(state, { board: state.board, spend: [] }).discards.map(({ item }) => item)
  }
  const rooms = ' E6:path E5:path F7:golem:3 D6:commander:3 F6:surgeon:3 F5:smithy:3 D5:spymaster:3'
  const open = boardOf('E8:path E7:path' + rooms)
  const inventory = ['add:smithy', 'add:smithy', 'add:smithy', 'add:vault', 'add:vault', 'reroll']
  assert.deepEqual(spares({ inventory, board: open }), ['add:vault', 'add:vault'])
  const placed = boardOf('E8:path E7:path D8:smithy D7:smithy F8:smithy' + rooms)
  const all = ['add:smithy', 'add:smithy', 'reroll', 'reroll', 'upgrade', 'upgrade']
  assert.ok(!spares({ inventory: all, board: open }).includes('add:smithy'))
  assert.ok(spares({ inventory: all, board: placed }).includes('add:smithy'))
})

test('Custom estimates only count progress that survives runs on this layout', () => {
  let state = following(draw(outpost))
  for (const n of [1, 3, 2, 4]) {
    const board = boardOf(outpost.split(' ').slice(0, n).join(' '))
    const run = { ...state, board, pending: { before: n, sent: n + 1 } }
    assert.equal(layoutTurns(board, state), null)
    state = restore(JSON.stringify({ ...run, ...finishRun(run) }))
  }
  assert.equal(layoutTurns(state.board, state), 5)
  assert.equal(layoutTurns(boardOf(outpost), state), 0)
  assert.equal(layoutTurns(boardOf('E8:garrison'), state), null)
  assert.equal(layoutTurns(state.board, { ...state, layout: encodeLayout(draw('E8:path E7:path E6:path')) }), null)
  const history = Array(4).fill(state.farm.history.at(-1))
  assert.equal(layoutTurns(state.board, { ...state, farm: { history } }), null)
})
