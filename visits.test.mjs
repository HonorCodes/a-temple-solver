import test from 'node:test'
import assert from 'node:assert/strict'
import { coord, eligible, options, place, reachable, start, tile } from './engine.mjs'
import { offered, restricted, rooms } from './rooms.mjs'
import { doorsNeed } from './rush.mjs'
import { beginRun, initial, planTurn, runLayout, skipFight } from './state.mjs'
import { blank, encodeLayout } from './target.mjs'
import { advise, clearAdvice, clearsEverything, finishTurn, leaveAlone, lootRooms } from './visits.mjs'

const tooHard = { waystones: { active: 0, limit: 0, remaining: 10 } }
function roomsToRun(...turn) {
  const { boss, rooms } = advise(...turn)
  return rooms && { boss, rooms }
}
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
const modes = {
  full: { atlasReady: true },
  loose: { atlasReady: true, snake: false },
  smithies: { atlasReady: true, smithies: true },
  rush: { rush: true },
}
function run(layout, patch, mode = 'full') {
  const board = temple(layout)
  const state = { ...initial(), ...modes[mode], phase: 'review', board, ...patch }
  return roomsToRun(state, { board, spend: [] })
}
const cells = (rooms) => rooms.map(({ i }) => coord(i)).join(' ')
const named = (list) => cells(list.rooms.filter(({ small }) => !small))
const reason = (list, cell) => list.rooms.find(({ i }) => i === at(cell)).reason
const cleared = (list) => cells(list.rooms)
const own =
  'A1:armoury:2 B1:garrison:4 C1:commander:3 D1:garrison:2 E1:commander:2 F1:garrison:3 G1:commander A2:alchemy:2 ' +
  'E2-E8:path A3:thaumaturge A4:path G4:architect A5:thaumaturge B5:alchemy:2 C5:sacrifice D5:generator:2 ' +
  'F5:golem:2 G5:smithy:2 I3:uniques I5:reward G7:armoury D8:synth F8:spymaster G8:legion:4'

const growing = own.replace(/:[234]\b/g, ':1').replace('G8:legion:1', 'G8:legion:4')

test('a temple in the making names three rooms close to its road instead of all nineteen', () => {
  const bag = { inventory: ['add:golem', 'add:synth', 'add:generator', 'add:golem'] }
  const list = run(growing, bag)
  assert.equal(named(list), 'F8 G8 F5')
  assert.equal(named(run(growing, bag, 'loose')), 'F8 G8 F5')
  assert.equal(cleared(list), 'F8 G8 F5')
  assert.equal(list.boss, undefined)
  assert.equal(reason(list, 'F8'), 'Can drop Quipolatl or Uromoti.')
  for (const name of ['Zantipi', 'Uromoti']) assert.ok(reason(list, 'G8').includes(name), name)
})

test('only rooms that can drop a medallion are worth a short run', () => {
  const never = ['garrison', 'armoury', 'generator', 'synth', 'corruption', 'vault']
  for (const id of never) assert.equal(named(run('E8:path E7:path D8:' + id)), '', id)
  assert.equal(named(run('E8:path E7:path D8:transcendent:2')), '')
  const drops = ['commander', 'smithy', 'spymaster', 'surgeon', 'alchemy', 'thaumaturge', 'golem', 'sacrifice']
  for (const id of drops) assert.equal(named(run('E8:path E7:path D8:' + id)), 'D8', id)
  assert.equal(named(run('E8:path E7:path D8:legion:2')), 'D8')
})

test('the reason says which medallions the room can drop at its tier', () => {
  assert.equal(reason(run('E8:path D8:golem:2'), 'D8'), 'Can drop Quipolatl or Uromoti.')
  assert.equal(reason(run('E8:path D8:golem:3'), 'D8'), 'Can drop Quipolatl, Uromoti or Puhuarte.')
  assert.equal(reason(run('E8:path D8:spymaster:3'), 'D8'), 'Can drop Uromoti or Puhuarte.')
  assert.equal(reason(run('E8:path D8:commander:3'), 'D8'), 'Can drop Zantipi or Uromoti.')
  assert.equal(reason(run('E8:path D8:commander:3', tooHard), 'D8'), 'Can drop Uromoti.')
  assert.doesNotMatch(reason(run('E8:path D8:commander:2'), 'D8'), /Zantipi/)
})

