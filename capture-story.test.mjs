import test from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, atlasRules, forecast, paths, place, playMoves, reachable, start, tile } from './engine.mjs'
import { looseTiles } from './connections.mjs'
import { medallionRooms, offered } from './rooms.mjs'
import { applyEncounter, completeRun, demo, initial, medallionUse, planTurn, restore, submitHand } from './state.mjs'
import { newEncounter, planEncounter } from './encounters.mjs'
import { rebuild } from './connections.mjs'
import { finishTurn } from './visits.mjs'
import { understand } from './capture-story.mjs'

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
const hand = (...ids) => ids.map((id) => (typeof id === 'number' ? tile('path', 1, id) : tile(id)))
const photo = (board, cards, inventory, more = {}) => ({
  board: Object.fromEntries(board.map((c, i) => [i, c && { id: c.id, t: c.t, mask: c.mask }])),
  hand: cards,
  inventory,
  lit: [],
  ...more,
})
const facts = ({ board, hand, inventory, turn, waystones, pending, run, turnStart, farm, phase }) => ({
  board: board.map((c) => c && [c.id, c.t, c.mask]),
  hand,
  inventory,
  turn,
  waystones,
  pending,
  run,
  turnStart,
  history: farm.history,
  phase,
})
const reviewing = (layout, cards, inventory, more) => ({
  ...initial(),
  atlasReady: true,
  phase: 'review',
  skipReroll: true,
  turn: 7,
  board: temple(layout),
  hand: cards,
  inventory,
  ...more,
})
const farm = 'E5-E8:path D8:golem F8:garrison D7:commander A2:architect'
const fresh = hand('surgeon', 'vault', 5, 'corruption', 10, 'alchemy')

function button(state, plan, losses, cards, inventory) {
  const done = { ...state, ...finishTurn(state, plan) }
  const run = { ...done.run, step: 'update' }
  const board = afterRun(done.board, atlasRules(state)).board.slice()
  for (const i of losses) board[i] = null
  return { ...done, ...completeRun({ ...done, run }, board), hand: cards, inventory, phase: 'review' }
}

test('the next hand books the finished turn exactly once, like the buttons do', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 15), ['waystone', 'upgrade', 'reward'])
  const plan = planTurn(state)
  const losses = looseTiles(plan.board, reachable(plan.board)).filter((i) => plan.board[i].id !== 'architect').slice(0, 2)
  const expected = button(state, plan, losses, fresh, ['add:vault'])
  const { next, note } = understand(state, plan, photo(expected.board, fresh, ['add:vault']))
  assert.deepEqual(facts(next), facts(expected))
  assert.equal(note, 'Turn 7 done, 2 tiles lost.')
  assert.deepEqual([next.turn, next.waystones.active, next.farm.history.length], [8, 1, 1])
  const again = understand(next, planTurn(next), photo(expected.board, fresh, ['add:vault']))
  assert.equal(again.next, next)
  assert.match(again.note, /^Nothing new/)
})

test('a picture in the middle of a turn only takes over what is placed', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 'commander', 15), ['waystone', 'waystone', 'lock'])
  const plan = planTurn(state)
  assert.ok(plan.moves.length >= 2)
  const first = plan.moves.slice(0, 1)
  const board = playMoves(state, plan.cards, first)
  const left = state.hand.filter((_, n) => !first.some((m) => m.index === n))
  const { next, note } = understand(state, plan, photo(board, left, ['waystone', 'lock']))
  assert.equal(note, '1 card placed. Here’s what’s left.')
  assert.deepEqual([next.turn, next.run, next.phase, next.farm.history.length], [7, null, 'review', 0])
  assert.deepEqual(next.hand, left)
  assert.equal(next.turnStart, forecast(state.board).count)
  assert.deepEqual([next.waystones.active, next.inventory], [1, ['waystone', 'lock']], 'one Zantipi is used already')
  const rest = planTurn(next)
  const total = medallionUse(next, rest).added + next.waystones.active
  assert.equal(total, 2)
})

test('everything placed is still the same turn until new cards come', () => {
  const state = reviewing(farm, hand('garrison', 'armoury'), ['lock', 'upgrade'])
  const plan = planTurn(state)
  const bag = medallionUse(state, plan).inventory
  const left = plan.skipped.map((n) => state.hand[n])
  const { next } = understand(state, plan, photo(plan.board, left.length ? left : null, bag))
  assert.deepEqual([next.turn, next.run, next.phase], [7, null, 'review'])
  for (const { i, n } of plan.spend)
    if (state.inventory[n] === 'lock') assert.equal(next.board[i].locked, true, 'the protected tile stays protected')
  const later = planTurn(next)
  const { next: after } = understand(next, later, photo(plan.board, fresh, bag))
  assert.deepEqual([after.turn, after.farm.history.length, after.hand.length], [8, 1, 6])
})

test('a temple without cards books the run, the cards come with the next picture', () => {
  const state = reviewing(farm, hand('garrison', 'armoury'), [])
  const plan = planTurn(state)
  const left = plan.board.slice()
  left[plan.moves[0].i] = left[at('F8')] = null
  const { next, note } = understand(state, plan, photo(left, null, null))
  assert.deepEqual([next.turn, next.phase, next.run, next.hand, next.farm.history.length], [8, 'plan', null, [], 1])
  assert.equal(note, 'Turn 7 done, 2 tiles lost. Paste your new cards next.')
  const { next: cards } = understand(next, null, photo(left, fresh, ['lock']))
  assert.deepEqual([cards.turn, cards.phase, cards.farm.history.length, cards.inventory], [8, 'review', 1, ['lock']])
})

