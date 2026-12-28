import assert from 'node:assert/strict'
import test from 'node:test'
import { tile, coord } from './engine.mjs'
import { calculatePlan } from './rush.mjs'
import { initial, demo, applyEncounter, beginRun, runLayout, completeRun, restore, submitHand } from './state.mjs'
import { newEncounter, planEncounter } from './encounters.mjs'
import { applyCapture, applyRewards, confirmedTurn, openedTurn } from './capture-state.mjs'

const reload = (state) => restore(JSON.stringify(state))
const update = (state) => ({
  ...state,
  phase: 'plan',
  run: { ...beginRun(state.board, state), step: 'update' },
})

test('a complete capture bypasses setup and preserves the tiers shown in game', () => {
  const state = initial()
  const hand = [tile('path', 1, 5), tile('path', 1, 10), tile('armoury'), tile('armoury')]
  const inventory = ['upgrade', 'upgrade', 'add:commander']
  const board = { 67: tile('garrison'), 58: tile('armoury', 4), 76: tile('path', 1, 5) }
  const imported = applyCapture(state, { board, hand, inventory })
  assert.equal(imported.phase, 'plan')
  assert.equal(imported.board[67].t, 1)
  assert.equal(imported.board[58].upgraded, true)
  assert.deepEqual(imported.board[76], tile('path', 1, 5))
  assert.deepEqual(imported.hand, hand)
  assert.deepEqual(imported.inventory, inventory)
  assert.deepEqual(state, initial())
  const stored = reload(imported)
  assert.equal(stored.board[58].upgraded, true)
  assert.deepEqual(
    stored.hand.map((c) => c.mask),
    [5, 10, 15, 15],
  )
  assert.deepEqual(stored.inventory, inventory)
  const before = structuredClone(stored)
  assert.ok(calculatePlan(stored).moves.length)
  assert.deepEqual(stored, before)
})

test('partial board reads keep unobserved tiles and hidden trays, and clear only visible empty slots', () => {
  const state = { ...demo(), phase: 'review', skipReroll: true, tryOne: true }
  const next = applyCapture(state, { board: { 67: null, 68: tile('alchemy', 2), 76: null } })
  assert.equal(next.phase, 'plan')
  assert.equal(next.skipReroll, false)
  assert.equal(next.tryOne, false)
  assert.equal(next.board[67], null)
  assert.equal(next.board[68].t, 2)
  assert.deepEqual(next.board[76], tile('path'))
  assert.equal(next.board[58].id, 'path')
  assert.equal(state.board[67].id, 'path')
  assert.equal(state.board[68], null)
  assert.deepEqual(next.hand, state.hand)
  assert.deepEqual(next.inventory, state.inventory)
})

test('reading only cards or medallions leaves the layout and setup step intact', () => {
  const state = demo()
  const next = applyCapture(state, { hand: [tile('smithy')], board: null, inventory: null })
  assert.equal(next.phase, 'setup')
  assert.deepEqual(next.board, state.board)
  assert.deepEqual(next.hand, [tile('smithy')])
  assert.deepEqual(next.inventory, state.inventory)
  const empty = applyCapture(next, { inventory: [], hand: [] })
  assert.deepEqual(empty.hand, [])
  assert.deepEqual(empty.inventory, [])
  assert.deepEqual(empty.board, state.board)
})

test('a partial Rush capture without a boss stays in setup until a boss is found', () => {
  const state = { ...initial(), rush: true, recovering: true, atlasReady: true, smithies: true }
  const partial = applyCapture(state, { board: { 67: tile('path') } })
  assert.equal(partial.phase, 'setup')
  for (const id of ['architect', 'access']) {
    const next = applyCapture(partial, { board: { 58: tile(id) } })
    assert.equal(next.phase, 'plan')
    assert.equal(next.rush && next.recovering && next.smithies && next.atlasReady, true)
    assert.equal(next.board[67].id, 'path')
  }
})