test('a room on the way has to be cleared too and counts', () => {
  const list = run('E8:path E7:path D8:garrison C8:commander:3')
  assert.equal(named(list), 'C8')
  assert.equal(cleared(list), 'D8 C8')
  assert.equal(reason(list, 'D8'), 'Garrison. It’s on the way.')
  assert.equal(named(run('E8:path D8:garrison C8:armoury B8:garrison A8:commander:3')), '')
  const pair = run('E8:path E7:path F8:garrison G8:armoury H8:smithy D7:golem')
  assert.equal(named(pair), 'D7')
  assert.equal(cleared(pair), 'D7')
})

test('close rooms win over far ones, and a better chance wins over a weaker one', () => {
  const road = 'E2-E8:path '
  assert.equal(named(run(road + 'D8:golem F7:commander D6:surgeon D2:commander')), 'D8 F7 D6')
  assert.equal(named(run(road + 'D7:alchemy F7:alchemy D6:alchemy F6:golem D5:golem F5:golem')), 'F6 F5 D5')
  assert.match(named(run(road + 'D7:golem F7:golem D6:golem F6:golem:3')), /F6/)
  assert.equal(named(run(road + 'D8:golem F8:golem D7:golem D2:legion:3', tooHard)), 'F8 D8 D7')
  assert.equal(named(run(road + 'D2:golem')), 'D2')
})

test('of two ways to a room the list takes the one with fewer rooms to clear', () => {
  assert.equal(cleared(run('E8:path E7:path D7:garrison C7:reward D8:path C8:path')), 'C7')
})

test('with one slot left, rooms that only drop what is not worth it stay off the list', () => {
  const layout = 'F2:architect F7:generator D8:armoury E8:path F8:path G8:synth:3 C9:commander D9:garrison:3 F9:commander G9:surgeon:3'
  const board = temple(layout).with(at('F8'), tile('path', 1, 9))
  const listed = (inventory) =>
    advise({ ...initial(), ...modes.full, phase: 'review', board, inventory }, { board, spend: [] }).rooms.map(({ i }) => coord(i))
  assert.ok(listed([]).includes('G9'))
  assert.deepEqual(listed(['waystone', 'reward', 'reroll', 'add:commander', 'reward']), ['F9', 'D9', 'C9'])
})

test('drops nobody needs are no reason to clear a room, and no reason names them', () => {
  const layout = blank()
  layout[at('E8')] = 'path'
  layout[at('D8')] = 'golem'
  layout[at('F8')] = 'sacrifice'
  const done = { custom: true, layout: encodeLayout(layout) }
  assert.equal(reason(run('E8:path D8:golem', done), 'D8'), 'Can drop Quipolatl.')
  const spare = ['upgrade', 'upgrade', 'reroll', 'reroll']
  for (const tier of [1, 3]) assert.equal(cleared(run('E8:path D8:golem:' + tier, { ...done, inventory: spare })), '')
  assert.equal(reason(run('E8:path D8:legion:3', tooHard), 'D8'), 'Can drop Uromoti.')
})

test('the rooms come in walking order, short detours first and the longest way last', () => {
  assert.equal(cleared(run('E6-E8:path F6:golem D8:garrison C8:commander:3')), 'D8 C8 F6')
  assert.equal(named(run('E5-E8:path D5:golem F8:spymaster G8:legion:3')), 'F8 G8 D5')
  const far = 'E8:synth E7:path E6:armoury D6:path C6:garrison B6:path A6:path A5:smithy:3 D9:golem C9:smithy:4'
  assert.equal(cleared(run(far, {}, 'smithies')), 'D9 C9 E8 E6 C6 A5')
})