test('Puhuarte brings new cards in the same turn', () => {
  const state = reviewing(farm, hand('garrison', 5, 10, 'synth'), ['reroll', 'lock'], { skipReroll: false })
  const plan = planTurn(state)
  const placed = plan.moves.slice(0, 1)
  const board = playMoves(state, plan.cards, placed)
  const cards = hand('vault', 'alchemy', 'surgeon').slice(0, 4 - placed.length)
  const { next, note } = understand(state, plan, photo(board, cards, ['lock']))
  assert.deepEqual([next.turn, next.run, next.inventory, next.hand.length], [7, null, ['lock'], cards.length])
  assert.match(note, /Puhuarte/)
  assert.notEqual(next.turnStart, null)
})

test('one misread card or tile does not start a new turn', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 'synth', 15, 'vault', 'smithy'), ['lock'])
  const plan = planTurn(state)
  const cards = [tile('surgeon'), ...state.hand.slice(1)]
  assert.equal(understand(state, plan, photo(state.board, cards, ['lock'])).next.turn, 7)
  const board = state.board.slice()
  board[at('F8')] = null
  assert.equal(understand(state, plan, photo(board, state.hand, ['lock'])).next.turn, 7)
  assert.equal(understand(state, plan, photo(state.board, fresh, ['lock'])).next.turn, 8, 'six other cards do')
})

test('new rewards or a moved Architect mean he is down, and nothing is booked twice', () => {
  const layout = 'E6-E8:path D8:golem F8:garrison D7:commander F7:armoury E5:architect'
  const state = reviewing(layout, [], ['extra'], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  const after = plan.board.slice()
  after[at('E5')] = null
  after[at('D2')] = tile('architect')
  after[at('E4')] = tile('reward')
  after[at('F8')] = null
  const { next, note } = understand(state, plan, photo(after, fresh, []))
  assert.equal(note, 'Turn 7 done, Architect down, 1 tile lost.')
  assert.deepEqual(next.board.map((c) => c?.id ?? null), after.map((c) => c?.id ?? null))
  assert.deepEqual([next.turn, next.run, next.consoleUsed, next.board.filter((c) => c?.extra).length], [8, null, false, 0])
})

test('Atziri counts as defeated when the turn told him to fight her', () => {
  const layout = 'E2-E8:path E1:garrison D2:access D8:golem F8:garrison D7:commander F7:armoury A9:architect'
  const state = reviewing(layout, [], [], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  assert.equal(finishTurn(state, plan).run.step, 'atziri')
  const after = plan.board.slice()
  after[at('D2')] = after[at('F8')] = null
  const { next, note } = understand(state, plan, photo(after, fresh, []))
  assert.equal(next.rushed, true)
  assert.match(note, /^Turn 7 done, Atziri down, 2 tiles lost/)
})

test('a skipped boss stays where he is and is not counted', () => {
  const state = reviewing(farm.replace('A2:', 'E4:'), hand('garrison'), [])
  const plan = planTurn(state)
  assert.equal(finishTurn(state, plan).run.step, 'architect')
  const after = plan.board.slice()
  after[at('F8')] = null
  const { next, note } = understand(state, plan, photo(after, fresh, []))
  assert.equal(next.board[at('E4')].id, 'architect')
  assert.equal(note, 'Turn 7 done, 1 tile lost.')
})

test('pasting works on every screen after Done in game', () => {
  const state = reviewing(farm.replace('A2:', 'E4:'), hand('garrison', 'armoury'), ['lock'])
  const plan = planTurn(state)
  const direct = understand(state, plan, photo(plan.board.with(at('F8'), null), fresh, []))
  const boss = { ...state, ...finishTurn(state, plan) }
  assert.equal(boss.run.step, 'architect')
  const cleared = { ...boss, run: { ...boss.run, step: 'update', edits: { [at('D7')]: null } } }
  for (const [where, now] of [['boss', boss], ['after the run', cleared]]) {
    const { next } = understand(now, null, photo(plan.board.with(at('F8'), null), fresh, []))
    assert.deepEqual(facts(next), facts(direct.next), where)
  }
  const blurred = understand(boss, null, photo(plan.board, null, ['lock', null])).next.inventory
  assert.deepEqual(blurred, boss.inventory, 'an unreadable medallion never lands in the bag')
  const waiting = understand(boss, null, photo(plan.board, null, null))
  assert.deepEqual([waiting.next.turn, !!waiting.next.run], [8, true])
  assert.match(waiting.note, /Run it/)
})

test('rewards solved at the console count as placed', () => {
  const layout = 'E6-E8:path D8:golem F8:garrison D7:commander F7:armoury E5:architect'
  const state = reviewing(layout, [], [], { rush: true, atlasReady: false })
  const done = { ...state, ...finishTurn(state, planTurn(state)) }
  const encounter = { ...newEncounter('console', false), area: '75+', cards: [{ id: 'access' }, { id: 'reward' }], tiles: [at('D2'), at('F3')], review: true }
  const console = { ...done, encounter }
  const plan = planEncounter(console)
  assert.ok(plan.moves.length)
  const placed = { ...console, ...applyEncounter(console, plan.board) }
  const closed = placed.board.slice()
  closed[at('E5')] = closed[at('F8')] = null
  closed[at('B1')] = tile('architect')
  const { next } = understand(console, plan, photo(closed, fresh, []))
  assert.deepEqual([next.turn, next.encounter, next.run], [8, null, null])
  assert.ok(next.board.some((c) => c?.id === 'access'))
})

test('a temple that has nothing to do with the last one is taken over without a loss sample', () => {
  const state = reviewing(farm, hand('garrison'), [], { farm: { ...initial().farm, history: [{ before: 3, sent: 4, kept: 4 }] } })
  const other = temple('E3-E8:path D3:garrison C3:commander B3:garrison F4:smithy G4:golem D5:armoury C5:garrison F6:alchemy G6:thaumaturge H6:vault D9:garrison C9:synth I1:architect')
  const { next, note } = understand(state, planTurn(state), photo(other, fresh, ['lock']))
  assert.match(note, /Some turns are missing/)
  assert.equal(next.farm.history.length, 1)
  assert.deepEqual(next.board.map((c) => c?.id ?? null), other.map((c) => c?.id ?? null))
})

test('the first picture sets up the temple and goes straight to the plan', () => {
  const { next, note } = understand(initial(), null, photo(temple(farm), fresh, ['lock']))
  assert.deepEqual([next.phase, next.turn, next.hand.length, next.inventory], ['review', 1, 6, ['lock']])
  assert.equal(note, 'Read 9 tiles, 6 cards and 1 medallion.')
  const bare = understand(initial(), null, photo(temple(farm), null, null))
  assert.equal(bare.next.phase, 'plan')
  assert.equal(bare.note, 'Read 9 tiles. Paste your new cards next.')
})

test('a step that is done stays done when the cursor covers it', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 'commander', 15), ['lock'], { snake: false })
  const plan = planTurn(state)
  const [first] = plan.moves
  const board = playMoves(state, plan.cards, [first])
  const left = state.hand.filter((_, n) => n !== first.index)
  const picture = photo(board, left, ['lock'])
  for (const near of [first.i, first.i - 1, first.i + 1, first.i + 9]) delete picture.board[near]
  const { next, note, plan: rest } = understand(state, plan, picture)
  assert.equal(note, '1 card placed. Here’s what’s left.')
  assert.deepEqual(next.board.map((c) => c && [c.id, c.t]), board.map((c) => c && [c.id, c.t]))
  assert.equal(rest.moves.length, plan.moves.length - 1)
})

