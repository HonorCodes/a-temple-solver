import test from 'node:test'
import assert from 'node:assert/strict'
import { adj, atziriDoor, eligible, options, paths, place, playMoves, possibleDraws, reachable, start, tile } from './engine.mjs'
import { bossRoute, companions, doorsNeed } from './rush.mjs'
import { newEncounter, planEncounter } from './encounters.mjs'
import { initial, planTurn, restore, roomMedallions } from './state.mjs'
import { understand } from './capture-story.mjs'
import { advise } from './visits.mjs'

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
function temple(layout) {
  const board = start()
  for (const entry of layout.trim().split(/\s+/)) {
    const [cells, id, mark] = entry.split(':')
    const [first, last = first] = cells.split('-').map(at)
    for (let i = first; i <= last; i += 9) board[i] = { ...tile(id), ...(mark ? { along: true } : {}) }
  }
  return board
}
const hand = (...ids) => ids.map((id) => (typeof id === 'number' ? tile('path', 1, id) : tile(id)))
const rush = (board, cards, more) => ({ ...initial(), rush: true, phase: 'review', turn: 5, board, hand: cards, ...more })
const connected = (board, ...cells) => cells.map((cell) => reachable(board).has(at(cell)))
const fights = (board, access) => connected(board, access, 'E1').every(Boolean) && !doorsNeed(board)
const road = 'E3-E8:path C3:access A7:architect'

test('a marked room waits with Royal Access until one turn connects them all', () => {
  const board = temple(road + ' G4:augments:along')
  const { board: held } = planTurn(rush(board, hand('smithy', 'golem', 'garrison')))
  assert.deepEqual(connected(held, 'C3', 'G4', 'E1'), [false, false, true])
  const { board: ready } = planTurn(rush(board, hand('smithy', 'golem', 'garrison', 'commander')))
  assert.ok(fights(ready, 'C3'))
  assert.deepEqual(connected(ready, 'G4'), [true])
  assert.deepEqual(ready[at('G4')], board[at('G4')])
})

test('Forest comes along with a spare card and never holds up the fight', () => {
  const board = temple(road + ' G4:Forest')
  const { board: now } = planTurn(rush(board, hand('smithy', 'golem', 'garrison')))
  assert.ok(fights(now, 'C3'))
  assert.deepEqual(connected(now, 'G4'), [false])
  const { board: both } = planTurn(rush(board, hand('smithy', 'golem', 'garrison', 'commander')))
  assert.ok(fights(both, 'C3'))
  assert.deepEqual(connected(both, 'G4'), [true])
})

test('of several marks the two closest are waited for, the others only come along for free', () => {
  const spread = temple(road + ' G4:augments:along B6:extraction:along G7:tablets:along')
  assert.deepEqual(companions(spread), { along: ['G4', 'G7'].map(at), apart: [at('B6')] })
  const board = temple(road + ' G4:augments:along G7:tablets:along C6:extraction:along D7:generator D5:generator')
  const { along, apart } = companions(board)
  assert.deepEqual([along.length, apart.length], [2, 1])
  const cards = hand('smithy', 'golem', 'garrison', 'commander', 'armoury', 15)
  const all = planTurn(rush(board, cards)).board
  assert.ok(fights(all, 'C3'))
  assert.deepEqual(connected(all, 'G4', 'G7', 'C6'), [true, true, true])
  const two = planTurn(rush(board, cards.slice(0, 5))).board
  assert.ok(fights(two, 'C3'))
  assert.deepEqual([...along, ...apart].map((i) => reachable(two).has(i)), [true, true, false])
})

test('a turn that can’t finish yet still builds the short way to Atziri’s door', () => {
  const board = temple(road + ' G4:augments:along B6:extraction:along')
  const plan = planTurn(rush(board, hand('smithy', 'golem', 'garrison', 'commander', 'armoury')))
  assert.deepEqual(plan.moves.filter((m) => !m.side).map((m) => m.i), [at('E2'), at('E1')])
  assert.deepEqual(connected(plan.board, 'C3', 'G4', 'B6'), [false, false, false])
})