test('a boss run ends at his door', () => {
  const road = run('E8:path E7:golem E6:path E5:commander D5:architect D8:garrison C8:garrison F8:armoury G8:garrison', {}, 'rush')
  assert.equal(cleared(road).split(' ').at(-1), 'E5')
  assert.equal(cleared(run('E8:path E7:garrison E6:architect D8:golem C8:smithy B8:golem A8:smithy', {}, 'rush')), 'D8 C8 E7')
})

test('a full bag makes medallion rooms worthless until a spare one is in it', () => {
  const layout = 'E8:path E7:path D8:golem F8:commander'
  const useful = ['garrison', 'commander', 'armoury', 'alchemy', 'thaumaturge', 'corruption'].map((id) => 'add:' + id)
  assert.equal(named(run(layout, { inventory: useful })), '')
  assert.equal(named(run(layout, { inventory: useful.slice(1) })), 'F8 D8')
  assert.equal(named(run(layout, { inventory: [...useful.slice(1), 'extra'] })), 'F8 D8')
})

test('a tier III Alchemy Lab is only on the list when there is no other way, and then with a warning', () => {
  assert.equal(named(run('E8:path E7:path D8:alchemy:2')), 'D8')
  assert.equal(named(run('E8:path E7:path D8:alchemy:3')), '')
  assert.equal(cleared(run('E8:path E7:path D8:alchemy:3 C8:path B8:commander:3 F8:golem')), 'F8')
  assert.equal(cleared(run('E8:path E7:path D8:alchemy:3 C8:reward D7:garrison C7:armoury')), 'D7 C7 C8')
  assert.equal(cleared(run('E4-E8:path D4:architect D8:alchemy:3 F5:garrison', {}, 'rush')), 'F5')
  const list = run('E8:path E7:path D8:alchemy:3 D7:reward', {})
  assert.equal(cleared(list), 'D7')
  for (const road of ['E8:alchemy:3 E7:path D7:reward F7:garrison', 'E8:alchemy:3 E7:path E6:garrison D6:architect'])
    assert.equal(reason(run(road, {}, 'rush'), 'E8'), 'Alchemy Lab. Running it can cost you the Lab.', road)
  assert.equal(cleared(run('E8:path E7:path D8:alchemy:3 C8:reward E6:garrison E5:architect', {}, 'rush')), 'D8 C8 E6')
})

test('a Spymaster that another one can kill has nothing to drop', () => {
  assert.equal(named(run('E8:path E7:path D8:spymaster')), 'D8')
  assert.equal(named(run('E8:path E7:path D8:spymaster F8:spymaster')), '')
  assert.equal(named(run('E8:path E7:path D8:spymaster F8:spymaster D7:golem')), 'D7')
})

test('reward rooms and tier III Smithies are always on the list', () => {
  const list = run('E6-E8:path D8:reward F8:smithy:3 D7:golem F7:garrison D6:commander')
  assert.equal(named(list), 'F8 D8 D7')
  assert.match(reason(list, 'D8'), /disappear/)
  assert.equal(reason(list, 'F8'), 'Take the Vaal Infuser to sell.')
  assert.match(reason(run('E8:path F8:smithy:4'), 'F8'), /kill the boss/)
  const many = run('E6-E8:path D8:reward F8:gems D7:uniques F7:reward D6:commander')
  assert.equal(named(many).split(' ').sort().join(' '), 'D7 D8 F7 F8')
})

test('Rush only names rooms that open a boss door or hold loot', () => {
  assert.equal(cleared(run('E7-E8:path D8:golem F8:commander C2:architect', {}, 'rush')), '')
  assert.equal(cleared(run('E7-E8:path D8:golem F8:reward C2:architect', {}, 'rush')), 'F8')
  assert.equal(cleared(run('E7-E8:path D8:smithy:3 F8:garrison C2:architect', {}, 'rush')), '')
  const list = run('E5-E8:path E4:garrison D4:architect D8:golem F7:commander F5:armoury D6:garrison', {}, 'rush')
  assert.equal(list.boss, 'architect')
  assert.deepEqual(cleared(list).split(' ').sort(), ['D8', 'E4', 'F7'])
  assert.equal(cleared(list).split(' ').at(-1), 'E4')
  assert.equal(reason(list, 'D8'), 'Golem Works. It counts for the door.')
})