test('empty lists mean the cards and medallions are gone, missing lists are named', () => {
  const state = reviewing(farm, hand('garrison', 'armoury'), ['lock', 'upgrade'])
  const plan = planTurn(state)
  const done = understand(state, plan, photo(plan.board, [], []))
  assert.deepEqual([done.next.hand, done.next.inventory, done.next.turn], [[], [], 7])
  assert.equal(done.plan.moves.length + done.plan.spend.length, 0, 'nothing is left to do')
  const cropped = understand(state, plan, photo(plan.board, null, null))
  assert.deepEqual(cropped.next.hand, [], 'both cards stand on the board')
  assert.match(cropped.note, /Your medallions weren’t in the picture\.$/)
  const same = understand(state, plan, photo(state.board, null, null))
  assert.equal(same.note, 'Nothing new since your last screenshot. Your cards and medallions weren’t in the picture.')
})

test('only an unknown spot is worth a question', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 'vault', 5), ['lock', 'upgrade'])
  const plan = planTurn(state)
  const seen = (board) => Object.fromEntries(Object.entries({ ...photo(state.board).board, ...board }).filter(([, c]) => c !== undefined))
  const blurred = (board, more) => ({ ...photo(state.board, state.hand, state.inventory), ...more, board: seen(board) })
  const known = [
    { uncertain: [at('F8')], board: { [at('F8')]: { id: 'transcendent', t: 2 } }, rivals: { [at('F8')]: 'garrison' } },
    { uncertain: [at('D8')], board: { [at('D8')]: { id: 'golem', t: null } } },
    { uncertain: [at('B2'), 76], board: { [at('B2')]: undefined, 76: undefined } },
    { hand: [state.hand[0], null, ...state.hand.slice(2)] },
    { inventory: ['lock', null] },
  ]
  for (const { board, ...more } of known) {
    const { next, note, ask } = understand(state, plan, blurred(board, more))
    assert.equal(ask, undefined)
    assert.deepEqual([next, note], [state, 'Nothing new since your last screenshot.'], JSON.stringify(more))
  }
  const [b2, garrison] = [at('B2'), { id: 'garrison', t: 1 }]
  const unknown = blurred({ [b2]: garrison }, { uncertain: [b2], rivals: { [b2]: 'transcendent' } })
  assert.deepEqual(understand(state, plan, unknown).ask, [['board', b2]])
  const answered = { ...unknown, uncertain: [], board: { ...unknown.board, [b2]: null } }
  assert.equal(understand(state, plan, answered).next, state)
  const first = { ...photo(state.board, [state.hand[0], null], ['lock', null]), uncertain: [at('F8'), 76] }
  delete first.board[at('F8')]
  delete first.board[76]
  assert.deepEqual(understand(initial(), null, first).ask, [['board', at('F8')], ['hand', 1], ['inventory', 1]])
})

test('a room without a readable tier gets the one its neighbors give it', () => {
  const state = initial()
  const picture = photo(temple(farm), fresh, [])
  picture.board[at('F8')] = { id: 'garrison', t: null }
  picture.board[at('F7')] = { id: 'armoury', t: 1 }
  const { next } = understand(state, null, { ...picture, uncertain: [at('F8')] })
  assert.equal(next.board[at('F8')].t, 2, 'an Armoury next to it')
})

test('a picture that only shows rebuilt Paths counts as news', () => {
  const state = reviewing(farm, hand('garrison', 5), [])
  const plan = planTurn(state)
  const picture = photo(state.board, state.hand, [])
  picture.board[at('E5')] = { ...picture.board[at('E5')], converted: true }
  const { next, note } = understand(state, plan, picture)
  assert.equal(note, 'Updated from your screenshot.')
  assert.equal(next.board[at('E5')].converted, rebuild(tile('path')).converted)
})

