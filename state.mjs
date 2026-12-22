import { architect, newEncounter, pool, restoreEncounter } from './encounters.mjs'
import { rooms, offered, restricted } from './rooms.mjs'
import {
  afterRun,
  adjustTiers,
  atlasRules,
  atziriDoor,
  reachable,
  start,
  tile,
  paths,
  defaultFarm,
  validFarm,
  forecast,
  roomCount,
} from './engine.mjs'
export const minimum = (id) => (['legion', 'transcendent'].includes(id) ? 2 : 1)
export const medallions = {
  lock: ['Juatalotli', 'Protect one room for the next destabilisation.'],
  upgrade: ['Quipolatl', '+1 tier per room'],
  reroll: ['Puhuarte', 'Reroll the remaining unrestricted cards.'],
  add: ['Uromoti', 'Add the room named on this medallion.'],
  extra: ['Estazunti', 'Place an extra restricted card after defeating the Architect.'],
  reward: ['Hayoxi', 'Reroll the reward on a restricted card.'],
  waystone: ['Zantipi', 'Add a random Waystone modifier.'],
}
export const initial = () => ({
  board: start(),
  hand: [],
  inventory: [],
  turn: 1,
  phase: 'setup',
  atlasReady: false,
  progress: false,
  prerogative: false,
  rush: false,
  consoleUsed: false,
  encounter: null,
  run: null,
  pending: null,
  turnStart: null,
  farm: defaultFarm,
})
function cleanTile(c) {
  if (
    !c ||
    !Object.hasOwn(rooms, c.id) ||
    typeof c.id !== 'string' ||
    !Number.isInteger(c.t) ||
    c.t < minimum(c.id) ||
    c.t > rooms[c.id].max ||
    !paths.includes(c.mask)
  )
    throw Error()
  return {
    ...tile(c.id, c.t, c.mask),
    locked: c.locked === true,
    ...(c.upgraded === true ? { upgraded: true } : {}),
  }
}
export function restore(raw) {
  const {
    board,
    hand,
    inventory,
    turn,
    phase,
    atlasReady,
    progress,
    prerogative,
    rush,
    pending,
    turnStart,
    farm,
    encounter,
    consoleUsed,
    run,
  } = JSON.parse(raw)
  if (
    board.length !== 81 ||
    hand.length > 12 ||
    inventory.length > 6 ||
    !Number.isSafeInteger(turn) ||
    turn < 1 ||
    !['setup', 'plan', 'review'].includes(phase)
  )
    throw Error()
  const cards = hand.filter((c) => !restricted.includes(c?.id))
  const items = inventory.filter(
    (k) =>
      k !== 'crystals' &&
      (typeof k !== 'string' || !k.startsWith('add:') || !restricted.includes(k.slice(4))),
  )
  const valid = [
    ...Object.keys(medallions).filter((k) => k !== 'add'),
    ...offered.filter((k) => k !== 'path').map((k) => 'add:' + k),
  ]
  if (
    !Array.isArray(inventory) ||
    !items.every((k) => valid.includes(k)) ||
    !cards.every((c) => offered.includes(c.id))
  )
    throw Error()
  const layout = board.map((c) => (c === null ? null : cleanTile(c)))
  const migrated = cards.length !== hand.length || items.length !== inventory.length
  const state = {
    board: layout,
    hand: cards.map(cleanTile),
    inventory: items,
    turn,
    consoleUsed: consoleUsed === true,
    encounter:
      phase === 'plan' && !(consoleUsed && encounter?.kind === 'console')
        ? restoreEncounter(layout, encounter)
        : null,
    phase: migrated && phase === 'review' ? 'plan' : phase,
    farm: settings(farm),
    atlasReady: atlasReady === true,
    progress: progress === true,
    prerogative: prerogative === true,
    rush: rush === true,
    pending:
      roomCount(pending?.before) && roomCount(pending.sent)
        ? { before: pending.before, sent: pending.sent, ...(pending.rush === true ? { rush: true } : {}) }
        : null,
    turnStart: roomCount(turnStart) ? turnStart : null,
    run: null,
  }
  if (phase === 'plan' && (run || (state.pending && !cards.length))) state.run = restoreRun(state, run)
  return state
}
export function demo() {
  const s = initial()
  for (const [id, positions] of Object.entries({
    path: [75, 67, 58, 49, 40, 31, 59, 32],
    garrison: [57, 48, 41, 50],
    golem: [39],
    synth: [22, 23],
    architect: [14],
    vault: [33],
  })) {
    for (const i of positions) s.board[i] = tile(id)
  }
  s.hand = [
    tile('garrison'),
    tile('path', 1, 5),
    tile('armoury'),
    tile('alchemy'),
    tile('spymaster'),
    tile('path', 1, 12),
  ]
  s.inventory = ['lock', 'upgrade']
  return s
}

export function editTile(board, i, card, cap = 3) {
  const next = board.slice()
  if (card?.id === 'architect') {
    const old = next.findIndex((c) => c?.id === 'architect')
    if (old !== -1) next[old] = null
  }
  next[i] = card
  return board[i] ? adjustTiers(board, next, cap) : next
}