test('the road to the Architect goes around a waiting room, but Forest doesn’t cost extra tiles', () => {
  const cards = hand('smithy', 'golem', 'garrison', 15, 15)
  for (const cell of ['C4', 'B3', 'D1']) {
    const { board } = planTurn(rush(temple(`E3-E8:path C2:architect ${cell}:Forest`), cards))
    assert.deepEqual(connected(board, 'C2', cell), [true, false], cell)
  }
  const past = (room) => planTurn(rush(temple(`E6-E8:path E3:architect ${room}`), hand(15, 15))).board
  assert.deepEqual(connected(past('F5:Forest'), 'E3', 'F5'), [true, true])
  assert.deepEqual(connected(past('F5:Forest:along'), 'E3', 'F5'), [false, false])
})

test('spare Paths toward Atziri’s door keep away from a waiting room too', () => {
  for (const cell of ['D3', 'F3', 'E2']) {
    const { board, moves } = planTurn(rush(temple(`E5-E8:path D5:architect ${cell}:Forest`), hand(15, 15, 15)))
    assert.ok(moves.length > 0)
    assert.deepEqual(connected(board, 'D5', cell), [true, false], cell)
  }
})

test('the red card never takes the way to a marked room', () => {
  const layout = 'E3-E8:path C3:access A7:architect D8:sacrifice F6:path'
  const cut = (room) => planTurn({ ...rush(temple(layout + room), []), sacrifice: true }).sacrifice?.i
  assert.equal(cut(''), at('F6'))
  assert.notEqual(cut(' H6:augments:along'), at('F6'))
})

test('Royal Access that is already connected can’t wait for a marked room', () => {
  const board = temple('E3-E8:path D3:access A7:architect G4:augments:along')
  const { board: now } = planTurn(rush(board, hand('smithy', 'golem')))
  assert.ok(fights(now, 'D3'))
  assert.deepEqual(connected(now, 'G4'), [false])
  const { board: both } = planTurn(rush(board, hand('smithy', 'golem', 'garrison')))
  assert.ok(fights(both, 'D3'))
  assert.deepEqual(connected(both, 'G4'), [true])
})

test('Forest stays apart when Atziri’s doors would stay locked', () => {
  const board = temple('E3-E8:path D3:access A7:architect G4:Forest')
  const { board: locked } = planTurn(rush(board, hand(15, 15, 15)))
  assert.ok(doorsNeed(locked) > 0)
  assert.deepEqual(connected(locked, 'G4'), [false])
  const { board: open } = planTurn(rush(board, hand(15, 15, 'smithy')))
  assert.ok(fights(open, 'D3'))
  assert.deepEqual(connected(open, 'G4'), [true])
})

test('every route is worked out for its own board, not for one that looks alike', () => {
  const past = (tiles, change = (c) => c) => {
    const board = temple(tiles)
    board[at('E7')] = change(board[at('E7')])
    return bossRoute(board).steps
  }
  const rebuilt = (c) => ({ ...c, converted: true })
  for (let round = 0; round < 2; round++) {
    assert.equal(past('E7-E8:path E5:architect'), 1)
    assert.equal(past('E7-E8:path E5:architect', rebuilt), 2)
    assert.equal(past('E8:path E7:smithy E5:architect'), 2)
    assert.ok(past('E8:path E7:vault E5:architect') > 2)
    assert.equal(past('E8:path E7:smithy E6:golem E4:architect'), 2)
    assert.ok(past('E8:path E7:smithy E6:synth E4:architect') > 2)
  }
})

test('two marked rooms can share a way through empty tiles', () => {
  const board = temple('E2-E8:path C3:access A7:architect H4:augments:along H6:tablets:along')
  const { gaps, steps } = bossRoute(board)
  assert.deepEqual(new Set(gaps), new Set(['D3', 'E1', 'F5', 'G5', 'H5'].map(at)))
  assert.equal(steps, 5)
})

test('only Rush cares about the mark', () => {
  const cards = hand('smithy', 'golem', 'garrison', 'commander', 15)
  const boards = [' G4:augments', ' G4:augments:along'].map((room) => temple(road + room))
  for (const mode of [{ atlasReady: true }, { smithies: true }, { atlasReady: true, snake: false }]) {
    const [plain, marked] = boards.map((board) => planTurn({ ...rush(board, cards), rush: false, ...mode }))
    assert.deepEqual(marked.moves, plain.moves)
  }
})

