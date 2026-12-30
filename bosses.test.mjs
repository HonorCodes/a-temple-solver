import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutFor, start, tile } from './engine.mjs'
import { applyEncounter, beginRun, completeRun, initial, leaveBoss, restore, skipFight } from './state.mjs'
import { newEncounter, pool } from './encounters.mjs'
import { applyRewards } from './capture-state.mjs'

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
const both = 'E1-E8:path D1:access D8:garrison F8:vault F5:architect'
function running(layout, mode) {
  const state = { ...initial(), phase: 'plan', atlasReady: true, ...mode, board: temple(layout) }
  return { ...state, run: beginRun(state.board, state) }
}
const beaten = (state, defeated = true) => ({ ...state, run: leaveBoss(state, defeated) })

test('once Atziri is down the Architect comes next if the same run can reach him', () => {
  for (const mode of [{ rush: true }, {}, { smithies: true }]) {
    const after = beaten(running(both, mode))
    assert.deepEqual([after.run.step, after.run.atziri], ['architect', true])
    assert.equal(skipFight(after.board, after, 'architect'), false, 'he costs nothing extra now')
    const skipped = beaten(after, false)
    assert.deepEqual([skipped.run.step, skipped.run.atziri], ['update', true])
    assert.equal(completeRun(skipped, skipped.board).rushed, !!mode.rush)
  }
})

test('nobody is sent to an Architect who is out of reach, already dead or behind Atziri', () => {
  const alone = beaten(running('E1-E8:path D1:access D8:garrison F8:vault B5:architect', { rush: true }))
  assert.equal(alone.run.step, 'update')
  const used = beaten({ ...running(both, { rush: true }), consoleUsed: true })
  assert.equal(used.run.step, 'update')
  const skipped = beaten(running(both, {}), false)
  assert.deepEqual([skipped.run.step, skipped.run.atziri], ['update', false])
  const first = beaten(running('E4-E8:path D8:garrison F8:vault F5:architect', { rush: true }))
  assert.deepEqual([first.run.step, first.run.atziri], ['update', false])
})

test('an Architect your Snake needs where he stands stays alive', () => {
  const state = running('E1-E8:path D1:access D9:golem C9:smithy F5:path F4:architect', {})
  assert.equal(layoutFor({ ...state, hand: [] }).cells[at('F4')], 'architect')
  const after = beaten(state)
  assert.equal(after.run.step, 'architect')
  assert.equal(skipFight(after.board, after, 'architect'), true)
})

test('the second fight survives a reload and keeps the Atziri kill through the console', () => {
  const after = beaten(running(both, { rush: true }))
  const loaded = restore(JSON.stringify(after))
  assert.deepEqual([loaded.run.step, loaded.run.atziri], ['architect', true])
  const event = { ...newEncounter('console', true), cards: [{ id: 'reward' }], tiles: [at('I7')] }
  assert.ok(!pool(loaded.board, event).includes('access'), 'Royal Access is still on the board')
  const board = loaded.board.slice()
  board[at('I7')] = tile('reward')
  const next = { ...loaded, ...applyEncounter({ ...loaded, encounter: event }, board) }
  assert.deepEqual([next.run.step, next.run.atziri, next.run.architectDefeated], ['update', true, true])
  assert.equal(restore(JSON.stringify({ ...next, encounter: null })).run.atziri, true)
})

const reward = { ...newEncounter('console', true), cards: [{ id: 'reward' }], tiles: [at('I7')] }
function atConsole(state) {
  const board = state.board.slice()
  board[at('I7')] = tile('reward')
  return { ...state, ...applyEncounter({ ...state, encounter: reward }, board) }
}

test('Atziri still comes next when the Architect falls first', () => {
  for (const mode of [{ rush: true }, {}, { smithies: true }]) {
    const first = atConsole(running(both, mode))
    assert.deepEqual([first.run.step, first.run.atziri, first.run.architectDefeated], ['atziri', false, true])
    assert.equal(skipFight(first.board, first, 'atziri'), false, 'she costs nothing extra now')
    const loaded = restore(JSON.stringify(first))
    assert.deepEqual([loaded.run.step, loaded.run.atziri, loaded.run.architectDefeated], ['atziri', false, true])
    assert.deepEqual(loaded.run.rewards, [at('I7')])
    const done = beaten(loaded)
    assert.deepEqual([done.run.step, done.run.atziri, done.run.architectDefeated], ['update', true, true])
    assert.equal(completeRun(done, done.board).rushed, !!mode.rush)
    assert.equal(beaten(loaded, false).run.atziri, false)
  }
  const alone = atConsole(running('E4-E8:path D8:garrison F8:vault F5:architect', { rush: true }))
  assert.equal(alone.run.step, 'update')
})

test('a farm that skips Atziri still takes her along once the Architect is down', () => {
  const rows = ['D7:commander:3', 'D6:garrison:3', 'C8:commander:3', 'F7:alchemy:3', 'F6:thaumaturge:3', 'G8:corruption:3', 'D5:commander:3', 'C6:commander:3']
  const farm = running([both, ...rows].join(' '), { snake: false })
  assert.equal(skipFight(farm.board, farm, 'atziri'), true)
  assert.equal(skipFight(farm.board, { ...farm, run: { ...farm.run, architectDefeated: true } }, 'atziri'), false)
})

test('a reload never brings a dead Atziri back', () => {
  const next = beaten(running(both, { rush: true }))
  assert.equal(restore(JSON.stringify(next)).run.step, 'architect')
  const gone = { ...next, board: next.board.with(at('F5'), null) }
  assert.equal(beginRun(gone.board, gone).step, 'atziri', 'the road to her still stands')
  assert.equal(restore(JSON.stringify(gone)).run.step, 'update')
})

test('his console can be pasted before or after her fight', () => {
  const state = running(both, { rush: true })
  for (const at of [state, beaten(state)]) {
    const pasted = applyRewards(at, { board: {}, rewards: { items: [{ id: 'reward' }] }, lit: [62] })
    assert.equal(pasted?.encounter?.kind, 'console')
    assert.deepEqual(pasted.encounter.cards, [{ id: 'reward' }])
  }
  const far = running('E1-E8:path D1:access D8:garrison F8:vault B5:architect', { rush: true })
  assert.equal(applyRewards(far, { board: {}, rewards: { items: [{ id: 'reward' }] }, lit: [62] }), null)
})
