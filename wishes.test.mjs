import test from 'node:test'
import assert from 'node:assert/strict'
import { eligible, options, reachable, start, tile } from './engine.mjs'
import { medallionRooms } from './rooms.mjs'
import { blank, encodeLayout } from './target.mjs'
import { initial, medallions, planTurn } from './state.mjs'
import { advise } from './visits.mjs'
import { discards, savedUpgrade, wishes } from './wishes.mjs'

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
const cells = blank()
for (const [cell, id] of [['E8', 'path'], ['E7', 'path'], ['D8', 'garrison'], ['C8', 'commander'], ['F8', 'alchemy'], ['F7', 'thaumaturge']])
  cells[at(cell)] = id
const modes = {
  full: { atlasReady: true },
  loose: { atlasReady: true, snake: false },
  smithies: { atlasReady: true, smithies: true },
  custom: { atlasReady: true, custom: true, layout: encodeLayout(cells) },
  rush: { rush: true },
}
function look(mode, layout, more) {
  const state = { ...initial(), ...modes[mode], phase: 'review', board: temple(layout), ...more }
  return { state, list: advise(state, planTurn(state)).wishes }
}
function bag(mode, inventory, layout = farm, more) {
  const board = temple(layout)
  const state = { ...initial(), ...modes[mode], phase: 'review', board, inventory, ...more }
  return advise(state, { board, spend: [], moves: [], cards: [], skipped: [] }).discards
}
const names = (list) => list.map((w) => w.item)
const all = 'golem:3 commander:3 thaumaturge:3 spymaster:3 smithy:3 surgeon:3'.split(' ')
const farm = 'E2-E8:path A2:architect ' + ['D8', 'F7', 'D6', 'F5', 'D4', 'F3'].map((cell, n) => cell + ':' + all[n]).join(' ')
const forges = 'E8:path E7:path D8:smithy:3 D7:golem F7:generator F8:smithy:2 A1:architect'
const door = 'E8:path D8:garrison F8:armoury E7:architect'

test('every strategy asks for at most three medallions, each with a reason', () => {
  for (const mode of Object.keys(modes))
    for (const layout of mode === 'rush' ? [door, 'E8:path D8:golem F8:armoury E7:architect'] : [forges, farm]) {
      const { list } = look(mode, layout)
      assert.ok(list.length && list.length <= 3, mode + ' ' + layout)
      assert.equal(new Set(names(list)).size, list.length)
      for (const { item, reason } of list) {
        const [kind, id] = item.split(':')
        assert.ok(medallions[kind], item)
        if (kind === 'add') assert.ok(id ? medallionRooms.includes(id) : mode === 'rush', item)
        assert.ok(reason.length > 10 && reason.length < 130 && /[.]$/.test(reason), reason)
      }
    }
})

test('nothing is on the list when there is nothing to run', () => {
  for (const [mode, layout] of [
    ['full', 'E8:path E7:path D8:garrison F8:armoury B2:architect'],
    ['smithies', 'E7-E8:path B2:architect'],
    ['rush', 'E6-E8:path D8:golem:3 F7:commander:3 C2:architect'],
  ]) {
    const state = { ...initial(), ...modes[mode], phase: 'review', board: temple(layout) }
    state.inventory = ['reward', 'reward', 'extra', 'extra', 'upgrade', 'upgrade']
    const { rooms, wishes, discards } = advise(state, { board: state.board, spend: [] })
    assert.deepEqual([rooms, wishes, discards], [[], [], []], mode)
  }
})

test('only medallions that this run can drop are on the list', () => {
  const early = look('full', 'E6-E8:path D8:golem F7:commander D6:smithy A1:architect')
  assert.ok(early.list.length)
  for (const { item } of early.list) assert.match(item, /^(add:|upgrade)/, 'tier I rooms drop nothing else')
  const grown = look('smithies', 'E6-E8:path D8:golem:3 F7:commander:3 D6:smithy A1:architect', { waystones: { active: 1, limit: 4, remaining: 5 } })
  assert.ok(grown.list.some(({ item }) => ['waystone', 'reroll'].includes(item)))
})