function random(seed) {
  let s = seed * 7919 + 91
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  for (let n = 0; n < 9; n++) next()
  return { next, pick: (list) => list[Math.floor(next() * list.length)] }
}

function grown(board, cards, pick) {
  for (const card of cards) {
    const active = reachable(board)
    const spots = [...options(board, active)].filter(([i, near]) => i !== atziriDoor && eligible(board, i, card, near, active))
    if (spots.length) board = place(board, pick(spots)[0], card)
  }
  return board
}

test('no turn connects a waiting room without the fight, or fights without the marked room', () => {
  const rooms = possibleDraws.map((c) => c.id).filter((id) => !['path', 'sacrifice'].includes(id))
  const count = { fights: 0, waits: 0, forest: 0 }
  for (let seed = 0; seed < 30; seed++) {
    const { next, pick } = random(seed)
    const card = () => (next() < 1 / 3 ? tile('path', 1, pick(paths)) : tile(pick(rooms)))
    const cards = (n) => Array.from({ length: n }, card)
    let board = grown(temple('E4-E8:path'), cards(5), pick)
    const near = (i) => adj[i].some((j) => reachable(board).has(j))
    const free = board.flatMap((c, i) => (!c && i > 8 && i < 63 && !near(i) ? [i] : []))
    const drop = (room) => (board = board.with(free.splice(Math.floor(next() * free.length), 1)[0], room))
    drop(tile('architect'))
    if (seed % 5) drop(tile('access'))
    drop(seed % 2 ? { ...tile(pick(['augments', 'Forest', 'reward'])), along: true } : tile('Forest'))
    const state = rush(board, cards(6), { inventory: seed % 3 ? [] : ['add:garrison', 'reroll'] })
    const plan = planTurn(state)
    const after = reachable(plan.board)
    const has = (id) => after.has(plan.board.findIndex((c) => c?.id === id))
    const fight = has('access') && after.has(atziriDoor) && !doorsNeed(plan.board)
    const { along, apart } = companions(board)
    const built = playMoves(state, plan.cards, plan.moves)
    assert.deepEqual(built.map((c) => c?.id), plan.board.map((c) => c?.id), 'seed ' + seed)
    assert.ok(fight || !has('access'), 'seed ' + seed)
    for (const i of [...along, ...apart]) assert.ok(fight || !after.has(i), 'seed ' + seed)
    for (const i of along) assert.equal(after.has(i), fight, 'seed ' + seed)
    count.fights += fight
    count.waits += !fight && along.length
    count.forest += fight && !along.length && has('Forest')
  }
  assert.ok(count.fights > 6 && count.waits > 3 && count.forest > 2, JSON.stringify(count))
})

function fewestTiles(board, goals, most) {
  const isWall = (i) => board[i] && board[i].id !== 'path'
  const spread = (tiles) => {
    const all = new Set(tiles)
    for (const i of all) for (const j of adj[i]) if (board[j]) all.add(j)
    return all
  }
  let level = [spread([at('E9')])]
  for (let n = 0; n <= most; n++) {
    if (level.some((tiles) => goals.every((i) => tiles.has(i)))) return n
    const next = new Map()
    for (const tiles of level)
      for (const i of [...tiles].filter((j) => !isWall(j)))
        for (const j of adj[i])
          if (!tiles.has(j)) {
            const more = spread([...tiles, j])
            next.set([...more].sort((a, b) => a - b).join(), more)
          }
    level = [...next.values()]
  }
  return null
}

test('the route to all rooms needs as few tiles as an exhaustive search finds', () => {
  let compared = 0
  for (let seed = 0; seed < 50; seed++) {
    const { next, pick } = random(seed + 500)
    const board = temple('E2-E8:path')
    for (let n = 0; n < 5; n++) board[pick(['D2', 'F2', 'D3', 'F3', 'D4', 'F4', 'D5', 'F5', 'D6', 'F6'].map(at))] = tile('path')
    const active = reachable(board)
    const free = board.flatMap((c, i) => (c || i === atziriDoor || i > 62 || adj[i].some((j) => active.has(j)) ? [] : [i]))
    const drop = (room) => {
      const [i] = free.splice(Math.floor(next() * free.length), 1)
      board[i] = room
      return i
    }
    const access = drop(tile('access'))
    const along = [drop(tile('augments'))]
    if (seed % 2) along.push(drop(tile('tablets')))
    const fewest = fewestTiles(board, [access, atziriDoor, ...along], 3)
    if (fewest === null) continue
    const { gaps, steps } = bossRoute(board, { along })
    assert.deepEqual([gaps.length, steps], [fewest, fewest], 'seed ' + seed)
    compared++
  }
  assert.ok(compared > 7, String(compared))
})