test('captures retain tile history only on the same room and infer new conversions', () => {
  const state = demo()
  state.board[67] = { ...tile('path', 1, 5), converted: true }
  state.board[58] = { ...tile('armoury', 3), upgraded: true }
  state.board[49] = { ...tile('uniques'), wanted: true }
  state.board[40] = { ...tile('smithy', 3), locked: true }
  state.board[31] = { ...tile('armoury', 4), upgraded: true }
  const next = applyCapture(state, {
    board: {
      67: tile('path', 1, 7),
      58: tile('armoury', 2),
      49: tile('uniques'),
      40: tile('commander'),
      31: tile('armoury', 1),
      48: tile('path', 1, 10),
    },
  })
  assert.equal(next.board[67].converted, true)
  assert.equal(next.board[67].mask, 7)
  assert.equal(next.board[58].upgraded, true)
  assert.equal(next.board[49].wanted, true)
  assert.deepEqual(next.board[40], tile('commander'))
  assert.deepEqual(next.board[31], tile('armoury'))
  assert.deepEqual(next.board[48], { ...tile('path', 1, 10), converted: true, seen: true })
})

test('replacements can be read without charging another reroll or advancing the turn', () => {
  const state = { ...demo(), phase: 'plan', turnStart: 5, redraw: 3, turn: 7 }
  state.inventory = ['reroll', 'lock']
  const medallions = applyCapture(state, { inventory: ['reroll', 'waystone'] })
  assert.equal(medallions.redraw, 3)
  const next = applyCapture(medallions, { hand: [tile('alchemy')] })
  assert.equal(next.redraw, 0)
  assert.equal(next.turnStart, 5)
  assert.equal(next.turn, 7)
  assert.deepEqual(next.inventory, ['reroll', 'waystone'])
  assert.deepEqual(next.hand, [tile('alchemy')])
  assert.equal(next.run, null)
})

test('boss decisions and active encounters block a capture', () => {
  for (const extra of [
    { run: { step: 'atziri' } },
    { run: { step: 'architect' } },
    { encounter: { kind: 'console' } },
  ]) {
    const state = { ...demo(), phase: 'plan', ...extra }
    assert.equal(applyCapture(state, { hand: [tile('armoury')] }), state)
  }
})

test('invalid input cannot overwrite a valid board or leave behind an unloadable save', () => {
  const state = demo()
  for (const bad of [
    {},
    { board: { 81: null } },
    { board: { 22: tile('path', 1, 0) } },
    { board: { 22: tile('unknown') } },
    { board: { 22: tile('sacrificial') } },
    { board: { 22: tile('garrison', 5) } },
    { board: { 22: tile('access'), 23: tile('access') } },
    { hand: [tile('sacrifice'), tile('sacrifice')] },
    { hand: [tile('sacrifice')], board: { 67: tile('sacrifice') } },
    { hand: [tile('architect')] },
    { hand: [null] },
    { hand: Array(2) },
    { hand: Array(13).fill(tile('alchemy')) },
    { inventory: ['add:sacrifice'] },
    { inventory: ['add:path'] },
    { inventory: Array(2) },
    { inventory: Array(7).fill('reroll') },
  ])
    assert.equal(applyCapture(state, bad), state)
})

test('after-run imports stage real losses, leave predicted rewards that survived, and record next cards', () => {
  const state = update(initial())
  state.board[67] = tile('reward')
  state.board[75] = tile('armoury', 2)
  state.board[74] = tile('garrison')
  state.pending = { before: 1, sent: 2 }
  const original = structuredClone(state)
  assert.equal(runLayout(state).board[67], null)
  const next = applyCapture(state, {
    board: { 67: tile('reward'), 75: tile('armoury', 2), 74: null },
    inventory: ['upgrade'],
    hand: [tile('garrison')],
  })
  assert.deepEqual(state, original)
  assert.deepEqual(next.board, state.board)
  assert.deepEqual(next.pending, state.pending)
  const stored = reload(next)
  const result = runLayout(stored)
  assert.equal(result.board[67].id, 'reward')
  assert.equal(result.board[75].t, 2)
  assert.equal(result.board[74], null)
  const done = { ...stored, ...completeRun(stored, result.board) }
  assert.equal(done.run, null)
  assert.equal(done.pending, null)
  assert.equal(done.farm.history.length, 1)
  assert.equal(done.hand[0].id, 'garrison')
  assert.deepEqual(done.inventory, ['upgrade'])
})

test('a second crop can correct a moved Architect without duplicating it', () => {
  const state = update(demo())
  state.consoleUsed = true
  state.run.architectDefeated = true
  const first = applyCapture(state, { board: { 13: tile('architect') } })
  const next = applyCapture(first, { board: { 12: tile('architect') } })
  for (const check of [next, reload(next)]) {
    const result = runLayout(check)
    assert.deepEqual(
      result.board.flatMap((c, i) => (c?.id === 'architect' ? [coord(i)] : [])),
      ['D2'],
    )
    assert.equal(result.needsArchitect, false)
  }
})

