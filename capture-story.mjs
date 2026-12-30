import { applyCapture, applyRewards, openedTurn } from './capture-state.mjs'
import { atlasRules, coord, forecast, naturalTier, tile } from './engine.mjs'
import { architect, planEncounter } from './encounters.mjs'
import { beginning, carryOut, restOfTurn } from './progress.mjs'
import { restricted } from './rooms.mjs'
import {
  applyEncounter,
  completeRun,
  emptyTemple,
  leaveBoss,
  medallionUse,
  planTurn,
  roomMedallions,
  runLayout,
  skipFight,
  submitHand,
} from './state.mjs'
import { finishTurn } from './visits.mjs'

const newHand = 5
const fullHand = 6
const entrance = 76
const barracks = ['legion', 'transcendent']
const kind = ({ id, mask }) => (id === 'path' ? id + mask : id)
const amount = (list, item) => list.filter((k) => k === item).length
const some = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
const joined = (words) => [words.slice(0, -1).join(', '), words.at(-1)].filter(Boolean).join(' and ')
const counted = (pairs) => joined(pairs.flatMap(([list, word]) => (list?.length ? [some(list.length, word)] : [])))
const isRed = (c) => c?.id === 'sacrificial'
const isOwnRoom = ({ id }) => id !== 'architect' && !restricted.includes(id)
const nothing = { moves: [], cards: [], spend: [] }
const storedCard = (item) => (item.startsWith('add:') ? [{ card: tile(item.slice(4)), item }] : [])
const hasOpenTurn = ({ phase, solved, run, encounter }) => !run && !encounter && (phase === 'review' || !!solved)

function without(list, known) {
  const left = known.slice()
  return list.filter((k) => {
    const n = left.indexOf(k)
    if (n >= 0) left.splice(n, 1)
    return n < 0
  })
}

function compare(board, seen) {
  const added = []
  const lost = []
  for (const [key, card] of Object.entries(seen)) {
    const i = Number(key)
    const before = board[i]
    if (!before && card) added.push(i)
    else if (before && (!card || (before.id !== 'path' && card.id === 'path'))) lost.push(i)
  }
  return { added, lost }
}

function cameFrom({ card }, seen) {
  if (card.id === 'path') return seen.id === 'path' && (card.mask & seen.mask) === card.mask
  return card.id === seen.id || (card.id === 'garrison' && barracks.includes(seen.id))
}

function placedCards(pool, plan, added, seen) {
  const left = pool.slice()
  const placed = added.flatMap((i) => {
    const move = plan.moves.find((m) => m.i === i)
    const told = move && plan.cards[move.index]
    const fits = left.filter((entry) => cameFrom(entry, seen[i]))
    const rank = ({ card, item }) =>
      2 * (told && kind(told) === kind(card) && !!told.source === !!item) + (kind(card) === kind(seen[i]))
    const [best] = fits.sort((a, b) => rank(b) - rank(a))
    if (best) left.splice(left.indexOf(best), 1)
    return best ? [best] : []
  })
  return { placed, left }
}

function coveredMoves(plan, seen, gone) {
  const left = gone.slice()
  return plan.moves.filter(({ index, i }) => {
    const n = seen[i] ? -1 : left.indexOf(kind(plan.cards[index]))
    if (n < 0 || seen[i] === null) return false
    return left.splice(n, 1)
  })
}

function outOfOrder(shown, known) {
  let longest = Array(known.length + 1).fill(0)
  for (const card of shown) {
    const next = [0]
    for (const [n, other] of known.entries())
      next.push(other === card ? longest[n] + 1 : Math.max(next[n], longest[n + 1]))
    longest = next
  }
  return shown.length - longest.at(-1)
}

function contradicts(state, plan, { seen, used, cards, hand, strange, shown }) {
  const covered = state.board.filter((c, i) => !c && seen[i] === undefined).length
  const thrownIn = plan.moves.some(({ i, after }) => !after && i === plan.sacrifice?.i)
  const vanished = hand.length - cards.length + strange - covered - Number(thrownIn)
  const bought = used.flatMap(storedCard).length
  const shuffled = outOfOrder(shown, state.hand.map(kind)) > strange + bought
  return { misfit: strange > 0 || vanished > 0, shuffled }
}