test('told to fight is no proof, he only counts as defeated when he moved or left rewards', () => {
  const state = reviewing('E6-E8:path D8:golem F8:garrison D7:commander F7:armoury E5:architect', [], [], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  const alive = understand(state, plan, photo(plan.board.with(at('F8'), null), fresh, []))
  assert.equal(alive.note, 'Turn 7 done, 1 tile lost.')
  const moved = photo(plan.board.with(at('E5'), null), fresh, [])
  delete moved.board[at('B3')]
  const hidden = understand(state, plan, { ...moved, uncertain: [at('B3')] })
  assert.equal(hidden.next.board[at('B3')].id, 'architect', 'the one tile nobody can read')
  assert.match(hidden.note, /Architect down/)
})

test('a tooltip over a room after the run names it', () => {
  const state = reviewing(farm, hand('garrison'), [])
  const plan = planTurn(state)
  const picture = photo(plan.board, fresh, [])
  delete picture.board[at('D8')]
  const { next, note } = understand(state, plan, { ...picture, hidden: [at('D8'), at('A9')] })
  assert.equal(next.board[at('D8')].id, 'golem')
  assert.equal(note, 'Turn 7 done, nothing lost. The picture doesn’t show D8. If you lost it, paste again without the tooltip.')
})

const consoleLayout = 'E6-E8:path D8:golem F8:garrison D7:commander F7:armoury E5:architect'
const offer = (cards, lit, board, inventory = null) => ({
  ...photo(board, null, inventory),
  rewards: cards && { items: cards.map((id) => tile(id)), partial: false },
  lit: lit.map(at),
})

test('rewards are ticked off one by one and the rest stays as it was', () => {
  const state = reviewing(consoleLayout, [], [], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  const cards = ['reward', 'access', 'gems', 'reward']
  const read = understand(state, plan, offer(cards, ['D2', 'F3', 'D6'], plan.board))
  assert.equal(read.note, 'Read 4 rewards and 3 lit tiles.')
  assert.equal(read.next.encounter.review, true)
  let now = read.next
  const board = plan.board.slice()
  const told = planEncounter(now).moves
  assert.ok(told.length > 1)
  for (const [n, { i, card }] of told.entries()) {
    board[i] = tile(card.id)
    cards.splice(cards.indexOf(card.id), 1)
    const { next, note } = understand(now, planEncounter(now), offer(cards, [], board))
    if (n + 1 < told.length) {
      assert.equal(note, '1 reward placed. Here’s what’s left.')
      assert.deepEqual(planEncounter(next).moves, told.slice(n + 1))
      assert.deepEqual(planEncounter(restore(JSON.stringify(next))).moves, told.slice(n + 1))
      assert.match(understand(next, planEncounter(next), offer(cards, [], board)).note, /^Nothing new/)
    } else assert.equal(note, 'Rewards placed. Close the temple, then paste your next cards.')
    now = next
  }
  assert.deepEqual([now.encounter, now.consoleUsed, now.run.step], [null, true, 'update'])
  assert.deepEqual(now.run.rewards.slice().sort(), told.map((m) => m.i).sort())
  const closed = board.with(at('E5'), null).with(at('B1'), tile('architect')).with(at('F8'), null)
  const { next, note } = understand(now, null, photo(closed, fresh, []))
  assert.equal(note, 'Turn 7 done, Architect down, 1 tile lost.')
  assert.deepEqual(next.board.map((c) => c?.id ?? null), closed.map((c) => c?.id ?? null))
})

test('a first look at his console takes the temple as it stands, and a later visit starts over', () => {
  const standing = temple(consoleLayout + ' B2:gems H7:reward')
  const { next, note } = understand(initial(), null, offer(['reward', 'access'], ['D2', 'F3'], standing, ['lock', 'reroll']))
  assert.equal(note, 'Read 2 rewards and 2 lit tiles.')
  assert.deepEqual([next.encounter.placed, next.board[at('B2')].id, next.inventory], [undefined, 'gems', ['lock', 'reroll']])
  const later = standing.with(at('D8'), null).with(at('C5'), tile('smithy'))
  const again = understand(next, planEncounter(next), offer(['tablets', 'reward', 'gems'], ['C2', 'A4'], later, ['lock']))
  assert.equal(again.note, 'Read 3 rewards and 2 lit tiles.')
  assert.deepEqual([again.next.encounter.cards.length, again.next.encounter.placed, again.next.inventory], [3, undefined, ['lock']])
  assert.equal(again.next.board[at('C5')].id, 'smithy')
})

test('rewards from the last visit are no news at the next one', () => {
  const board = temple(consoleLayout)
  const { next } = understand(initial(), null, offer(['reward', 'access', 'gems'], ['D2', 'F3', 'D6'], board))
  const later = board.with(at('D2'), tile('reward')).with(at('F3'), tile('gems'))
  const again = understand(next, planEncounter(next), offer(['tablets', 'uniques', 'augments'], ['C2', 'A4', 'B5'], later))
  assert.deepEqual([again.note, again.next.encounter.placed], ['Read 3 rewards and 3 lit tiles.', undefined])
})

test('the second vault stays where it was announced', () => {
  const board = temple('D5:path D6:path E5-E8:path D7:garrison E4:architect')
  const cards = ['access', 'reward', 'reward', 'tablets'].map((id) => ({ id }))
  const encounter = { ...newEncounter('console', true), cards, tiles: ['C6', 'C7', 'F7'].map(at), review: true }
  const state = { ...initial(), atlasReady: true, phase: 'plan', board, encounter }
  const { moves } = planEncounter(state)
  assert.deepEqual(moves.map((m) => m.i), [at('C6'), at('C7')])
  const { next } = understand(state, planEncounter(state), offer(['access', 'reward', 'tablets'], [], board.with(at('C6'), tile('reward'))))
  assert.deepEqual(planEncounter(next).moves, moves.slice(1))
})

test('a reward on another tile changes the rest, and rewards placed before the first picture count', () => {
  const state = reviewing(consoleLayout, [], [], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  const { next } = understand(state, plan, offer(['reward', 'access', 'gems'], ['D2', 'F3', 'D6'], plan.board))
  const other = ['D2', 'F3', 'D6'].map(at).find((i) => planEncounter(next).moves.every((m) => m.i !== i || m.card.id !== 'gems'))
  const board = plan.board.with(other, tile('gems'))
  const later = understand(next, planEncounter(next), offer(['reward', 'access'], [], board)).next
  assert.ok(planEncounter(later).moves.every((m) => m.i !== other && m.card.id !== 'gems'))
  const late = understand(state, plan, offer(null, [], board))
  assert.equal(late.note, 'Rewards placed. Close the temple, then paste your next cards.')
  assert.deepEqual(late.next.run.rewards, [other])
})

test('lit tiles during a turn come from a medallion, not from his console', () => {
  const state = reviewing(consoleLayout, hand('garrison'), ['add:golem'], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  for (const cards of [null, []]) {
    const { next } = understand(state, plan, { ...photo(state.board, cards, ['add:golem']), lit: [at('D6')] })
    assert.deepEqual([next.encounter, next.turn], [null, 7])
  }
})

test('several turns without the solver start over from the picture', () => {
  const state = reviewing(farm, hand('garrison'), [], { waystones: { active: 3, limit: 8, remaining: 5 } })
  const other = temple('E3-E8:path D3:garrison C3:commander B3:garrison F4:smithy G4:golem D5:armoury C5:garrison F6:alchemy G6:thaumaturge H6:vault A2:architect')
  const { next, note } = understand(state, planTurn(state), photo(other, fresh, []))
  assert.equal(note, 'Some turns are missing, so this starts from your temple as it is now.')
  assert.deepEqual([next.pending, next.farm.history, next.begun, next.phase], [null, [], null, 'review'])
})

test('a screenshot that was already used changes nothing', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 15), ['lock'])
  const first = photo(state.board, state.hand, ['lock'])
  const start = understand({ ...state, phase: 'plan', hand: [] }, null, first).next
  const plan = planTurn(start)
  const second = photo(plan.board.with(at('F8'), null), fresh, [])
  const { next } = understand(start, plan, second)
  assert.equal(next.turn, 8)
  const used = 'You already used this screenshot. Take a new one.'
  assert.deepEqual(understand(next, planTurn(next), first), { next, note: used })
  assert.match(understand(next, planTurn(next), second).note, /^Nothing new/)
  const done = restore(JSON.stringify({ ...start, ...finishTurn(start, plan) }))
  assert.deepEqual(understand(done, null, first), { next: done, note: used }, 'still on the clipboard after Done in game')
  const wrong = { ...next, board: next.board.with(at('D8'), null) }
  assert.equal(understand(wrong, planTurn(wrong), second).next.board[at('D8')].id, 'golem', 'repairs what he changed by hand')
})

test('tapping Cards or Edit does not lose the turn, typed cards are no turn', () => {
  const state = reviewing(farm, [], ['lock'])
  const { next } = understand(state, planTurn(state), photo(state.board, fresh, ['lock']))
  const played = photo(planTurn(next).board, hand('vault', 'golem', 5, 10, 'synth', 'smithy'), ['lock'])
  for (const phase of ['review', 'plan', 'setup']) {
    const later = understand({ ...next, phase }, null, played).next
    assert.deepEqual([later.turn, later.phase, later.farm.history.length], [next.turn + 1, 'review', next.farm.history.length + 1], phase)
  }
  const placed = understand(next, planTurn(next), photo(planTurn(next).board, [], ['lock'])).next
  assert.deepEqual([placed.hand, placed.turn], [[], next.turn])
  assert.equal(understand({ ...placed, phase: 'plan' }, null, played).next.turn, next.turn + 1, 'every card was down already')
  const redrawn = { ...placed, ...submitHand(placed, placed.board, true), redraw: 5 }
  assert.equal(understand(redrawn, null, photo(placed.board, fresh.slice(0, 5), ['lock'])).next.turn, next.turn, 'waiting for new cards from Puhuarte')
  const typed = { ...reviewing(farm, hand('garrison'), []), phase: 'plan' }
  assert.equal(understand(typed, null, photo(typed.board, fresh, [])).next.turn, 7)
})

test('cards he typed himself never book a turn by mistake', () => {
  const typing = (cards, more) => ({ ...reviewing(farm, cards, ['lock']), typed: true, solved: true, ...more })
  const whole = photo(temple(farm), fresh, ['lock'])
  const turnAfter = (state, picture) => understand(state, state.phase === 'review' ? planTurn(state) : null, picture).next.turn
  assert.equal(turnAfter(typing(fresh.slice(0, 2)), whole), 7, 'two of six, then the whole hand')
  assert.equal(turnAfter(typing([...fresh.slice(1), tile('smithy')]), whole), 7, 'one typo, another order')
  const half = typing(hand('garrison', 'armoury'))
  const plan = planTurn(half)
  assert.equal(plan.moves.length, 2)
  assert.equal(turnAfter(half, photo(plan.board, hand('vault', 5, 10, 'synth'), ['lock'])), 7, 'both placed, four cards he never typed')
  assert.equal(turnAfter(half, photo(plan.board, fresh, ['lock'])), 8, 'both placed and six new cards')
  assert.equal(turnAfter(typing(hand('garrison', 'armoury', 'commander', 'smithy', 'golem', 'synth')), whole), 8, 'nothing he typed is left')
  assert.equal(turnAfter({ ...typing(hand('surgeon')), board: temple(farm + ' D6:vault C8:synth') }, whole), 8, 'his one card came again, but two rooms are gone')
  const corrected = understand(typing(fresh.slice(0, 2)), planTurn(typing(fresh.slice(0, 2))), whole).next
  assert.deepEqual([corrected.typed, corrected.solved, corrected.hand], [false, true, fresh], 'from now on the picture counts')
  const waiting = { ...typing(fresh.slice(0, 2)), phase: 'plan', solved: false }
  assert.equal(turnAfter(waiting, whole), 7, 'cards he was still typing')
})

test('cards and medallions he never typed still count for the turn', () => {
  const whole = hand('garrison', 'armoury', 'smithy', 15, 'alchemy', 'commander')
  const typing = (cards) => ({ ...reviewing(farm, cards, []), typed: true, solved: true })
  const shown = (state, bag) => {
    const { next, note, plan } = understand(state, planTurn(state), photo(state.board, whole, bag))
    assert.deepEqual([next.turn, next.hand, next.typed, note], [7, whole, false, 'Updated from your screenshot.'])
    const { moves, spend } = plan ?? planTurn(next)
    return { moves, spend }
  }
  const told = (bag) => {
    const { moves, spend } = planTurn(reviewing(farm, whole, bag))
    return { moves, spend }
  }
  assert.equal(told([]).moves.length, 6)
  for (const typed of [whole.slice(0, 2), whole.slice(0, 5), []])
    assert.deepEqual(shown(typing(typed), []), told([]), typed.length + ' cards typed')
  assert.equal(told(['upgrade']).spend.length, 1)
  assert.deepEqual(shown(typing(whole), ['upgrade']), told(['upgrade']))
  assert.deepEqual(shown({ ...typing(whole), typed: false }, ['upgrade']), told(['upgrade']), 'the first picture cut the medallions off')
  const read = reviewing(farm, whole, ['reward', 'extra'])
  const misread = understand(read, planTurn(read), photo(read.board, whole, ['reward', 'waystone'])).next
  assert.deepEqual([misread.inventory, !!misread.begun], [['reward', 'waystone'], true], 'one other medallion doesn’t start the turn over')
})

test('a picture that matches the typed cards counts from then on', () => {
  const cards = hand('garrison', 'armoury', 'smithy', 15, 'alchemy', 'commander')
  const typed = { ...reviewing(farm, cards, []), typed: true, solved: true }
  const plan = planTurn(typed)
  const same = understand(typed, plan, photo(typed.board, cards, []))
  assert.deepEqual([same.next.typed, same.next.hand, same.note], [false, cards, 'Your cards match the screenshot.'])
  assert.equal(same.plan, plan)
  assert.equal(understand(typed, plan, photo(typed.board, null, [])).next, typed, 'a picture without cards says nothing about them')
  const later = photo(temple('E5-E8:path D8:golem A2:architect'), [...cards.slice(0, 4), ...hand('synth', 'surgeon')], [])
  assert.equal(understand(same.next, plan, later).next.turn, 8, 'four cards came again and two rooms are gone')
})

test('his first picture after the example starts his own temple', () => {
  const example = { ...demo(), rush: true, phase: 'review', solved: true, turn: 2, farm: { ...demo().farm, history: [{ before: 1, sent: 2, kept: 2 }] } }
  const own = temple(farm)
  const { next, note } = understand(example, planTurn(example), photo(own, fresh, ['lock']))
  assert.equal(note, 'Read 9 tiles, 6 cards and 1 medallion.')
  assert.deepEqual([next.turn, next.example, next.phase, next.farm.history, next.rush, next.inventory], [1, false, 'review', [], true, ['lock']])
  assert.deepEqual(next.board.map((c) => c?.id ?? null), own.map((c) => c?.id ?? null))
  const visit = understand(example, null, offer(['reward', 'access'], ['D2', 'F3'], temple(consoleLayout)))
  assert.deepEqual([visit.note, visit.next.encounter.placed], ['Read 2 rewards and 2 lit tiles.', undefined])
  assert.equal(restore(JSON.stringify(demo())).example, true)
})

test('a temple of another character is not a turn with many losses', () => {
  const layout = 'E4-E8:path D8:golem F8:garrison D7:commander F6:armoury G6:smithy D5:vault A2:architect'
  const state = reviewing(layout, hand('garrison'), ['lock'], { waystones: { active: 4, limit: 6, remaining: 3 } })
  const other = temple('D9:path C9-C5:path B5:golem B6:garrison A6:commander D5:synth D6:surgeon H4:alchemy I4:thaumaturge I1:architect')
  const { next, note } = understand(state, planTurn(state), photo(other, fresh, null))
  assert.match(note, /^Read \d+ tiles and 6 cards\.$/)
  assert.deepEqual([next.turn, next.inventory, next.farm.history.length], [7, [], 0])
  assert.deepEqual(next.waystones, { active: 0, limit: 6, remaining: 10 })
})

test('rooms he never placed are not lost, and cards he put elsewhere are not missing turns', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 'commander', 15), [])
  const plan = planTurn(state)
  assert.ok(plan.moves.length > 2)
  const none = understand(state, plan, photo(state.board, fresh, []))
  assert.equal(none.note, 'Turn 7 done, nothing lost.')
  assert.deepEqual(none.next.farm.history, [{ before: 3, sent: 3, kept: 3 }])
  const free = ['C8', 'F6', 'F7', 'D6', 'D7', 'F5', 'D5'].map(at).filter((i) => !state.board[i] && plan.moves.every((m) => m.i !== i))
  const other = state.board.with(free[0], tile('garrison')).with(free[1], tile('armoury'))
  const moved = understand(state, plan, photo(other, fresh, []))
  assert.match(moved.note, /^Turn 7 done, /)
  assert.deepEqual([moved.next.turn, moved.next.farm.history.length], [8, 1])
})