test('Rush looks for Estazunti first and never for Quipolatl', () => {
  for (const layout of [door, 'E8:path E7:garrison D7:commander C7:architect F8:golem', 'E5-E8:path D5:architect D8:golem F8:garrison']) {
    const { list } = look('rush', layout)
    assert.equal(list[0].item, 'extra', layout)
    assert.ok(!names(list).includes('upgrade'))
  }
})

test('Rush names the room that closes the last gap', () => {
  const board = temple('E2-E8:path D8:commander C8:reward F7:garrison E1:access A1:architect')
  board[at('E4')] = null
  const state = { ...initial(), rush: true, phase: 'review', board }
  const wish = advise(state, { board, spend: [] }).wishes.find((w) => w.item.startsWith('add'))
  assert.match(wish.reason, /E4/)
  for (const id of medallionRooms.filter((id) => !wish.except?.includes(id))) {
    const active = reachable(board)
    assert.ok(eligible(board, at('E4'), tile(id), options(board, active).get(at('E4')), active), id)
  }
})

test('Juatalotli is only on the list for runs with a boss fight, because nobody else drops it', () => {
  const waystones = { active: 0, limit: 0, remaining: 10 }
  assert.ok(names(look('rush', door, { inventory: ['extra', 'reroll'], waystones }).list).includes('lock'))
  for (const mode of Object.keys(modes)) assert.ok(!names(look(mode, farm).list).includes('lock'), mode)
})

test('Smithies look for a Smithy, a redraw and what the forges still lack', () => {
  const { list } = look('smithies', 'E7-E8:path D8:smithy:2 D7:golem:3 A1:architect')
  assert.ok(names(list).includes('add:smithy'))
  assert.ok(names(list).includes('reroll'))
  const forge = ['smithy', 'golem', 'generator', 'armoury'].map((id) => 'add:' + id)
  for (const item of names(list).filter((k) => k.startsWith('add:'))) assert.ok(forge.includes(item), item)
  assert.equal(look('smithies', 'E7-E8:path D8:smithy:2 D7:golem F8:smithy:2 F7:golem A1:architect').list[0].item, 'add:generator')
  assert.ok(!names(look('smithies', forges).list).some((k) => ['extra', 'reward'].includes(k)))
})

test('a layout asks for rooms that fit next and says where', () => {
  const { list } = look('custom', 'E7-E8:path D7:golem A1:architect')
  const wanted = list.filter((w) => w.item.startsWith('add:'))
  assert.ok(wanted.length >= 1 && wanted.length <= 2)
  for (const { item, reason } of wanted) assert.equal(cells[at(reason.match(/[A-I][1-9]/)[0])], item.slice(4), reason)
  assert.ok(look('full', 'E8:path D8:commander B2:architect').list[0].item.startsWith('add:'))
})

test('Quipolatl is on the list only while a room can take it, and the reason names that room', () => {
  const beside = 'E7-E8:path D8:garrison:2 C8:commander A1:architect'
  const along = 'E7-E8:path D9:garrison:2 C9:commander A1:architect'
  for (const [mode, rooms] of [['full', along], ['loose', beside], ['custom', beside]]) {
    const wish = look(mode, rooms, { inventory: ['reroll'] }).list.find((w) => w.item === 'upgrade')
    assert.match(wish.reason, /^Raises the (Garrison at D[89] to tier III|Commander at C[89] to tier II)[.]$/, mode)
  }
  for (const mode of Object.keys(modes))
    assert.ok(!names(look(mode, 'E8:path D8:smithy:4 A1:architect').list).includes('upgrade'), mode)
})

test('a Quipolatl that only side rooms could use is saved for the layout', () => {
  const reason = (mode, rooms) => {
    const state = { ...initial(), ...modes[mode], phase: 'review', board: temple(rooms), inventory: ['upgrade'] }
    const plan = planTurn(state)
    assert.deepEqual(plan.spend, [], mode)
    return savedUpgrade(state, plan)
  }
  const side = 'E7-E8:path F9:smithy:4 E6:garrison A1:architect'
  assert.equal(reason('full', side), 'Save for your Snake')
  assert.equal(reason('custom', side), 'Save for your layout')
  for (const mode of ['full', 'custom', 'loose', 'smithies'])
    assert.equal(reason(mode, 'E8:path D8:smithy:4 A1:architect'), 'No further bonus upgrade', mode)
})