function readTurn(state, plan, picture) {
  const { board, uncertain = [] } = picture
  const seen = Object.fromEntries(Object.entries(board ?? {}).filter(([i]) => !uncertain.includes(Number(i))))
  const { added, lost } = compare(state.board, seen)
  const gone = lost.filter((i) => i !== plan.sacrifice?.i).length
  const items = picture.inventory?.filter(Boolean)
  const missing = items ? without(state.inventory, items) : []
  const used = missing.length > (picture.inventory?.length ?? 0) - (items?.length ?? 0) ? missing : []
  const cards = picture.hand?.filter((c) => !isRed(c))
  const shown = (cards ?? []).filter(Boolean).map(kind)
  const drawn = state.hand.map((card) => ({ card }))
  const pool = [...drawn, ...(items ? used : state.inventory).flatMap(storedCard)]
  const { placed, left } = placedCards(pool, plan, added, seen)
  const hand = left.filter(({ item }) => !item || items).map(({ card }) => card)
  const strange = without(shown, pool.map(({ card }) => kind(card))).length
  const found = items ? without(items, state.inventory).length : 0
  const rerolled = strange > 0 && !found && (items ? used.includes('reroll') : plan.reroll)
  const stray = added.filter((i) => isOwnRoom(seen[i])).length - placed.length
  return { seen, added, gone, used, found, cards, shown, placed, hand, strange, stray, rerolled }
}

function matchesTyped({ hand: typed }, { cards, shown, placed, hand, gone }, bought) {
  const absent = without(hand.map(kind), shown).length
  const tooMany = cards.length + placed.length > fullHand + bought
  return !tooMany && (!typed.length || absent * 2 < typed.length) && (gone < 2 || typed.length > 2)
}

function isSameTurn(state, plan, read) {
  const { added, gone, used, found, cards, strange, stray, rerolled } = read
  const bought = used.flatMap(storedCard).length
  const held = state.typed ? Math.max(fullHand, state.hand.length) : state.hand.length
  const most = held + bought - added.length
  if (cards && rerolled) return !gone && stray < 2 && cards.length <= most
  if (cards && state.typed) return matchesTyped(state, read, bought)
  if (gone > 1 || stray > 1) return false
  if (!cards) return !gone
  const { misfit, shuffled } = contradicts(state, plan, read)
  return strange < 2 && cards.length < most + 2 && !(misfit && (found || shuffled))
}

function settleTiles(picture, known, cap) {
  const { uncertain = [], rivals = {} } = picture
  const board = { ...picture.board }
  const layout = Array.from({ length: 81 }, (_, i) => (board[i] === undefined ? (known?.[i] ?? null) : board[i]))
  const ask = []
  for (const i of uncertain) {
    const guess = board[i]
    const expected = known?.[i]
    if (expected && (guess?.id !== expected.id || !guess.t)) delete board[i]
    else if (guess ? rivals[i] && !expected : !known && i !== entrance) ask.push(['board', i])
    else if (guess && !guess.t) board[i] = { ...guess, t: naturalTier(layout, i, cap) }
  }
  return { board, ask }
}

function settleList(key, shown, expected) {
  const open = shown.flatMap((item, n) => (item ? [] : [n]))
  const name = (item) => (typeof item === 'string' ? item : kind(item))
  const seen = shown.filter(Boolean).map(name)
  const missing = without(expected.map(name), seen)
  const settled = missing.length === open.length || (missing.length > open.length && new Set(missing).size === 1)
  if (open.length && !settled) return { ask: open.map((n) => [key, n]) }
  const fill = (n) => expected.find((item) => name(item) === missing[open.indexOf(n)])
  return { items: shown.map((item, n) => item ?? fill(n)), ask: [] }
}

function bagIn({ inventory }, known) {
  const { items, ask } = settleList('inventory', inventory ?? [], known)
  return inventory && !ask.length ? items : known
}

function usedOn(state, plan, picture, { seen, used }, item) {
  const targets = plan.spend.filter(({ n }) => state.inventory[n] === item)
  const raised = ({ i }) => Number(!!seen[i]?.upgraded && !state.board[i]?.upgraded)
  if (!picture.inventory) return targets.filter(raised)
  return targets.sort((a, b) => raised(b) - raised(a)).slice(0, amount(used, item))
}