const countsForDoors = (board) =>
  [...reachable(board)].filter((i) => board[i].id !== 'path').length + Number(reachable(board).has(at('E1')))

test('a boss run names exactly what his door needs, all of it in front of the door', () => {
  const cases = [
    ['E5-E8:path D5:architect D8:golem F8:garrison D7:garrison F7:commander F6:smithy', 'rush', 'architect', 3],
    ['E2-E8:path E1:garrison F1:access D8:golem F8:garrison D7:garrison F7:commander', 'rush', 'atziri', 3],
    ['E7-E8:path D7:garrison C7:commander B7:garrison A7:architect F8:golem F7:smithy G8:generator', 'loose', 'architect', 3],
  ]
  for (const [layout, mode, boss, need] of cases) {
    const board = temple(layout)
    const list = run(layout, { atlasReady: false }, mode)
    assert.equal(list.boss, boss, layout)
    assert.equal(list.rooms.length, need, layout)
    assert.equal(Math.floor(countsForDoors(board) / 2), need, layout)
    const walked = temple(layout).map((c, i) =>
      c && (['access', 'architect'].includes(c.id) || (c.id !== 'path' && !list.rooms.some((r) => r.i === i))) ? null : c,
    )
    for (const { i } of list.rooms) assert.ok(reachable(walked).has(i), layout + ' ' + coord(i))
  }
})

test('a boss behind a door that cannot open this run is no reason to clear rooms', () => {
  const rush = run('E8:path E7:architect E6:path D6:garrison F6:commander E5:garrison D8:golem', {}, 'rush')
  assert.ok(doorsNeed(temple('E8:path E7:architect E6:path D6:garrison F6:commander E5:garrison D8:golem')) > 0)
  assert.deepEqual([rush.boss, rush.rooms], [undefined, []])
  const farm = run('E8:path E7:architect E6:path D6:garrison F6:commander E5:garrison D8:golem', { atlasReady: false }, 'loose')
  assert.deepEqual([farm.boss, named(farm)], [undefined, 'D8'])
  const queen = 'E2-E8:path E1:garrison D8:access C8:garrison B8:commander A8:garrison B7:garrison'
  assert.ok(doorsNeed(temple(queen)) > 0)
  assert.equal(run(queen, {}, 'rush'), null)
})

test('the way to the Architect counts, even with a Royal Access waiting elsewhere', () => {
  const layout = blank()
  for (const [cell, id] of [['E8', 'path'], ['D8', 'garrison'], ['B2', 'architect']]) layout[at(cell)] = id
  for (const cell of ['E5', 'E4', 'E3', 'D3', 'C3']) layout[at(cell)] = 'garrison'
  const custom = { custom: true, layout: encodeLayout(layout) }
  for (const spare of ['', ' A1:access']) {
    const list = run('E8:path E7:path E6:garrison E5:architect D8:garrison F8:commander' + spare, custom)
    assert.equal(list.boss, 'architect')
    assert.equal(cleared(list), 'F8 E6', spare)
  }
})

test('a Smithy behind Royal Access is still on the list when Atziri is not the goal', () => {
  const farm = 'E2-E8:path E1:garrison D8:access C8:smithy:3 F8:smithy:4 F7:golem:3 F6:smithy:4 D6:smithy:4 D5:golem D4:commander'
  const list = run(farm, {}, 'smithies')
  assert.equal(list.boss, undefined)
  assert.ok(cleared(list).includes('D8 C8'), cleared(list))
  assert.equal(reason(list, 'D8'), 'Royal Access Chamber. It’s on the way.')
})

test('the door never asks for more rooms than it needs', () => {
  const pairs = 'E7-E8:path E6:architect D8:garrison C8:commander:3 F8:garrison G8:commander:3 D7:armoury'
  assert.equal(run(pairs, {}, 'rush').rooms.length, 3)
})

test('nothing is named for a road of Paths that needs no room', () => {
  const list = run('E4-E8:path D4:architect', {}, 'rush')
  assert.equal(list.boss, 'architect')
  assert.deepEqual(list.rooms, [])
})