function settings(saved) {
  const farm = {
    ...defaultFarm,
    target: saved?.target,
    crystals: saved?.crystals,
    mapMinutes: saved?.mapMinutes ?? 2,
    runMinutes: saved?.runMinutes ?? 6,
  }
  if (!validFarm(farm)) return defaultFarm
  const recorded = { ...farm, history: saved.history }
  return validFarm(recorded) ? recorded : farm
}
export function trackTurn(state, board, reroll) {
  const before = state.turnStart ?? forecast(state.board).count
  if (reroll) return { turnStart: before, pending: null }
  return {
    turnStart: null,
    pending: { before, sent: forecast(board).count, ...(state.rush ? { rush: true } : {}) },
  }
}
export function finishRun({ pending, farm, board }) {
  if (!pending) return {}
  if (pending.rush) return { pending: null }
  const sample = { ...pending, kept: forecast(board).count }
  return { pending: null, farm: { ...farm, history: [...farm.history, sample].slice(-6) } }
}

export function beginRun(board, { consoleUsed = false, rush = false } = {}) {
  const active = reachable(board)
  const access = board.findIndex((c) => c?.id === 'access')
  let step = 'update'
  if (active.has(access) && active.has(atziriDoor)) step = 'atziri'
  else if (!consoleUsed && (!rush || access < 0) && active.has(architect(board))) step = 'architect'
  return { step, rewards: [], edits: {}, atziri: false, architectDefeated: false, sacrificed: false }
}

export function submitHand(state, board, reroll = false) {
  return {
    ...trackTurn(state, board, reroll),
    board,
    hand: [],
    run: reroll ? null : beginRun(board, state),
    turn: state.turn + Number(!reroll),
    phase: 'plan',
  }
}

export function recordPlan(state, plan, reroll = false) {
  const copy = reroll ? state.inventory.indexOf('reroll') : -1
  if (reroll && (copy < 0 || !plan.reroll || !plan.skipped.length)) return null
  const inventory = state.inventory.filter((_, i) => i !== copy && !plan.spend.some((s) => s.n === i))
  return { ...submitHand(state, plan.board, reroll), inventory }
}

function restoreRun(state, saved) {
  const { board, consoleUsed } = state
  const run = beginRun(board, state)
  if (consoleUsed || saved?.step === 'update') run.step = 'update'
  run.architectDefeated = consoleUsed && (!saved || saved.architectDefeated === true)
  run.atziri = saved?.atziri === true
  run.sacrificed = saved?.sacrificed === true
  board.forEach((c, i) => {
    if (
      consoleUsed &&
      restricted.includes(c?.id) &&
      (!saved || (Array.isArray(saved.rewards) && saved.rewards.includes(i)))
    )
      run.rewards.push(i)
    if (!Object.hasOwn(saved?.edits ?? {}, i)) return
    const edit = saved.edits[i]
    if (i === 76 && !(edit?.id === 'path' && edit.mask & 4)) return
    run.edits[i] = edit === null ? null : cleanTile(edit)
  })
  return run
}

export function consoleCards(state) {
  const event = newEncounter('console', state.atlasReady)
  if (state.run && state.rush && pool(state.board, event).includes('access'))
    event.cards.push({ id: 'access', tiles: [] })
  return event
}

export function runLayout(state) {
  const { run, board } = state
  const entered = board.slice()
  for (const i of run.rewards) entered[i] = null
  const result = afterRun(entered, {
    ...atlasRules(state),
    architectDefeated: run.architectDefeated,
    edits: run.edits,
  })
  for (const i of run.rewards) if (!Object.hasOwn(run.edits, i)) result.board[i] = board[i]
  const changes = []
  const original = board.map((c, i) => {
    const next = result.board[i]
    if (
      c?.id !== next?.id ||
      c?.mask !== next?.mask ||
      c?.t !== next?.t ||
      !!c?.upgraded !== !!next?.upgraded
    )
      changes.push(i)
    return c?.locked ? { ...c, locked: false } : c
  })
  return {
    ...result,
    original,
    changes,
    needsArchitect: run.architectDefeated && architect(result.board) < 0,
  }
}

export function amendRun(run, board, i, card) {
  const edits = { ...run.edits, [i]: card }
  const old = architect(board)
  if (card?.id === 'architect' && old >= 0 && old !== i) edits[old] = null
  return { ...run, edits }
}

export function restoreRunTile(state, i) {
  const run = { ...state.run, edits: { ...state.run.edits } }
  delete run.edits[i]
  const { original, board } = runLayout({ ...state, run })
  return board[i]?.id === original[i]?.id ? run : amendRun(run, board, i, original[i])
}

export function completeRun(state, board) {
  return { ...finishRun({ ...state, board }), board, run: null, consoleUsed: false, encounter: null }
}

export function applyEncounter(state, board) {
  const consoleUsed = state.encounter.kind === 'console'
  const entry = consoleUsed && !state.run && !state.pending ? submitHand(state, state.board) : {}
  let run = entry.run ?? state.run
  let pending = entry.pending ?? state.pending
  if (consoleUsed) {
    if (state.rush && pending) pending = { ...pending, rush: true }
    const rewards = board.flatMap((c, i) => (c && !state.board[i] ? [i] : []))
    run = {
      ...(run ?? beginRun(state.board)),
      step: 'update',
      rewards,
      architectDefeated: state.encounter.area !== 'Present',
    }
  } else if (pending) pending = { ...pending, sent: forecast(board).count }
  if (run) {
    const edits = { ...run.edits }
    for (const i of Object.keys(edits)) if (state.board[i] !== board[i]) delete edits[i]
    run = { ...run, edits, sacrificed: run.sacrificed || !consoleUsed }
  }
  return {
    ...entry,
    board,
    run,
    encounter: null,
    consoleUsed: consoleUsed || state.consoleUsed,
    pending,
  }
}
