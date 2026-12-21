import { restoreEncounter } from './encounters.mjs'
import { rooms, offered, restricted } from './rooms.mjs'
import { start, tile, paths, defaultFarm, validFarm, forecast, roomCount } from './engine.mjs'
export const minimum = (id) => (['legion', 'transcendent'].includes(id) ? 2 : 1)
export const medallions = {
  lock: ['Juatalotli', 'Protect one room for the next destabilisation.'],
  upgrade: ['Quipolatl', 'Raise a room by one tier, up to III.'],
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
  return {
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
  }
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

export function editTile(board, i, card) {
  const next = board.slice()
  if (card?.id === 'architect') {
    const old = next.findIndex((c) => c?.id === 'architect')
    if (old !== -1) next[old] = null
  }
  next[i] = card
  return next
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
export function applyEncounter(state, board) {
  const rushConsole = state.rush && state.encounter.kind === 'console'
  return {
    board,
    encounter: null,
    consoleUsed: state.encounter.kind === 'console' || state.consoleUsed,
    pending: rushConsole
      ? trackTurn(state, board, false).pending
      : state.pending
        ? { ...state.pending, sent: forecast(board).count }
        : null,
  }
}