test('one visit to his console is one turn, whatever the pictures show', () => {
  const state = reviewing(consoleLayout, hand('garrison', 'armoury', 'smithy', 'golem'), [], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  assert.ok(plan.moves.length > 1)
  const cards = ['access', 'reward', 'gems']
  for (const [name, pictures] of [
    ['nothing placed', [offer(cards, ['D2', 'F3', 'D6'], state.board)]],
    ['no card selected', [offer(cards, [], plan.board), offer(cards, ['D2', 'F3', 'D6'], plan.board)]],
    ['a tooltip on a lit tile', [offer(cards, ['D2', 'F3'], plan.board), offer(cards, ['D2', 'F3', 'D6'], plan.board)]],
  ]) {
    let now = state
    for (const picture of pictures) now = understand(now, now.phase === 'review' ? planTurn(now) : null, picture).next
    assert.deepEqual([now.turn, now.encounter.review, now.encounter.tiles.length], [8, true, 3], name)
    const closed = pictures[0].board
    const board = Array.from({ length: 81 }, (_, i) => closed[i] ?? null).with(at('E5'), null).with(at('B1'), tile('architect'))
    const { next } = understand(now, planEncounter(now), photo(board, fresh, []))
    assert.deepEqual([next.turn, next.farm.history.length, next.run], [8, 0, null], name)
  }
})

test('new medallions after Puhuarte mean the temple was run', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 'synth', 'smithy', 'vault', 'golem'), ['reroll'])
  const plan = planTurn(state)
  const cards = hand('path', 'surgeon', 'corruption', 'alchemy', 'thaumaturge', 'commander').map((c) => (c.id === 'path' ? tile('path', 1, 5) : c))
  assert.equal(understand(state, plan, photo(state.board, cards, [])).next.turn, 7)
  assert.equal(understand(state, plan, photo(state.board, cards, ['lock', 'upgrade'])).next.turn, 8)
})