test('a boss the player should skip opens no list of door rooms', () => {
  const layout = growing.replace('A4:path', '').replace('D8:synth', 'D8:garrison')
  const board = temple(layout)
  const state = { ...initial(), ...modes.full, board }
  assert.equal(beginRun(board, state).step, 'architect')
  assert.ok(skipFight(board, state, 'architect'))
  const list = run(layout)
  assert.equal(list.boss, undefined)
  assert.equal(list.rooms.length, 3)
})

const beside = ['D', 'F'].flatMap((column) => [2, 3, 4, 5, 6, 7, 8].map((row) => column + row))
const further = ['C', 'G'].flatMap((column) => [6, 7, 8].map((row) => column + row))
const withRooms = (n) =>
  ['E2-E8:path', ...beside.map((cell) => cell + ':golem'), ...further.map((cell) => cell + ':smithy')].slice(0, n + 1).join(' ')
test('the same nineteen rooms can pay for a full clear after upgrades', () => {
  for (const mode of ['full', 'loose']) {
    assert.equal(run(growing, {}, mode).rooms.length, 3)
    assert.equal(run(own, {}, mode), null)
    assert.equal(run(withRooms(20), {}, mode).rooms.length, 3, 'repeating one weak bonus is still a short run')
  }
  for (const mode of ['smithies', 'rush']) {
    assert.equal(clearsEverything({ ...initial(), ...modes[mode] }, temple(own)), false)
    assert.ok(run(own, {}, mode))
  }
})

const compact =
  'E3-E8:path D3:garrison:2 D4:commander D5:alchemy:2 D6:vault D7:garrison:2 D8:commander:2 ' +
  'F3:smithy:2 F4:golem:2 F5:legion:2 F6:garrison:2 F7:smithy:2 F8:alchemy:2'

test('longer walks can outweigh the same room bonuses', () => {
  const spread = compact.replaceAll('D', 'C').replaceAll('F', 'G') + ' D3-D8:path F3-F8:path'
  assert.equal(run(compact), null)
  assert.ok(run(spread).rooms.length)
  const state = { ...initial(), ...modes.full }
  assert.match(clearAdvice(state, temple(spread)).reason, /spread out/)
  assert.equal(run(compact + ' E1:path'), null, 'a dead end is not part of the walk')
})

test('a marginal full clear depends on whether the player can keep the drops', () => {
  const board = temple(compact)
  const inventory = Array(6).fill('reward')
  const state = { ...initial(), ...modes.full, inventory, kept: inventory, board }
  const plan = { board, spend: [] }
  const full = advise(state, plan)
  assert.equal(full.clearing.clear, false)
  assert.match(full.clearing.reason, /bag is full/)
  assert.deepEqual(full.discards, [])
  assert.ok(full.rooms)
  const space = advise({ ...state, kept: [] }, plan)
  assert.ok(space.discards.length)
  assert.equal(space.clearing.clear, true)
  assert.match(space.clearing.reason, /8 rooms can drop medallions/)
  assert.equal(space.rooms, null)
  const during = { ...state, kept: [], ...finishTurn({ ...state, kept: [] }, plan) }
  assert.deepEqual(advise(during, { ...plan, settled: true }).clearing, space.clearing)
})

test('a partial editor board never needs an inventory or an entrance to show progress', () => {
  for (const board of [start(), temple('D8:smithy E8:path').with(76, null), temple('E8:architect D8:reward')])
    assert.equal(clearAdvice({}, board).clear, false)
  assert.equal(clearAdvice({ atlasReady: true }, temple(compact)).clear, true)
})

test('a temple growing quickly can be worth a shorter run while it builds up', () => {
  const farm = (kept) => ({ history: Array(3).fill({ before: 10, sent: 15, kept }) })
  assert.equal(run(compact, { farm: farm(10) }), null)
  assert.ok(run(compact, { farm: farm(13) }).rooms.length)
  assert.equal(run(own, { farm: farm(13) }), null, 'good loot can still make it worth clearing')
})