const offer = (cells, ...ids) => ({
  ...newEncounter('console', false),
  secrets: true,
  cards: ids.map((id) => ({ id })),
  tiles: cells.split(' ').map(at),
  review: true,
})
const rewards = (layout, encounter) => {
  const { moves } = planEncounter({ ...initial(), rush: true, board: temple(layout), hand: [], encounter })
  return Object.fromEntries(moves.filter((m) => !m.optional).map(({ card, i }) => [card.id, i]))
}

test('the console puts Forest close to the road but never beside it', () => {
  const boss = 'E4-E8:path D4:smithy E3:architect'
  assert.deepEqual(rewards(boss, offer('E1 G6 A9', 'access', 'Forest', 'tablets')), { access: at('E1'), Forest: at('G6') })
  assert.deepEqual(rewards(boss, offer('E1 F6 G7', 'access', 'Forest')), { access: at('E1'), Forest: at('G7') })
  assert.deepEqual(rewards(boss, offer('E1 F6 D8', 'access', 'Forest')), { access: at('E1') })
  assert.deepEqual(rewards(boss, offer('E1 A9 I5', 'access', 'Forest')), { access: at('E1'), Forest: at('A9') })
  assert.deepEqual(rewards(boss, offer('F6 G7 A9', 'Forest', 'tablets')), { Forest: at('G7') })
  assert.deepEqual(rewards(boss, offer('E1 F6', 'Forest')), {})
  assert.deepEqual(rewards(boss + ' G4:Forest', offer('E1 G7', 'access', 'Forest')), { access: at('E1') })
})

test('a Forest the road can stay away from beats one it will pass', () => {
  const boss = 'E7-E8:path D8:smithy E6:architect'
  assert.deepEqual(rewards(boss, offer('E1 D5 G7', 'access', 'Forest')), { access: at('E1'), Forest: at('G7') })
  assert.deepEqual(rewards(boss, offer('E1 D5', 'access', 'Forest')), { access: at('E1'), Forest: at('D5') })
})

test('no reward connects a waiting room before the fight is next', () => {
  const boss = 'E4-E8:path D4:smithy E3:architect'
  assert.deepEqual(rewards(boss, offer('E1 F6 G6', 'access', 'Forest', 'reward')), { access: at('E1'), Forest: at('G6') })
  assert.deepEqual(rewards(boss + ' G6:augments:along', offer('E1 F6', 'access', 'reward')), { access: at('E1') })
  assert.deepEqual(rewards(boss + ' G6:augments', offer('E1 F6', 'access', 'reward')), { access: at('E1'), reward: at('F6') })
  assert.deepEqual(rewards(boss, offer('E1 E3', 'access', 'Forest')), { access: at('E1') })
  const done = 'E1-E8:path D4:smithy D7:golem F4:architect'
  assert.deepEqual(rewards(done, offer('D2 F6', 'access', 'Forest')), { access: at('D2'), Forest: at('F6') })
  assert.deepEqual(rewards(done, offer('D2 G7 F6', 'access', 'Forest')), { access: at('D2'), Forest: at('F6') })
  const encounter = offer('E1 F6 G6', 'access', 'Forest', 'tablets')
  const { optional } = planEncounter({ ...initial(), rush: true, board: temple(boss), hand: [], encounter })
  assert.deepEqual(optional.map(({ card, i, replaces }) => [card.id, i, replaces]), [['tablets', at('G6'), 'Forest']])
})