test('a room is never sent to a tile that is still taken', () => {
  for (const mode of ['full', 'loose', 'smithies', 'rush'])
    for (const layout of ['E8:path D8:golem E7:architect', 'E7-E8:path D7:golem D6:architect C7:augments']) {
      const board = temple(layout)
      const state = { ...initial(), ...modes[mode], atlasReady: false, phase: 'review', board }
      for (const { item, reason } of advise(state, { board, spend: [] }).wishes) {
        const cell = item.startsWith('add') && reason.match(/[A-I][1-9]/)?.[0]
        if (cell) assert.equal(board[at(cell)], null, `${mode}: ${item} at ${cell}`)
      }
    }
})

test('after a run the list follows the temple as it is now', () => {
  const board = temple(forges)
  const state = { ...initial(), ...modes.smithies, phase: 'plan', board, run: { step: 'update', edits: {} } }
  const left = board.slice()
  left[at('F8')] = left[at('F7')] = null
  const { wishes } = advise(state, { board: left, spend: [], settled: true }, board)
  const active = reachable(left)
  assert.ok(wishes.length)
  for (const cell of wishes.map((w) => w.reason.match(/[A-I][1-9]/)?.[0]).filter(Boolean))
    assert.ok(options(left, active).has(at(cell)) || left[at(cell)], cell + ' is out of reach')
})

test('rooms lost in the last runs change what the list asks for', () => {
  const layout = 'D9:path D8:legion:3 D7:armoury D6:smithy:3 D5:golem D4:smithy D3:armoury C2:architect'
  const after = (kept) => {
    const history = Array(3).fill({ before: 20, sent: 22, kept })
    return look('loose', layout, { farm: { history } }).list[0].reason
  }
  assert.match(after(22), /D2/)
  assert.match(after(10), /E3/)
})

test('nothing is on the list that the bag already holds, except Zantipi below the limit', () => {
  for (const mode of Object.keys(modes)) {
    const first = look(mode, farm)
    const inventory = names(first.list).filter((k) => !k.startsWith('add'))
    const next = look(mode, farm, { inventory })
    const spent = planTurn(next.state).spend.map((s) => inventory[s.n])
    for (const item of names(next.list)) assert.ok(!inventory.includes(item) || spent.includes(item) || item === 'waystone', mode + ' ' + item)
  }
})

test('Zantipi stays on the list until the limit is reached, and comes back when a modifier runs out', () => {
  const inventory = ['reroll', 'extra']
  for (const mode of ['full', 'loose', 'smithies', 'custom']) {
    const wants = (waystones) => names(look(mode, farm, { inventory, waystones }).list).includes('waystone')
    assert.ok(wants({ active: 0, limit: 8, remaining: 10 }), mode)
    assert.ok(wants({ active: 7, limit: 8, remaining: 4 }), mode)
    assert.ok(!wants({ active: 8, limit: 8, remaining: 4 }), mode)
    assert.ok(wants({ active: 8, limit: 8, remaining: 1 }), mode + ' next turn has room for one')
    assert.ok(!wants({ active: 3, limit: 3, remaining: 4 }), mode)
    assert.ok(!wants({ active: 0, limit: 0, remaining: 10 }), mode + ' too hard')
  }
})

test('nobody is sent after Zantipi before it can drop', () => {
  const rooms = 'E6-E8:path D8:commander:3 F7:legion:3 D6:smithy:3 A1:architect'
  const inventory = ['add:garrison', 'reroll', 'extra']
  const asks = (more) => {
    const state = { ...initial(), smithies: true, phase: 'review', board: temple(rooms), inventory, ...more }
    const { wishes, rooms: list } = advise(state, { board: state.board, spend: [] })
    return [names(wishes).includes('waystone'), list.some(({ reason }) => reason.includes('Zantipi'))]
  }
  assert.deepEqual(asks({}), [false, false], 'The Lost Architect may be missing')
  assert.ok(asks({ atlasReady: true })[0])
  assert.ok(asks({ waystones: { active: 1, limit: 8, remaining: 4 } })[0], 'he found one before')
})