function heldRed(state, plan, { hand }, seen, placed) {
  if (hand) return hand.some(isRed)
  const { i } = plan.sacrifice ?? {}
  const cut = state.board[i] && seen[i] !== undefined && seen[i]?.id !== state.board[i].id
  return !cut && (state.sacrifice || placed.some(({ card }) => card.id === 'sacrifice'))
}

function doneSteps(state, plan, picture, read, covered) {
  const { seen, added, placed } = read
  const moves = plan.moves.filter(
    (m) => covered.includes(m) || (added.includes(m.i) && cameFrom({ card: plan.cards[m.index] }, seen[m.i])),
  )
  const red = heldRed(state, plan, picture, seen, placed)
  const stands = [...state.board, ...moves.map(({ index }) => plan.cards[index])].some((c) => c?.id === 'sacrifice')
  const [locks, upgrades] = ['lock', 'upgrade'].map((item) => usedOn(state, plan, picture, read, item))
  const done = { ...plan, moves, spend: [...upgrades, ...locks], sacrifice: stands && !red ? plan.sacrifice : undefined }
  return { red, locks, upgrades, known: carryOut(state, done) ?? state.board }
}

function takeUsed(state, plan, next, { locks, upgrades, known }) {
  const gone = (item) => Math.max(0, amount(state.inventory, item) - amount(next.inventory, item))
  const board = next.board.slice()
  const mark = (i, fact) => board[i] && (board[i] = { ...board[i], ...fact })
  const applied = (item) => roomMedallions(state, plan).filter((a) => a.item === item).slice(0, gone(item))
  for (const { i } of locks) mark(i, { locked: true })
  for (const { i } of upgrades) if (board[i]?.t === known[i]?.t) mark(i, { upgraded: true })
  for (const { i } of applied('extra')) mark(i, { extra: true })
  for (const { i } of applied('reward')) mark(i, { wanted: true })
  for (const [i, c] of board.entries())
    if (c?.id === 'path' && !c.converted && (!state.board[i] || state.board[i].proven)) board[i] = { ...c, seen: true, proven: true }
  const added = Math.min(gone('waystone'), medallionUse(state, plan).added)
  return { board, waystones: { ...state.waystones, active: state.waystones.active + added } }
}

const essence = ({ board, hand, inventory, sacrifice }) =>
  JSON.stringify([
    board.map((c) => c && [c.id, c.t, c.mask, !!c.converted, !!c.proven]),
    hand.map(kind).sort(),
    [...inventory].sort(),
    !!sacrifice,
  ])

function turnNote(state, next, { rerolled }, placed) {
  if (rerolled) return 'New cards from Puhuarte. Here’s the rest of your turn.'
  if (placed) return some(placed, 'card') + ' placed. Here’s what’s left.'
  const used = state.inventory.length - next.inventory.length
  return used > 0 ? some(used, 'medallion') + ' gone. Here’s what’s left.' : 'Updated from your screenshot.'
}

function bagLeft(state, picture, { placed }, upgrades) {
  if (picture.inventory) return settleList('inventory', picture.inventory, state.inventory)
  return { items: without(state.inventory, [...placed.flatMap(({ item }) => item ?? []), ...upgrades.map(() => 'upgrade')]), ask: [] }
}

function sameTurn(state, plan, picture, read) {
  const { cards, rerolled, seen, added, strange, found, used } = read
  const shown = cards ?? read.hand
  const open = shown.filter((c) => !c).length
  const missing = rerolled ? [] : without(read.hand.map(kind), shown.filter(Boolean).map(kind))
  const covered = coveredMoves(plan, seen, missing).slice(0, missing.length - open)
  const done = doneSteps(state, plan, picture, read, covered)
  const { red, known } = done
  const tiles = settleTiles(picture, known, atlasRules(state).cap)
  for (const [i, c] of known.entries())
    if (tiles.board[i] === undefined && (c?.id !== state.board[i]?.id || c?.t !== state.board[i]?.t)) tiles.board[i] = c
  const hidden = without(missing, covered.map(({ index }) => kind(plan.cards[index])))
  const left = read.hand.filter((c) => hidden.includes(kind(c)))
  const hand = settleList('hand', shown, [...shown.filter(Boolean), ...left])
  const bag = bagLeft(state, picture, read, done.upgrades)
  const ask = [...tiles.ask, ...hand.ask, ...bag.ask]
  if (ask.length) return { ask }
  const taken = applyCapture(state, {
    ...picture,
    board: tiles.board,
    hand: red ? [...hand.items, { id: 'sacrificial' }] : hand.items,
    inventory: bag.items,
  })
  if (taken === state) return null
  if (essence(taken) === essence(state))
    return { next: state, note: state.typed && cards ? 'Your cards match the screenshot.' : 'Nothing new since your last screenshot.' }
  const placed = added.length + covered.length
  const next = {
    ...taken,
    ...takeUsed(state, plan, taken, done),
    phase: 'review',
    skipReroll: state.skipReroll && !rerolled,
    turnStart: state.turnStart ?? (placed || rerolled ? forecast(state.board).count : null),
  }
  const incomplete = (state.typed && strange > 0) || (found > 0 && (state.typed || !used.length))
  const rest = rerolled || incomplete ? null : restOfTurn(state, plan, next)
  next.begun = rest ? (state.begun ?? beginning(state)) : null
  return { next, note: turnNote(state, next, read, placed), plan: rest }
}