test('bonuses across a gap or behind the Architect do not pay for a clear', () => {
  const state = { ...initial(), ...modes.full }
  for (const blocked of ['', 'E7:architect']) {
    const board = temple(compact.replace('E3-E8:path', 'E3-E6:path E8:path ' + blocked).replace('D8:commander:2', ''))
    assert.equal(clearsEverything(state, board), false)
  }
  assert.equal(clearsEverything(state, temple(compact + ' D9:access')), false, 'Royal Access is exposed')
})

test('a finished small custom layout takes priority over building bonuses', () => {
  const layout = blank()
  for (const cell of ['E8', 'E7']) layout[at(cell)] = 'path'
  for (const cell of ['D8', 'F8', 'D7', 'F7']) layout[at(cell)] = 'golem'
  layout[at('B2')] = 'architect'
  const custom = { custom: true, layout: encodeLayout(layout) }
  const small = 'E7-E8:path D7-D8:golem F7-F8:golem B2:architect'
  assert.equal(run(small, custom), null)
  assert.ok(run(small.replace('B2:architect', 'B3:architect'), custom))
  assert.ok(run(small.replace('F7-F8:golem', 'F7:golem F8:smithy'), custom))
  assert.ok(run(small), 'only while building that layout')
})

test('the list is gone once a boss is down', () => {
  const layout = 'E7-E8:path D8:golem F8:commander'
  const during = { ...beginRun(temple(layout), {}), step: 'update' }
  assert.equal(named(run(layout, { run: during })), 'F8 D8')
  assert.equal(run(layout, { run: { ...during, atziri: true } }), null)
  assert.equal(run(layout, { run: { ...during, architectDefeated: true } }), null)
})

test('Royal Access and biome rooms are no loot', () => {
  const { loot } = lootRooms(initial(), temple('E7-E8:path D8:access F8:Water F7:reward D7:smithy:2'))
  assert.deepEqual(loot.map(coord), ['F7'])
})

test('loot behind the Architect stays apart', () => {
  const board = temple('E7-E8:path D7:architect D6:reward F8:gems')
  const { loot, beyond } = lootRooms({ ...initial(), rush: true }, board)
  assert.deepEqual([loot.map(coord), beyond.map(coord)], [['F8'], ['D6']])
})

test('a full clear only frees bag space for medallions in front of a skipped Architect', () => {
  function check(cell) {
    const board = temple('E3-E8:path D3-D5:garrison:4 D6-D8:corruption:4 F3-F8:vault E2:architect ' + cell + ':golem:3')
    const state = { ...initial(), ...modes.loose, board, inventory: Array(6).fill('extra') }
    assert.ok(skipFight(board, state, 'architect'))
    const advice = advise(state, { board, spend: [] })
    assert.ok(advice.clearing.clear)
    return advice
  }
  const behind = check('E1')
  assert.deepEqual(behind.discards, [])
  assert.deepEqual(behind.wishes, [])
  const ahead = check('D9')
  assert.ok(ahead.discards.length)
  assert.ok(ahead.wishes.length)
})

test('the run screen names the same rooms as the turn before it', () => {
  for (const [layout, patch] of [
    [own.replace('A1:armoury:2 B1:garrison:4 C1:commander:3', ''), { hand: [tile('garrison'), tile('path', 1, 10)], inventory: ['add:golem'] }],
    ['E6-E8:path D8:golem F8:commander B2:architect', { hand: [tile('smithy'), tile('path', 1, 5)] }],
  ]) {
    const state = { ...initial(), ...modes.full, phase: 'review', skipReroll: true, board: temple(layout), ...patch }
    const plan = planTurn(state)
    const before = roomsToRun(state, plan)
    const during = { ...state, ...finishTurn(state, plan) }
    const { board } = runLayout(during)
    const settled = during.run.step === 'update'
    const after = roomsToRun(during, { board: settled ? board : during.board, spend: [], settled }, during.board)
    assert.equal(named(after), named(before))
    assert.ok(before.rooms.length)
  }
})