test('a turn that still needs its redraw has no advice yet', () => {
  const state = { ...initial(), snake: false, hand: [tile('alchemy'), tile('path'), tile('path')], inventory: ['reroll', 'extra', 'extra'] }
  const plan = planTurn(state)
  assert.equal(plan.reroll, true)
  assert.deepEqual(advise(state, plan), { rooms: null, discards: [], wishes: [] })
})

test('Zantipi beyond the limit goes, unless a modifier runs out within two runs', () => {
  const thrown = (waystones, copies = 1) => bag('full', Array(copies).fill('waystone'), farm, { waystones }).map((d) => d.reason)
  assert.deepEqual(thrown({ active: 0, limit: 0, remaining: 10 }, 2), Array(2).fill('Too hard for your build'))
  assert.deepEqual(thrown({ active: 3, limit: 3, remaining: 8 }), ['Your limit is 3'])
  assert.deepEqual(thrown({ active: 5, limit: 3, remaining: 1 }), ['Your limit is 3'])
  assert.deepEqual(thrown({ active: 8, limit: 8, remaining: 8 }), ['Eight modifiers active'])
  assert.deepEqual(thrown({ active: 8, limit: 8, remaining: 1 }), [])
  assert.deepEqual(thrown({ active: 8, limit: 8, remaining: 2 }, 2), ['Eight modifiers active'], 'one waits for the free place')
  assert.deepEqual(thrown({ active: 2, limit: 8, remaining: 5 }, 6), [], 'all six are used this turn')
  const quiet = 'E7-E8:path D8:garrison A1:architect'
  for (const waystones of [{ active: 0, limit: 0, remaining: 10 }, { active: 3, limit: 3, remaining: 8 }])
    assert.equal(bag('full', ['waystone'], quiet, { waystones }).length, 1, 'also when nothing can drop')
})

test('the weakest medallions go first, and only as many as the run is likely to need', () => {
  const thrown = (mode, inventory, layout) => names(bag(mode, inventory, layout)).sort()
  const packed = ['upgrade', 'upgrade', 'lock', 'reroll', 'add:garrison', 'add:commander']
  assert.deepEqual(thrown('rush', packed, door), ['upgrade', 'upgrade'])
  assert.deepEqual(thrown('rush', packed.slice(0, 2), door), [], 'plenty of room for what the boss drops')
  assert.ok(thrown('smithies', ['reward', 'extra', 'add:smithy', 'add:golem', 'reroll'], farm).includes('extra'))
  assert.ok(!thrown('smithies', ['reward', 'extra', 'add:smithy', 'add:golem', 'reroll'], farm).includes('add:smithy'))
  const crowded = ['extra', 'reward', 'lock', 'lock', 'reroll', 'reroll']
  assert.ok(thrown('full', crowded, farm).length > thrown('full', crowded.slice(0, 3), farm).length)
  assert.deepEqual(thrown('full', crowded, 'E7-E8:path D8:garrison A1:architect'), [], 'no room here drops anything')
})

test('a bag full of good ones leaves nothing to look for', () => {
  const inventory = ['garrison', 'commander', 'armoury', 'alchemy', 'thaumaturge', 'corruption'].map((id) => 'add:' + id)
  const board = temple('E1-E8:path D1-D4:golem:3 C1-C4:smithy:3 D5-D8:garrison:3 F1-F4:commander:3 F5-F8:legion:3')
  const state = { ...initial(), ...modes.full, phase: 'review', board }
  const list = (bag) => advise({ ...state, inventory: bag }, { board, spend: [] })
  assert.equal(list(inventory).rooms, null, 'the loot alone is worth a full clear')
  assert.deepEqual([list(inventory).discards, list(inventory).wishes], [[], []])
  assert.ok(list(inventory.slice(1)).wishes.length)
})

