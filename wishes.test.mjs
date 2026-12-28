import test from 'node:test'
import assert from 'node:assert/strict'
import { eligible, options, reachable, start, tile } from './engine.mjs'
import { medallionRooms } from './rooms.mjs'
import { blank, encodeLayout } from './target.mjs'
import { initial, medallions, planTurn } from './state.mjs'
import { spareMedallion, wishes } from './wishes.mjs'

const at = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (Number(cell[1]) - 1)
function temple(layout) {
  const board = start()
  for (const entry of layout.trim().split(/\s+/)) {
    const [cell, id, t = 1] = entry.split(':')
    board[at(cell)] = tile(id, Number(t))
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
  return { state, list: wishes(state, planTurn(state)) }
}
const names = (list) => list.map((w) => w.item)
function bag(mode, inventory, layout = road) {
  const board = temple(layout)
  return spareMedallion({ ...initial(), ...modes[mode], board, inventory }, { board, spend: [] })
}
const forges = 'E9:path E8:path E7:path D8:smithy:3 D7:golem F7:generator F8:smithy:2 A1:architect'
const road = 'E9:path E8:path E7:path E6:path A2:architect'

test('every strategy asks for at most three medallions, each with a reason', () => {
  for (const mode of Object.keys(modes))
    for (const layout of ['E9:path B2:architect', road, forges]) {
      const { list } = look(mode, layout)
      assert.ok(list.length >= 1 && list.length <= 3, mode + ' ' + layout)
      assert.equal(new Set(names(list)).size, list.length)
      for (const { item, reason } of list) {
        const [kind, id] = item.split(':')
        assert.ok(medallions[kind], item)
        if (kind === 'add') assert.ok(id ? medallionRooms.includes(id) : mode === 'rush', item)
        assert.ok(reason.length > 10 && reason.length < 130 && /[.]$/.test(reason), reason)
      }
    }
})

test('Rush looks for Estazunti first and never for Quipolatl', () => {
  for (const layout of ['E9:path B2:architect', road, 'E9:path E8:path E7:garrison D7:commander C2:architect']) {
    const { list } = look('rush', layout)
    assert.equal(list[0].item, 'extra')
    assert.ok(!names(list).includes('upgrade'))
  }
  const held = look('rush', road, { inventory: ['extra'] })
  assert.notEqual(held.list[0].item, 'extra')
})

test('Rush names the room that closes the last gap', () => {
  const layout = 'E9:path E8:path D8:garrison C8:commander C6:architect'
  const { list, state } = look('rush', layout)
  const wish = list.find((w) => w.item.startsWith('add:'))
  assert.ok(wish, 'a room closes C7')
  assert.match(wish.reason, /^Fits at C7/)
  const board = state.board
  const active = reachable(board)
  assert.ok(eligible(board, at('C7'), tile(wish.item.slice(4)), options(board, active).get(at('C7')), active))
})

test('Rush asks for any room when they all close the same gap', () => {
  const layout = 'E9:path E8:path D8:garrison F8:armoury E7:path E6:path E5:path E4:path E3:path E2:path E1:access A1:architect'
  const board = temple(layout)
  board[at('E4')] = null
  const state = { ...initial(), rush: true, phase: 'review', board }
  const wish = wishes(state, planTurn(state)).find((w) => w.item.startsWith('add'))
  assert.equal(wish.item, 'add')
  assert.match(wish.reason, /^Any room .*E4/)
})

test('Juatalotli is only on the list for runs with a boss fight, because nobody else drops it', () => {
  const fight = 'E9:path E8:path D8:garrison F8:armoury E7:architect'
  assert.ok(names(look('rush', fight, { inventory: ['extra'] }).list).includes('lock'))
  for (const mode of Object.keys(modes)) assert.ok(!names(look(mode, road).list).includes('lock'), mode)
})

test('Smithies look for a Smithy, a redraw and what the forges still lack', () => {
  const { list } = look('smithies', 'E9:path E8:path E7:path D8:smithy:2 D7:golem A1:architect')
  assert.ok(names(list).includes('add:smithy'))
  assert.ok(names(list).includes('reroll'))
  const forge = ['smithy', 'golem', 'generator', 'armoury'].map((id) => 'add:' + id)
  for (const item of names(list).filter((k) => k.startsWith('add:'))) assert.ok(forge.includes(item), item)
  const dark = 'E9:path E8:path E7:path D8:smithy:2 D7:golem F8:smithy:2 F7:golem A1:architect'
  assert.equal(look('smithies', dark).list[0].item, 'add:generator')
  assert.ok(!names(look('smithies', forges).list).some((k) => ['extra', 'reward'].includes(k)))
})

test('a layout asks for rooms that fit next and says where', () => {
  const { list } = look('custom', 'E9:path E8:path E7:path A1:architect')
  const wanted = list.filter((w) => w.item.startsWith('add:'))
  assert.ok(wanted.length >= 1 && wanted.length <= 2)
  for (const { item, reason } of wanted) {
    const cell = reason.match(/[A-I][1-9]/)[0]
    assert.equal(cells[at(cell)], item.slice(4), reason)
  }
  assert.ok(look('full', 'E9:path B2:architect').list[0].item.startsWith('add:'))
})

test('Quipolatl is on the list only while a room can take it, and the reason names that room', () => {
  const farm = 'E9:path E8:path E7:path D8:garrison:2 C8:commander A1:architect'
  for (const mode of ['full', 'loose', 'custom']) {
    const wish = look(mode, farm, { inventory: ['reroll'] }).list.find((w) => w.item === 'upgrade')
    assert.match(wish.reason, /^Raises the (Garrison at D8 to tier III|Commander at C8 to tier II)[.]$/, mode)
  }
  assert.match(look('smithies', forges, { inventory: ['reroll'] }).list.find((w) => w.item === 'upgrade').reason, /^Raises the .* to tier (III|IV)[.]$/)
  for (const mode of Object.keys(modes)) {
    assert.ok(!names(look(mode, road).list).includes('upgrade'), mode + ' has only Paths')
    assert.ok(!names(look(mode, 'E9:path E8:path D8:smithy:4 A1:architect').list).includes('upgrade'), mode)
  }
})

test('a room is never sent to a tile that is still taken', () => {
  for (const mode of ['full', 'loose', 'smithies', 'rush'])
    for (const layout of ['E9:path E8:path D8:garrison E7:architect', 'E9:path E8:path E7:path D7:garrison D6:architect C7:augments']) {
      const board = temple(layout)
      const state = { ...initial(), ...modes[mode], atlasReady: false, phase: 'review', board }
      for (const { item, reason } of wishes(state, { board, spend: [] })) {
        const cell = item.startsWith('add') && reason.match(/[A-I][1-9]/)?.[0]
        if (cell) assert.equal(board[at(cell)], null, `${mode}: ${item} at ${cell}`)
      }
    }
})

test('after a run the list follows the temple as it is now', () => {
  const board = temple(forges)
  const state = { ...initial(), ...modes.smithies, phase: 'plan', board, run: { step: 'update' } }
  const left = board.slice()
  left[at('F8')] = left[at('F7')] = null
  const cells = (list) => list.map((w) => w.reason.match(/[A-I][1-9]/)?.[0]).filter(Boolean)
  const active = reachable(left)
  for (const cell of cells(wishes(state, { board: left, spend: [], settled: true })))
    assert.ok(options(left, active).has(at(cell)) || left[at(cell)], cell + ' is out of reach')
  const vault = temple('E9:path E8:path D8:reward A1:architect')
  assert.deepEqual(wishes({ ...state, board: vault }, { board: vault, spend: [], settled: true }).filter((w) => /D8/.test(w.reason)), [])
})

test('nothing is on the list that the bag already holds', () => {
  for (const mode of Object.keys(modes)) {
    const first = look(mode, road)
    const inventory = names(first.list).filter((k) => !k.startsWith('add:'))
    const next = look(mode, road, { inventory })
    const plan = planTurn(next.state)
    const spent = plan.spend.map((s) => inventory[s.n])
    for (const item of names(next.list)) assert.ok(!inventory.includes(item) || spent.includes(item), mode + ' ' + item)
  }
})

test('Zantipi joins the list only below the limit the player set', () => {
  for (const mode of Object.keys(modes)) {
    const open = look(mode, forges, { waystones: { active: 1, target: 4, remaining: 5 }, inventory: ['reroll', 'extra'] })
    const off = look(mode, forges, { inventory: ['reroll', 'extra'] })
    const done = look(mode, forges, { waystones: { active: 4, target: 4, remaining: 5 } })
    assert.ok(names(open.list).includes('waystone'), mode)
    assert.ok(!names(off.list).includes('waystone'), mode)
    assert.ok(!names(done.list).includes('waystone'), mode)
  }
})

test('one Zantipi stays while the limit is undecided, so the screen can offer to try it', () => {
  const inventory = ['waystone', 'extra', 'extra', 'extra', 'reward', 'reward']
  for (const mode of ['full', 'smithies', 'custom']) {
    assert.notEqual(bag(mode, inventory).item, 'waystone', mode)
    const off = { ...initial(), ...modes[mode], phase: 'plan', board: temple(road), inventory, limitSet: true }
    assert.deepEqual([spareMedallion(off).item, spareMedallion(off).reason], ['waystone', 'Waystone mods off'], mode)
  }
})

test('a turn that still needs its redraw has no list yet', () => {
  const state = { ...initial(), snake: false, hand: [tile('alchemy'), tile('path'), tile('path')], inventory: ['reroll'] }
  const plan = planTurn(state)
  assert.equal(plan.reroll, true)
  assert.deepEqual(wishes(state, plan), [])
})


test('Rush drops Quipolatl first, then copies, and never Juatalotli while a Quipolatl is left', () => {
  assert.equal(bag('rush', ['lock', 'upgrade', 'reward', 'waystone', 'lock', 'reroll']).item, 'upgrade')
  assert.equal(bag('rush', ['add:vault', 'upgrade', 'add:vault', 'lock', 'lock', 'lock']).item, 'upgrade')
  const mixed = ['lock', 'lock', 'upgrade', 'add:garrison', 'reroll', 'extra']
  for (let n = 0; n < 6; n++) assert.equal(bag('rush', [...mixed.slice(n), ...mixed.slice(0, n)]).item, 'upgrade')
  assert.equal(bag('rush', ['extra', 'reroll', 'add:garrison', 'reroll', 'lock', 'lock']), null)
  assert.equal(bag('rush', ['extra', 'add:golem', 'add:garrison', 'reroll', 'lock', 'lock']).item, 'add:golem')
  assert.equal(bag('rush', mixed.slice(0, 5)), null)
})

test('the medallion picker never names a copy the next plan may still use', () => {
  const inventory = ['add:vault', 'add:synth', 'lock', 'lock', 'lock', 'reroll']
  for (const mode of Object.keys(modes)) {
    const state = { ...initial(), ...modes[mode], phase: 'plan', board: temple(forges) }
    assert.equal(spareMedallion({ ...state, inventory }), null, mode)
    const spare = spareMedallion({ ...state, inventory: inventory.with(5, 'extra').with(4, 'extra').with(3, 'extra') })
    assert.equal(spare.item, 'extra', mode)
  }
  const rush = { ...initial(), rush: true, board: temple(road), inventory: inventory.with(0, 'upgrade') }
  assert.equal(spareMedallion(rush).item, 'upgrade')
})

test('each strategy drops what it cannot use and keeps what is on its list', () => {
  assert.equal(bag('smithies', ['add:smithy', 'add:golem', 'upgrade', 'reroll', 'extra', 'add:generator']).item, 'extra')
  assert.equal(bag('smithies', ['add:smithy', 'add:golem', 'upgrade', 'reroll', 'reward', 'add:generator']).item, 'reward')
  assert.equal(bag('custom', ['add:garrison', 'add:commander', 'add:vault', 'upgrade', 'reroll', 'lock']).item, 'add:vault')
  assert.equal(bag('custom', ['add:garrison', 'add:garrison', 'add:commander', 'upgrade', 'reroll', 'lock']).item, 'add:garrison')
  assert.equal(bag('full', ['add:garrison', 'add:synth', 'add:commander', 'upgrade', 'reroll', 'lock']).item, 'add:synth')
  for (const mode of Object.keys(modes)) {
    const { state, list } = look(mode, road)
    const inventory = [...names(list), ...Array(5).fill('reward')].slice(0, 6)
    const spare = spareMedallion({ ...state, inventory }, { board: state.board, spend: [] })
    assert.ok(!names(list).includes(spare.item), mode + ' would drop ' + spare.item)
    assert.ok(spare.reason.length < 40)
  }
})