test('the same six cards again are still a new hand', () => {
  const state = reviewing(farm, hand('garrison', 'armoury', 'commander', 'smithy', 'golem', 15), [])
  const plan = planTurn(state)
  assert.ok(plan.moves.length > 4)
  assert.equal(understand(state, plan, photo(plan.board, state.hand, [])).next.turn, 8)
})

test('a new hand that happens to look like the old one is still a new hand', () => {
  const known = understand(initial(), null, photo(temple(farm), hand('garrison', 'armoury', 'surgeon', 'vault', 'smithy', 15), [])).next
  const plan = planTurn(known)
  assert.ok(plan.moves.length > 1)
  const [kept, ...lost] = plan.moves
  const board = playMoves(known, plan.cards, [kept])
  assert.ok(lost.length)
  const alike = hand('smithy', 'vault', 'surgeon', 'garrison', 'corruption')
  const { next, note } = understand(known, plan, photo(board, alike, []))
  assert.deepEqual([next.turn, next.hand], [2, alike], note)
  const drop = understand(known, plan, photo(board, known.hand.slice(1).with(2, tile('corruption')), ['lock']))
  assert.equal(drop.next.turn, 2, 'medallions only drop during a run')
  const misread = known.hand.filter((_, n) => n !== kept.index).with(1, tile('corruption'))
  assert.equal(understand(known, plan, photo(board, misread, [])).next.turn, 1, 'one misread card, everything else in its old order')
  const twin = known.hand.with(0, known.hand[4])
  assert.equal(understand(known, plan, photo(temple(farm), twin, [])).next.turn, 1, 'a misread card that equals a later one')
  const typed = { ...known, typed: true, hand: known.hand.slice().reverse() }
  const typo = photo(temple(farm), known.hand.with(3, tile('corruption')), [])
  assert.equal(understand(typed, planTurn(typed), typo).next.turn, 1, 'cards he typed in have no order')
})