function sentTurn(state, plan, { board: seen }, { added, placed, gone }) {
  const told = plan.moves.filter(({ i, after }) => !after && i !== plan.sacrifice?.i).map(({ i }) => i)
  const elsewhere = added.filter((i) => isOwnRoom(seen[i]) && !told.includes(i)).slice(0, placed.length)
  const missing = told.filter((i) => seen[i] === null)
  const likely = 1 + Math.ceil(plan.board.filter(Boolean).length / 9)
  const skipped = missing.length > 1 && (missing.length > likely || (missing.length === told.length && !gone))
  const board = plan.board.slice()
  for (const i of skipped ? missing : missing.slice(0, elsewhere.length)) board[i] = null
  for (const i of elsewhere) board[i] ??= seen[i]
  return { ...plan, reroll: false, board, spend: plan.spend.filter(({ i }) => board[i]) }
}

function playTurn(state, plan, picture, read) {
  if (state.encounter) {
    const solved = state.encounter.review && plan
    return { ...state, ...applyEncounter(state, solved ? plan.board : state.board) }
  }
  if (state.run) return state
  const told = sentTurn(state, plan, picture, read)
  return { ...state, ...(finishTurn(state, told) ?? submitHand(state, told.board)) }
}

function placedRewards({ board }, { board: seen, uncertain = [] }) {
  return Object.entries(seen ?? {}).flatMap(([key, c]) => {
    const i = Number(key)
    return !board[i] && restricted.includes(c?.id) && !uncertain.includes(i) ? [{ i, id: c.id }] : []
  })
}

const bossIn = (seen) => Object.keys(seen).map(Number).find((i) => seen[i]?.id === 'architect')

function findBoss({ board }, picture) {
  const { board: seen, uncertain = [], hidden = [] } = picture
  const home = architect(board)
  if (home < 0 || bossIn(seen) !== undefined || seen[home] === undefined) return picture
  const spots = [...uncertain, ...hidden].filter((i) => !seen[i] && !board[i])
  if (spots.length !== 1) return picture
  const [i] = spots
  return { ...picture, board: { ...seen, [i]: tile('architect') }, uncertain: uncertain.filter((j) => j !== i) }
}

function leaveTemple(played, seen) {
  const { board } = played
  const [boss, home] = [bossIn(seen), architect(board)]
  const rewarded = placedRewards(played, { board: seen }).length > 0
  let { run } = played
  const down = run.architectDefeated || rewarded || (home >= 0 && boss !== undefined && boss !== home)
  while (run.step !== 'update')
    run = run.step === 'atziri' ? leaveBoss({ ...played, run }, !skipFight(board, { ...played, run }, 'atziri')) : { ...run, step: 'update' }
  return { ...run, architectDefeated: down }
}

function isOtherTemple({ board }, { board: seen }) {
  const known = board.flatMap((c, i) => (c && i !== entrance && c.id !== 'architect' && seen[i] !== undefined ? [i] : []))
  return known.filter((i) => seen[i]?.id === board[i].id).length * 2 < known.length
}