test('a new crop can restore a surviving room without losing its upgrade history', () => {
  const state = update(initial())
  state.board[67] = { ...tile('garrison', 3), upgraded: true }
  const removed = applyCapture(state, { board: { 67: null } })
  assert.equal(runLayout(removed).board[67], null)
  const corrected = applyCapture(removed, { board: { 67: tile('garrison', 3) } })
  assert.deepEqual(runLayout(corrected).board[67], state.board[67])
  assert.equal(runLayout(reload(corrected)).board[67].upgraded, true)
})

test('correcting a misread Smithy tier after a run restores the original upgrade history', () => {
  for (const upgraded of [true, false]) {
    const state = update({ ...initial(), atlasReady: true, smithies: true, inventory: ['upgrade'] })
    state.board[67] = tile('smithy', 3)
    state.board[58] = tile('golem')
    if (upgraded) state.board[67].upgraded = true
    else state.board[75] = tile('generator')
    const scan = (s, t) => applyCapture(s, { board: { 67: tile('smithy', t) } })
    for (const before of [state, reload(scan(state, upgraded ? 1 : 4))]) {
      const corrected = scan(before, 3)
      const done = reload({ ...corrected, ...completeRun(corrected, runLayout(corrected).board) })
      assert.equal(!!done.board[67].upgraded, upgraded)
      assert.deepEqual(calculatePlan(done).spend, upgraded ? [] : [{ i: 67, n: 0 }])
    }
  }
})

test('a screenshot Path correction applies only to the board and survives another capture', () => {
  const path = { ...tile('path', 1, 14), converted: true }
  const first = applyCapture(initial(), { board: { 13: path, 76: path }, hand: [path] })
  assert.ok(first.board[13].converted)
  assert.ok(!first.board[76].converted)
  assert.ok(!first.hand[0].converted)
  const again = applyCapture(reload(first), { board: { 13: tile('path', 1, 7) } })
  assert.ok(again.board[13].converted)
  const corrected = applyCapture(update(again), { board: { 13: { ...path, converted: false } } })
  const result = runLayout(reload(corrected)).board[13]
  assert.equal(result.converted, false)
  assert.equal(result.mask, 14)
})

test('a confirmed turn from Review carries upgrades and Waystone costs into the next screenshot once', () => {
  const state = {
    ...initial(), phase: 'review', snake: false, inventory: ['upgrade', 'waystone'],
    hand: [tile('alchemy')], waystones: { active: 0, target: 1, remaining: 10 },
  }
  const capture = { board: { 67: tile('alchemy', 2) }, hand: [tile('path')], inventory: ['upgrade'] }
  const correction = applyCapture(state, capture)
  assert.equal(correction.turn, 1)
  assert.equal(correction.board[67].upgraded, undefined)
  assert.equal(correction.waystones.active, 0)
  const entered = confirmedTurn(state, calculatePlan(state))
  const saved = reload(applyCapture(entered, capture))
  assert.equal(saved.run.step, 'update')
  assert.equal(confirmedTurn(saved, calculatePlan(saved)), null)
  const done = { ...saved, ...completeRun(saved, runLayout(saved).board) }
  assert.equal(done.turn, 2)
  assert.deepEqual(done.waystones, { active: 1, target: 1, remaining: 9 })
  assert.equal(done.board[67].upgraded, true)
  assert.deepEqual(done.hand.map((c) => [c.id, c.mask]), [['path', 15]])
  assert.deepEqual(done.inventory, ['upgrade'])
  assert.deepEqual(calculatePlan(done).spend, [])
})

test('screenshot confirmation can record a redraw but cannot skip a boss prompt', () => {
  const state = {
    ...initial(), phase: 'review', snake: false, inventory: ['reroll', 'upgrade'],
    hand: [tile('path'), tile('path')],
  }
  const rerolled = confirmedTurn(state, calculatePlan(state))
  const next = applyCapture(rerolled, { hand: [tile('garrison'), tile('armoury')] })
  assert.equal(next.redraw, 0)
  assert.equal(next.turn, 1)
  assert.deepEqual(next.inventory, ['upgrade'])
  assert.deepEqual(next.run, null)
  state.board[67] = tile('architect')
  state.hand = []
  assert.equal(confirmedTurn(state, calculatePlan(state)), null)
})