test('no reward opens Royal Access while a marked room still waits', () => {
  const open = 'E1-E8:path D7:golem D4:architect'
  assert.deepEqual(rewards(open + ' C3:access G4:augments', offer('D3', 'reward')), { reward: at('D3') })
  assert.deepEqual(rewards(open + ' C3:access G4:augments:along', offer('D3', 'reward')), {})
  assert.deepEqual(rewards(open + ' C3:access G4:augments:along', offer('D3', 'Forest')), {})
  assert.deepEqual(rewards(open + ' G4:augments:along', offer('D3 C3', 'access')), { access: at('C3') })
  assert.deepEqual(rewards(open + ' G4:augments:along', offer('D3', 'access')), { access: at('D3') })
  const encounter = offer('D3', 'tablets')
  const { optional } = planEncounter({ ...initial(), rush: true, board: temple(open + ' C3:access G4:augments:along'), hand: [], encounter })
  assert.deepEqual(optional, [])
})

test('a Forest that already touches the road doesn’t block Royal Access', () => {
  const encounter = { ...offer('C3 F6', 'access', 'Forest'), placed: [{ i: at('F6'), id: 'Forest' }] }
  const { moves, noSafeSlot } = planEncounter({ ...initial(), rush: true, board: temple('E1-E8:path D7:golem D4:architect'), hand: [], encounter })
  assert.deepEqual([moves.map(({ card, i }) => [card.id, i]), !!noSafeSlot], [[['access', at('C3')]], false])
})

test('an optional Forest needs a tile of its own', () => {
  const encounter = offer('F6', 'reward', 'Forest')
  const { optional } = planEncounter({ ...initial(), rush: true, board: temple('E4-E8:path D4:smithy E3:architect'), hand: [], encounter })
  assert.deepEqual(optional.map(({ card, i }) => [card.id, i]), [['reward', at('F6')]])
})

test('a room that only Royal Access leads to is named for the fight', () => {
  const told = (room) => {
    const state = rush(temple('E1-E8:path D3:access D8:smithy F8:golem ' + room), [])
    const { boss, rooms, behind } = advise(state, planTurn(state))
    return { boss, behind, walked: rooms.map(({ i }) => i) }
  }
  const beyond = told('C3:gems:along')
  assert.deepEqual([beyond.boss, beyond.behind, beyond.walked.includes(at('C3'))], ['atziri', [at('C3')], false])
  const beside = told('F4:gems:along')
  assert.deepEqual([beside.behind, beside.walked.includes(at('F4'))], [[], true])
})

test('Hayoxi leaves the rooms alone that go along to Atziri', () => {
  const targets = (layout, rush) => {
    const board = temple(layout)
    const state = { ...initial(), rush, board, inventory: ['reward', 'reward'] }
    return roomMedallions(state, { board }).filter((a) => a.item === 'reward').map((a) => a.i)
  }
  const fight = 'E1-E8:path D3:access D8:smithy'
  assert.deepEqual(targets(fight + ' F4:Forest F6:tablets', true), [at('F6')])
  assert.deepEqual(targets(fight + ' F4:augments:along', true), [])
  assert.deepEqual(targets(fight + ' F4:Forest', false), [at('F4')])
  assert.deepEqual(targets('E4-E8:path F4:Forest', true), [at('F4')])
})

test('the mark stays through saves and screenshots until the room is gone', () => {
  const board = temple(road + ' G4:augments:along')
  const state = rush(board, hand('smithy', 'golem', 'garrison'))
  const saved = restore(JSON.stringify(state))
  assert.equal(saved.board[at('G4')].along, true)
  const broken = temple(road)
  broken[at('C3')] = { ...tile('access'), along: true }
  broken[at('E5')] = { ...broken[at('E5')], along: true }
  assert.ok(restore(JSON.stringify(rush(broken, []))).board.every((c) => !c?.along))
  const plan = planTurn(saved)
  const photo = (cells, cards) => ({
    board: Object.fromEntries(cells.map((c, i) => [i, c && { id: c.id, t: c.t, mask: c.mask }])),
    hand: cards,
    inventory: [],
    lit: [],
  })
  const next = understand(saved, plan, photo(plan.board, hand('synth', 'surgeon', 'vault', 'golem', 15, 5))).next
  assert.equal(next.turn, 6)
  assert.equal(next.board[at('G4')].along, true)
  const lost = understand(saved, plan, photo(plan.board.with(at('G4'), null), hand('synth', 'surgeon', 'vault', 'golem', 15, 5))).next
  assert.equal(lost.board[at('G4')], null)
})