function nextTurn(state, plan, photo) {
  if (!photo.board) return null
  const waiting = hasOpenTurn(state)
  const played = playTurn(state, plan, photo, waiting && readTurn(state, plan, photo))
  const picture = findBoss(played, photo)
  const cards = picture.hand?.length ?? 0
  const { stray, used } = readTurn(waiting ? state : { ...played, hand: [] }, waiting ? plan : nothing, picture)
  const drawn = Math.max(0, fullHand - cards) + (used.includes('reroll') ? fullHand : 0)
  const missed = stray > drawn + 1
  if (missed && isOtherTemple(state, picture)) return takeOver(emptyTemple(state), photo)
  const run = leaveTemple(played, picture.board)
  const closed = { ...played, run, ...(missed ? { pending: null } : {}) }
  const tiles = settleTiles(picture, runLayout(closed).board, atlasRules(state).cap)
  const bag = settleList('inventory', picture.inventory ?? [], played.inventory)
  const hand = settleList('hand', picture.hand ?? [], [])
  const ask = [...tiles.ask, ...hand.ask, ...bag.ask]
  if (ask.length) return { ask }
  const taken = applyCapture(closed, {
    ...picture,
    board: tiles.board,
    inventory: picture.inventory && bag.items,
  })
  if (!taken.run || taken.run === run) return null
  const { board } = runLayout(taken)
  const next = { ...taken, ...completeRun(taken, board), phase: cards ? 'review' : 'plan' }
  const lost = played.board.filter(
    (c, i) => c && c.id !== 'architect' && (!board[i] || (board[i].id === 'path' && (c.id !== 'path' || (board[i].converted && !c.converted)))),
  ).length
  if (missed) return { next, note: 'Some turns are missing, so this starts from your temple as it is now.' }
  const covered = [...(picture.uncertain ?? []), ...(picture.hidden ?? [])].filter((i) => tiles.board[i] === undefined && board[i] && i !== entrance)
  const names = covered.length > 3 ? covered.length + ' tiles' : joined(covered.map(coord))
  const doubt = names && ` The picture doesn’t show ${names}. If you lost ${covered.length > 1 ? 'them' : 'it'}, paste again without the tooltip.`
  const bosses = joined([run.architectDefeated && 'Architect', run.atziri && 'Atziri'].filter(Boolean))
  const facts = [`Turn ${played.turn - 1} done`, bosses && bosses + ' down', lost ? some(lost, 'tile') + ' lost' : 'nothing lost']
  return { next, note: facts.filter(Boolean).join(', ') + (cards ? '.' : '. Paste your new cards next.') + doubt }
}

function takeOver(state, picture) {
  const fresh = state.phase === 'setup' && state.board.filter(Boolean).length < 2
  const tiles = picture.board && settleTiles(picture, fresh ? null : state.board, atlasRules(state).cap)
  const hand = settleList('hand', picture.hand ?? [], [])
  const bag = settleList('inventory', picture.inventory ?? [], state.inventory)
  const ask = [...(tiles?.ask ?? []), ...hand.ask, ...bag.ask]
  if (ask.length) return { ask }
  const taken = applyCapture(state, { ...picture, board: tiles?.board ?? null, inventory: picture.inventory && bag.items })
  if (taken === state) return null
  const cards = taken.hand.length > 0 || taken.sacrifice
  const waiting = taken.phase === 'plan' && !taken.run
  const next = { ...taken, begun: null, ...(waiting && cards ? { phase: 'review', redraw: 0 } : {}) }
  const seen = counted([
    [Object.values(tiles?.board ?? {}).filter(Boolean), 'tile'],
    [picture.hand, 'card'],
    [picture.inventory, 'medallion'],
  ])
  return { next, note: `Read ${seen}.` + (waiting && !cards ? ' Paste your new cards next.' : '') }
}

function stillRunning(state, picture) {
  const { added, lost } = compare(state.board, picture.board ?? {})
  if (lost.length || (picture.hand?.length ?? 0) >= newHand) return null
  const board = state.board.slice()
  for (const i of added) board[i] = picture.board[i]
  const next = added.length ? { ...state, board } : state
  return { next: { ...next, inventory: bagIn(picture, state.inventory) }, note: 'Same temple as before. Run it, then paste your next cards.' }
}

function sameVisit(state, plan, picture) {
  const { board, encounter } = state
  const waiting = hasOpenTurn(state) && plan
  const { stray, gone } = readTurn(waiting ? state : { ...state, hand: [] }, waiting ? plan : nothing, picture)
  if (board.filter(Boolean).length < 2 || gone > 1 || stray > 1) return false
  const offered = (picture.rewards?.items ?? []).flatMap((c) => c?.id ?? [])
  return !encounter || without(offered, encounter.cards.map(({ id }) => id)).length < 2
}