test('a Sacrifice Room card opens its own step and never joins the cards to place', () => {
  const state = { ...initial(), phase: 'plan' }
  const board = { 76: tile('path'), 67: tile('sacrifice'), 58: tile('corruption') }
  const hand = [tile('path'), tile('sacrificial'), tile('spymaster')]
  const next = applyCapture(state, { board, hand })
  assert.deepEqual(next.hand.map((c) => c.id), ['path', 'spymaster'])
  assert.equal(next.encounter.kind, 'altar')
  assert.deepEqual(reload(next).encounter, next.encounter)
  assert.deepEqual(reload(next).hand.map((c) => c.id), ['path', 'spymaster'])

  for (const chamber of [tile('sacrifice', 3), null]) {
    const spent = applyCapture(state, { board: { ...board, 67: chamber ?? tile('path') }, hand })
    assert.equal(spent.encounter ?? null, null)
    assert.equal(spent.hand.length, 2)
  }
  const marked = { ...next, encounter: { ...next.encounter, tiles: [58], review: true } }
  const { board: upgraded } = planEncounter(marked)
  const finished = { ...marked, ...applyEncounter(marked, upgraded) }
  assert.equal(finished.encounter, null)
  assert.deepEqual(finished.hand.map((c) => c.id), ['path', 'spymaster'])
  assert.equal(finished.phase, 'plan')
  const only = applyCapture(state, { board, hand: [tile('sacrificial')] })
  assert.equal(only.encounter.kind, 'altar')
  assert.deepEqual(only.hand, [])

  const closing = update({ ...state, board: Object.assign(state.board.slice(), board) })
  const after = applyCapture(closing, { hand })
  assert.equal(after.encounter ?? null, null)
  assert.equal(after.run.step, 'update')
  assert.deepEqual(after.hand.map((c) => c.id), ['path', 'spymaster'])
})

test('a screenshot shows which Spymasters already used Quipolatl', () => {
  const state = { ...initial(), phase: 'plan', atlasReady: true, inventory: ['upgrade'] }
  const lab = { id: 'alchemy', t: 2, upgraded: true }
  const board = { 76: tile('path'), 67: tile('path'), 66: { id: 'spymaster', t: 3 }, 58: lab }
  const target = (capture) => calculatePlan(reload(applyCapture(state, { board: capture }))).spend.map((s) => s.i)
  assert.deepEqual(target(board), [66])
  const used = { ...board, 66: { ...board[66], upgraded: true } }
  assert.deepEqual(target(used), [])
  const later = applyCapture(applyCapture(state, { board: used }), { board })
  assert.equal(later.board[66].upgraded, true)
  assert.equal(applyCapture(state, { board: { ...used, 66: { ...used[66], t: 1 } } }).board[66].upgraded, undefined)
})

function atConsole(change = {}) {
  const state = { ...initial(), phase: 'plan', atlasReady: false }
  for (const i of [67, 58, 49]) state.board[i] = tile('path')
  state.board[40] = tile('architect')
  const run = submitHand(state, state.board)
  return { ...state, ...run, encounter: newEncounter('console', false), ...change }
}
const offer = (...ids) => ({ items: ids.map((id) => id && tile(id)) })

test('a console screenshot fills in the offered cards and lit tiles in one undoable step', () => {
  const state = atConsole()
  const next = applyRewards(state, { board: {}, rewards: offer('access', 'reward', 'reward', null), lit: [0, 10] })
  assert.deepEqual(next.encounter.cards, [{ id: 'access' }, { id: 'reward' }, { id: 'reward' }])
  assert.deepEqual(next.encounter.tiles, [0, 10])
  assert.equal(next.encounter.review, false)
  assert.deepEqual(next.run, state.run)
  assert.deepEqual(state.encounter.cards, [])
  assert.deepEqual(restore(JSON.stringify(next)).encounter.cards, next.encounter.cards)
  assert.ok(planEncounter(next).moves.length)
})

test('the offered cards settle the level range and the biome passive', () => {
  const early = atConsole()
  early.encounter = { ...early.encounter, area: 'Present' }
  const read = (state, ...ids) => applyRewards(state, { rewards: offer(...ids), lit: [0] }).encounter
  assert.equal(read(early, 'reward', 'uniques').area, 'Present')
  assert.equal(read(early, 'reward', 'gems').area, 'Below 75')
  assert.equal(read(early, 'access').area, '75+')
  assert.equal(read(early, 'reward').secrets, false)
  const biome = read(early, 'Desert', 'reward')
  assert.equal(biome.secrets, true)
  assert.deepEqual(biome.cards, [{ id: 'Desert' }, { id: 'reward' }])
})