function random(seed) {
  let s = seed
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}
function grow(seed, size) {
  const r = random(seed * 7919 + 13)
  const pick = (list) => list[Math.floor(r() * list.length)]
  let board = start()
  board[pick([2, 3, 5, 12, 13, 21, 22, 23, 30, 32, 41])] = tile('architect')
  for (let n = 0; n < size * 3 && reachable(board).size < size; n++) {
    const id = pick(offered)
    const card = tile(id, 1, 15)
    const active = reachable(board)
    const spots = [...options(board, active)].filter(([i, near]) => i !== 4 && eligible(board, i, card, near, active))
    if (spots.length) board = place(board, pick(spots)[0], card, 4)
  }
  if (r() < 0.4) {
    const free = board.flatMap((c, i) => (!c && i !== 4 ? [i] : []))
    board[pick(free)] = tile(pick(restricted.filter((id) => id !== 'access')))
  }
  return board
}

test('every list can be walked, stays short and never leads into trouble', () => {
  let bosses = 0
  let lists = 0
  let whole = 0
  for (let seed = 0; seed < 240; seed++) {
    const board = grow(seed, 6 + (seed % 26))
    for (const mode of Object.keys(modes)) {
      const state = { ...initial(), ...modes[mode], phase: 'review', board }
      const list = roomsToRun(state, { board, spend: [] })
      const label = mode + ' ' + seed
      if (!list) {
        assert.ok(['full', 'loose'].includes(mode) && countsForDoors(board) > 0, label)
        whole++
        continue
      }
      const clear = list.rooms.map(({ i }) => i)
      assert.equal(new Set(clear).size, clear.length, label)
      const walked = board.map((c, i) =>
        c && c.id !== 'path' && !clear.includes(i) ? null : c?.id === 'architect' ? null : c,
      )
      const seen = []
      for (const i of clear) {
        seen.push(i)
        const so = walked.map((c, j) => (c && c.id !== 'path' && !seen.includes(j) ? null : c))
        assert.ok(reachable(so).has(i), label + ' order ' + coord(i))
      }
      const { loot } = lootRooms(state, board)
      for (const i of loot) assert.ok(clear.includes(i), label + ' loot ' + coord(i))
      if (list.boss) {
        bosses++
        assert.equal(doorsNeed(board), 0, label)
        const need = Math.floor(countsForDoors(board) / 2)
        assert.ok(clear.length >= need, label)
        const { loot } = lootRooms(state, board)
        const target = board.findIndex((c) => c?.id === (list.boss === 'atziri' ? 'access' : 'architect'))
        for (const i of clear.length > need ? clear.filter((j) => !loot.includes(j)) : []) {
          const rest = clear.filter((j) => j !== i)
          const left = reachable(board.map((c, j) => (c && c.id !== 'path' && j !== target && !rest.includes(j) ? null : c)))
          assert.ok(!left.has(target) || rest.some((j) => !left.has(j)), label + ' could skip ' + coord(i))
        }
        continue
      }
      if (!loot.length) assert.ok(clear.length <= 3, label)
      const shown = list.rooms.filter(({ small }) => !small)
      if (mode === 'rush') assert.equal(shown.length, loot.length, label)
      lists += Number(list.rooms.length > 0)
      for (const { i, reason } of shown) {
        assert.ok(reason.length > 10 && reason.length < 170 && reason.endsWith('.'), reason)
        if (!loot.includes(i)) assert.match(reason, /^Can drop /, label)
        assert.ok(!(board[i].id === 'alchemy' && board[i].t >= 3), label)
        assert.ok(rooms[board[i].id], label)
      }
    }
  }
  assert.ok(bosses > 20 && lists > 300 && whole > 20, `${bosses} ${lists} ${whole}`)
})

test('Full Temple skips rewards cut off by a high-tier Lab and uses a bypass when available', () => {
  for (const t of [2, 3, 4]) {
    const road = 'E8:alchemy:' + t + ' E7:thaumaturge E6:reward'
    assert.equal(cleared(run(road)), t === 2 ? 'E8 E7 E6' : '')
    if (t > 2) {
      const bypass = cleared(run(road + ' D6-D9:path'))
      assert.match(bypass, /E6/)
      assert.doesNotMatch(bypass, /E8/)
    }
  }
})