function isConsole(state, plan, picture) {
  if (picture.rewards) return true
  if (picture.hand?.length) return false
  if (picture.lit?.length && (state.encounter || state.run)) return true
  return placedRewards(openedTurn(state, plan), picture).length > 0 && !compare(state.board, picture.board).lost.length
}

function readConsole(state, plan, picture) {
  const current = openedTurn(state, plan)
  const same = sameVisit(state, plan, picture)
  const opened = same ? current : { ...current, run: null, encounter: null, pending: null, consoleUsed: false }
  const placed = same ? placedRewards(opened, picture) : []
  const inventory = bagIn(picture, opened.inventory)
  const read = applyRewards({ ...opened, inventory }, picture, placed)
  if (!read) return null
  const { cards, tiles } = read.encounter
  const { rewards, hidden = [], uncertain = [] } = picture
  const clear = rewards?.items.every(Boolean) && !rewards.partial && [...hidden, ...uncertain].every((i) => read.board[i])
  const solved = { ...read, encounter: { ...read.encounter, review: true } }
  const known = !!cards.length && !!tiles.length && !!(clear || opened.encounter?.review || !rewards)
  if (!known) return { next: read, note: '' }
  const { moves, board } = planEncounter(solved)
  if (placed.length && !moves.length)
    return { next: { ...solved, ...applyEncounter(solved, board) }, note: 'Rewards placed. Close the temple, then paste your next cards.' }
  const before = opened.encounter?.placed?.length ?? 0
  if (JSON.stringify([solved.encounter, inventory]) === JSON.stringify([state.encounter, state.inventory]))
    return { next: state, note: 'Nothing new since your last screenshot.' }
  const seen = counted([
    [rewards?.items, 'reward'],
    [picture.lit, 'lit tile'],
  ])
  const news = placed.length - before
  return { next: solved, note: news > 0 ? some(news, 'reward') + ' placed. Here’s what’s left.' : seen && `Read ${seen}.` }
}

function unseen({ phase, hand, inventory }, picture) {
  if (phase !== 'review' || !picture.board) return ''
  const missing = [picture.hand === null && hand.length && 'cards', picture.inventory === null && inventory.length && 'medallions']
  const names = joined(missing.filter(Boolean))
  return names && ` Your ${names} weren’t in the picture.`
}

export function printOf({ board, hand, inventory, rewards, lit }) {
  const tiles = Object.entries(board ?? {}).map(([i, c]) => [i, c && [c.id, c.t, c.mask]])
  let print = 7
  for (const letter of JSON.stringify([tiles, hand, inventory, rewards, lit])) print = (print * 31 + letter.charCodeAt(0)) % 2147483629
  return print
}

const remember = (next, print, hand) => ({
  ...next,
  seen: [...next.seen, print].slice(-10),
  typed: !hand && next.typed,
  solved: next.phase === 'review' || next.solved,
})

export function understand(current, plan, picture) {
  const example = { ...emptyTemple(current), turn: 1, farm: { ...current.farm, history: [] } }
  const state = current.example ? example : current
  const { seen = [] } = state
  const print = picture.print ?? printOf(picture)
  if ((picture.hand?.length || picture.rewards) && seen.slice(0, -1).includes(print))
    return { next: state, note: 'You already used this screenshot. Take a new one.' }
  const story = tell(state, plan, picture)
  if (!story?.next) return story
  const confirmed = story.next === state && state.typed && picture.hand ? { plan } : null
  const next = story.next === state && !confirmed ? state : remember(story.next, print, picture.hand)
  return { ...story, ...confirmed, next, note: story.note + unseen(next, picture) }
}

function tell(state, plan, picture) {
  if (isConsole(state, plan, picture)) return readConsole(state, plan, picture)
  if (state.encounter || state.run) return stillRunning(playTurn(state, plan), picture) ?? nextTurn(state, plan, picture)
  if (!hasOpenTurn(state)) return takeOver(state, picture)
  const known = plan ?? planTurn(state)
  const read = readTurn(state, known, picture)
  return isSameTurn(state, known, read) ? sameTurn(state, known, picture, read) : nextTurn(state, known, picture)
}