test('a new hand he already started to place is a new turn', () => {
  const known = understand(initial(), null, photo(temple(farm), hand('garrison', 'armoury', 'commander', 'vault', 5, 15), ['lock'])).next
  const plan = planTurn(known)
  const board = plan.board.with(at('A9'), tile('surgeon')).with(at('B9'), tile('corruption'))
  const { next, note } = understand(known, plan, photo(board, hand('alchemy', 'thaumaturge', 'synth', 10), ['lock']))
  assert.match(note, /^Turn 1 done, /)
  assert.deepEqual([next.turn, next.hand.length, next.phase], [2, 4, 'review'])
  const [one, two] = plan.moves
  const some = playMoves(known, plan.cards, [one, two]).with(at('A9'), tile('surgeon')).with(at('B9'), tile('corruption'))
  const left = known.hand.filter((_, n) => n !== one.index && n !== two.index).slice(0, 2)
  assert.equal(understand(known, plan, photo(some, left, ['lock'])).next.turn, 2, 'two rooms nobody had in his hand')
})

test('a Garrison that turned into Barracks counts as placed', () => {
  const state = reviewing(farm.replace('D7:commander', 'D7:spymaster'), hand('garrison', 'vault'), [])
  const plan = planTurn(state)
  const board = playMoves(state, [tile('garrison')], [{ index: 0, i: at('C7') }])
  assert.equal(board[at('C7')].id, 'legion')
  assert.deepEqual(understand(state, plan, photo(board, null, [])).next.hand.map((c) => c.id), ['vault'])
})

test('a Zantipi thrown away is not an active modifier', () => {
  const state = reviewing(farm, hand('garrison'), ['waystone'], { waystones: { active: 2, limit: 2, remaining: 9 } })
  const { next } = understand(state, planTurn(state), photo(state.board, state.hand, []))
  assert.deepEqual([next.waystones.active, next.inventory], [2, []])
})

test('rewards prove the kill even when he stayed, two covered tiles prove nothing', () => {
  const state = reviewing(consoleLayout, [], [], { rush: true, atlasReady: false })
  const plan = planTurn(state)
  const stayed = understand(state, plan, photo(plan.board.with(at('D2'), tile('reward')), fresh, []))
  assert.match(stayed.note, /Architect down/)
  const covered = photo(plan.board.with(at('D2'), tile('reward')), fresh, [])
  delete covered.board[at('E5')]
  assert.match(understand(state, plan, covered).note, /Architect down/, 'nobody can see him')
  const gone = photo(plan.board.with(at('E5'), null), fresh, [])
  for (const cell of ['B3', 'C3']) delete gone.board[at(cell)]
  const { next } = understand(state, plan, { ...gone, uncertain: [at('B3')], hidden: [at('C3')] })
  assert.ok(next.board.every((c) => c?.id !== 'architect'))
})

test('a Path that takes new ones keeps that proof in the next picture', () => {
  const state = reviewing(farm, hand('garrison', 5), [])
  const plan = planTurn(state)
  const path = plan.moves.find((m) => plan.cards[m.index].id === 'path') ?? { i: at('E4') }
  const board = place(state.board, path.i, tile('path', 1, 5))
  const once = understand(state, plan, photo(board, [state.hand[0]], [])).next
  assert.equal(once.board[path.i].proven, true)
  const twice = understand(once, planTurn(once), photo(place(board, at('C8'), tile('vault')), [state.hand[0]], [])).next
  assert.equal(twice.board[path.i].proven, true)
})