test('a console screenshot corrects the saved board but leaves unclear tiles alone', () => {
  const state = atConsole()
  state.board[57] = tile('garrison', 2)
  state.board[39] = tile('smithy')
  const board = { 57: null, 39: { id: 'golem', t: 1 }, 41: { id: 'garrison', t: 1 } }
  const next = applyRewards(state, { board, uncertain: [39], rewards: offer('reward'), lit: [57] })
  assert.equal(next.board[57], null)
  assert.equal(next.board[39].id, 'smithy')
  assert.equal(next.board[41].id, 'garrison')
  assert.deepEqual(next.encounter.tiles, [57])
  const cut = applyRewards(state, { board: { 49: null }, rewards: offer('reward'), lit: [0] })
  assert.equal(cut.board[49].id, 'path')
  assert.deepEqual(cut.encounter.cards, [{ id: 'reward' }])
})

test('an after-run edit on a tile the picture corrects is dropped, others stay', () => {
  const state = atConsole()
  state.run = { ...state.run, edits: { 57: tile('garrison'), 49: null } }
  state.board[57] = tile('smithy')
  const next = applyRewards(state, { board: { 57: null }, rewards: offer('reward'), lit: [57] })
  assert.deepEqual(next.run.edits, { 49: null })
  assert.deepEqual(Object.keys(state.run.edits), ['49', '57'])
})

test('cards or tiles missing from the picture keep what was entered by hand', () => {
  const state = atConsole()
  state.encounter = { ...state.encounter, cards: [{ id: 'gems' }], tiles: [3], review: true, picks: [0] }
  const cards = applyRewards(state, { rewards: offer('reward'), lit: [] }).encounter
  assert.deepEqual([cards.cards, cards.tiles, cards.review, cards.picks], [[{ id: 'reward' }], [3], false, undefined])
  assert.deepEqual(applyRewards(state, { rewards: null, lit: [1] }).encounter.cards, [{ id: 'gems' }])
  const cropped = { ...offer('reward'), partial: true }
  assert.deepEqual(applyRewards(state, { rewards: cropped, lit: [1] }).encounter.cards, [{ id: 'gems' }])
  assert.deepEqual(applyRewards(atConsole(), { rewards: cropped, lit: [1] }).encounter.cards, [{ id: 'reward' }])
})

test('a room seen on a tile marked earlier takes the mark away and survives a reload', () => {
  const state = atConsole()
  state.encounter = { ...state.encounter, cards: [{ id: 'gems' }], tiles: [3, 57] }
  const next = applyRewards(state, { board: { 57: tile('garrison') }, rewards: offer('reward'), lit: [] })
  assert.deepEqual(next.encounter.tiles, [3])
  assert.deepEqual(reload(next).encounter.tiles, [3])
})

test('pasting the console from Review records the finished turn with its medallions', () => {
  const state = { ...initial(), phase: 'review', hand: [tile('garrison')], inventory: ['upgrade', 'lock'] }
  state.board = atConsole().board
  const board = state.board.slice()
  board[57] = tile('garrison', 2)
  const plan = { board, moves: [], spend: [{ n: 0, i: 57 }], cards: [], skipped: [], reroll: false }
  const next = applyRewards(openedTurn(state, plan), { board: {}, rewards: offer('reward'), lit: [0] })
  assert.equal(next.turn, state.turn + 1)
  assert.equal(next.run.step, 'architect')
  assert.deepEqual(next.inventory, ['lock'])
  assert.equal(next.board[57].t, 2)
  assert.deepEqual(next.encounter.tiles, [0])
  assert.equal(openedTurn(state, { ...plan, reroll: true }), state)
})

test('rewards only open where the console can be used', () => {
  const picture = { rewards: offer('reward'), lit: [0] }
  const open = (change) => applyRewards(atConsole({ encounter: null, ...change }), picture)?.encounter?.kind
  assert.equal(open({}), 'console')
  assert.equal(open({ consoleUsed: true }), undefined)
  assert.equal(open({ redraw: 3 }), undefined)
  assert.equal(open({ run: { ...atConsole().run, step: 'atziri' } }), undefined)
  assert.equal(open({ encounter: newEncounter('altar', false) }), undefined)
  const setup = { ...initial(), board: atConsole().board }
  const next = applyCapture(setup, { board: { 0: null }, rewards: picture.rewards, lit: [0] })
  assert.deepEqual([next.phase, next.encounter.tiles, next.encounter.cards], ['plan', [0], [{ id: 'reward' }]])
})