test('a sealed Alchemy Lab cannot pay for a full clear with the rooms behind it', () => {
  const board = temple(compact + ' E8:alchemy:3')
  const state = { ...initial(), atlasReady: true }
  assert.equal(clearAdvice(state, board).clear, false)
  assert.equal(clearAdvice(state, board.with(at('E8'), tile('alchemy', 2))).clear, true)
})

test('opening a boss door prefers a longer walk over crossing a sealed Lab', () => {
  const branch = ' F9:alchemy:3 G9:thaumaturge F5:path G5-G8:path'
  const royal = 'E1-E8:path F2:access D9:garrison' + branch
  const architect = 'E4:architect E5-E8:path' + branch
  assert.equal(cleared(run(royal, {}, 'rush')), 'D9 G9')
  assert.equal(cleared(run(royal, { atlasReady: false })), 'D9 G9')
  assert.equal(cleared(run(architect, {}, 'rush')), 'G9')
  assert.equal(cleared(run(architect.replace(' F5:path', ''), {}, 'rush')), 'F9')
})

test('drops behind a skipped Lab do not cost a medallion slot on the way to Atziri', () => {
  const board = temple('E1-E8:path F2:access D5-D8:garrison F9:alchemy:3 G9:thaumaturge:3 H9:sacrifice:3')
  const state = { ...initial(), rush: true, inventory: Array(5).fill('add:commander'), board }
  const plan = advise(state, { board, spend: [] })
  assert.equal(plan.boss, 'atziri')
  assert.deepEqual(plan.discards, [])
})

test('a rich temple still warns about a mandatory Lab crossing for Royal Access', () => {
  const layout = 'E1-E8:path H9:access F9:alchemy:3 G9:thaumaturge D2-D4:garrison:3 D5-D7:corruption:3 F2-F6:legion:3 I4:architect'
  const list = run(layout, { atlasReady: false })
  assert.equal(list.boss, 'atziri')
  assert.match(reason(list, 'F9'), /cost you the Lab/)
  assert.equal(run(layout, { atlasReady: true }), null)
})

test('a vault can wait behind Royal Access instead of forcing a Lab crossing', () => {
  const board = temple('E1-E8:path D8:access C8:reward D4-D6:garrison F4:garrison D9:alchemy:3 C9:thaumaturge')
  const plan = advise({ ...initial(), rush: true, board }, { board, spend: [] })
  assert.deepEqual(plan.behind, [at('C8')])
  assert.doesNotMatch(cleared(plan), /D9/)
})

test('the map marks the devices, central vaults and Architect a turn says to leave alone', () => {
  const board = temple('E5-E9:path F8:vault D8:thaumaturge:3 F7:alchemy:3 D7:corruption:2 F6:sacrifice:3 E4:architect')
  const state = { ...initial(), atlasReady: true, board }
  const marks = leaveAlone(state, board)
  assert.equal(marks.get(at('F8')), 'Leave the central vault closed')
  assert.equal(marks.get(at('D8')), 'Don’t use the Gem Corrupter')
  assert.equal(marks.get(at('F7')), 'Don’t use the Soul Core Infuser')
  assert.equal(marks.get(at('F6')), 'Don’t use the Morphology Mechanism')
  assert.ok(!marks.has(at('D7')), 'a tier II Corruption Chamber has no device yet')
  assert.equal(marks.has(at('E4')), skipFight(board, state, 'architect'))
  const locked = board.slice()
  locked[at('D8')] = { ...locked[at('D8')], locked: true }
  assert.ok(!leaveAlone(state, locked).has(at('D8')), 'Juatalotli keeps the room')
  assert.ok(!leaveAlone(state, board, [at('F8')]).has(at('F8')), 'a room placed to take the losses')
  assert.equal(leaveAlone({ ...state, rush: true }, board).size, 0)
  const far = temple('E8-E9:path A1:vault')
  assert.equal(leaveAlone({ ...initial(), board: far }, far).size, 0, 'only rooms you can reach')
})