test('a kept medallion stays this turn, and only the copies the player kept', () => {
  const inventory = ['reward', 'reward', 'extra', 'lock', 'reroll', 'reroll']
  const thrown = (kept) => bag('full', inventory, farm, { kept }).filter((d) => d.item === 'reward').length
  assert.deepEqual([thrown([]), thrown(['reward']), thrown(['reward', 'reward'])], [2, 1, 0])
})

test('a discard names its slot and says why in a few words', () => {
  const reasons = new Set()
  for (const mode of Object.keys(modes))
    for (const inventory of [
      ['extra', 'reward', 'upgrade', 'upgrade', 'waystone', 'lock'],
      ['add:vault', 'add:vault', 'add:synth', 'reroll', 'reroll', 'reward'],
      ['lock', 'lock', 'lock', 'reroll', 'reroll', 'reroll'],
      ['upgrade', 'upgrade', 'upgrade', 'lock', 'reroll', 'reroll'],
    ])
      for (const { item, n, reason } of bag(mode, inventory, mode === 'rush' ? door : farm, { waystones: { active: 2, limit: 2, remaining: 9 } })) {
        assert.equal(inventory[n], item)
        assert.ok(reason.length < 40 && !/[.]$/.test(reason), reason)
        reasons.add(reason)
      }
  for (const reason of ['No help in Rush', 'Spare copy', 'Your limit is 2']) assert.ok(reasons.has(reason), reason)
})

test('the list leaves out what the turn would throw away again, and what barely helps', () => {
  const worth = (item) => ({ reroll: 22, lock: 8, 'add:golem': 90, 'add:vault': 40 })[item]
  const best = new Map([['golem', { i: 58, share: 0.9 }], ['vault', { i: 66, share: 0.4 }]])
  const view = { goal: 'full', kinds: ['reroll', 'lock'], best, any: false, worth }
  const list = (least, held = [], drops = () => true) => names(wishes(view, held, least, drops))
  assert.deepEqual(list(0), ['add:golem', 'add:vault', 'reroll'])
  assert.deepEqual(list(30), ['add:golem', 'add:vault'])
  assert.deepEqual(list(60), ['add:golem'])
  assert.deepEqual(list(0, ['add:golem']), ['add:vault', 'reroll'])
  assert.deepEqual(list(0, [], (kind) => kind === 'reroll'), ['reroll'])
})

test('"any room" names the rooms that do not fit', () => {
  const best = new Map(medallionRooms.filter((id) => id !== 'generator').map((id) => [id, { i: 40, share: 1 }]))
  const view = { goal: 'rush', kinds: [], best, any: true, worth: () => 45 }
  const [wish, ...rest] = wishes(view, [], 0, () => true)
  assert.deepEqual([wish.item, wish.except, rest], ['add', ['generator'], []])
  assert.match(wish.reason, /^Any room that fits at E5/)
})

test('what the temple still needs stays, no matter how good the drops are', () => {
  const values = { 'add:golem': 40, 'add:vault': 39, reroll: 60 }
  const view = { goal: 'full', limit: 8, slots: 6, another: () => 100, idleRooms: () => 0, worth: (item) => values[item] }
  const thrown = (inventory) => names(discards({ ...view, bag: inventory.map((item, n) => ({ item, n })) }, { count: 20, shares: new Map([['add', 20]]) }).thrown)
  assert.deepEqual(thrown(['add:golem', 'reroll', 'add:golem', 'reroll', 'add:golem', 'reroll']), [])
  assert.deepEqual(thrown(['add:golem', 'add:vault', 'add:golem', 'reroll', 'add:golem', 'reroll']), ['add:vault'])
})

test('an Uromoti without a tile stays while there is room for it', () => {
  const small = 'E7-E8:path D8:golem A1:architect'
  assert.deepEqual(bag('full', ['add:synth'], small), [])
  assert.deepEqual(names(bag('full', ['add:synth', 'add:golem', 'add:golem', 'upgrade', 'upgrade', 'reroll'], farm)).includes('add:synth'), true)
})