function dice(seed) {
  let s = seed * 7919 + 13
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  return { next, pick: (list) => list[Math.floor(next() * list.length)] }
}

test('placing told rewards in any order never changes where the others go', () => {
  const { next: roll, pick } = dice(11)
  const kinds = ['reward', 'gems', 'augments', 'tablets', 'uniques', 'extraction']
  let changes = 0
  for (let n = 0; n < 120; n++) {
    const board = temple(consoleLayout)
    for (let k = 0; k < 8; k++) board[pick([...board.keys()].filter((i) => !board[i]))] = tile(pick(['vault', 'smithy', 'path', 'golem']))
    const free = [...board.keys()].filter((i) => !board[i])
    const tiles = Array.from({ length: 3 }, () => free.splice(Math.floor(roll() * free.length), 1)[0])
    const cards = ['access', ...Array.from({ length: 5 }, () => pick(kinds))].map((id) => ({ id }))
    const encounter = { ...newEncounter('console', false), cards, tiles, review: true }
    const state = { ...initial(), rush: n % 2 > 0, atlasReady: n % 2 === 0, phase: 'plan', board, encounter }
    const { moves } = planEncounter(state)
    if (moves.length < 2) continue
    const [{ i, card }] = moves
    const placed = { ...state, encounter: { ...encounter, placed: [{ i, id: card.id }] } }
    assert.deepEqual(planEncounter(placed).moves, moves.slice(1))
    const other = tiles.find((j) => moves.every((m) => m.i !== j))
    if (other === undefined) continue
    const elsewhere = planEncounter({ ...state, encounter: { ...encounter, placed: [{ i: other, id: 'access' }] } })
    assert.ok([...elsewhere.moves, ...elsewhere.optional].every((m) => m.card.id !== 'access' && m.i !== other))
    const applied = applyEncounter({ ...state, encounter: { ...encounter, placed: [{ i: other, id: 'access' }] } }, board)
    assert.deepEqual([applied.board[other].id, applied.run.rewards], ['access', [other]])
    changes++
  }
  assert.ok(changes > 5, changes + ' consoles with a free tile')
})

const strategies = [
  { atlasReady: true },
  { atlasReady: true, snake: false },
  { atlasReady: true, smithies: true },
  { rush: true },
]
const drawn = offered.filter((id) => !['path', 'sacrifice'].includes(id))

test('whole games that only paste end like the same games played with buttons', () => {
  let pictures = 0
  let kills = 0
  for (const mode of strategies)
    for (const seed of [1, 2, 3]) {
      const { next: roll, pick } = dice(seed)
      const cards = (n) => Array.from({ length: n }, () => (roll() < 1 / 3 ? tile('path', 1, pick(paths)) : tile(pick(drawn))))
      const loot = (bag) => {
        const inventory = bag.slice()
        while (inventory.length < 6 && roll() < 0.4) inventory.push(roll() < 0.5 ? 'add:' + pick(medallionRooms) : pick(['upgrade', 'waystone', 'lock', 'extra', 'reward']))
        return inventory
      }
      const board = start()
      board[pick([3, 5, 12, 13, 14, 21, 22, 30])] = tile('architect')
      let buttons = { ...initial(), ...mode, phase: 'review', skipReroll: true, board, hand: cards(6) }
      let pasted = structuredClone(buttons)
      for (let turn = 0; turn < 9; turn++) {
        const label = `${JSON.stringify(mode)} game ${seed} turn ${turn + 1}`
        const plan = planTurn(buttons)
        const done = finishTurn(buttons, plan)
        if (!done) break
        const played = { ...buttons, ...done }
        if (roll() < 0.6 && plan.moves.length) {
          const some = plan.moves.slice(0, 1 + Math.floor(roll() * plan.moves.length))
          const stored = some.map(({ index }) => plan.cards[index].source).filter(Boolean)
          const middle = photo(
            playMoves(buttons, plan.cards, some.filter((m) => !m.after)),
            buttons.hand.filter((_, n) => !some.some((m) => m.index === n)),
            buttons.inventory.filter((_, n) => !stored.includes(n + 1)),
          )
          pasted = understand(pasted, planTurn(pasted), middle).next
          pictures++
          assert.equal(pasted.turn, buttons.turn, label + ' is not over yet')
        }
        let left = played.board.slice()
        let run = played.run
        const boss = left.findIndex((c) => c?.id === 'architect')
        if (run.step !== 'update') kills++
        const loose = looseTiles(left, reachable(left)).filter((i) => i !== boss && !left[i].locked)
        for (let n = Math.round(reachable(left).size / 9); n > 0 && loose.length; n--) left[loose.splice(Math.floor(roll() * loose.length), 1)[0]] = null
        left = afterRun(left, atlasRules(played)).board
        const bag = loot(played.inventory)
        const hand = cards(6)
        run = { ...run, step: 'update' }
        buttons = { ...played, ...completeRun({ ...played, run }, left), hand, inventory: bag, phase: 'review', skipReroll: true }
        const result = understand(pasted, planTurn(pasted), photo(left, hand, bag))
        pictures++
        pasted = restore(JSON.stringify({ ...result.next, skipReroll: true }))
        buttons = restore(JSON.stringify(buttons))
        const kept = ({ board, farm, ...rest }) => ({ ...facts({ board, farm, ...rest }), history: farm.history.map(({ kept }) => kept) })
        assert.deepEqual(kept(pasted), kept(buttons), label)
        pasted = structuredClone(buttons)
      }
    }
  assert.ok(pictures > 90 && kills > 5, `${pictures} pictures, ${kills} runs with a boss`)
})
