import { rooms } from './rooms.mjs'
import { start, tile, paths } from './engine.mjs'
export const minimum = (id) => (['legion', 'transcendent'].includes(id) ? 2 : 1)
export const offered = Object.keys(rooms).filter(
  (k) => !['legion', 'transcendent', 'architect', 'sacrificial'].includes(k),
)
export const medallions = {
  lock: ['Juatalotli', 'Protect one room for the next destabilisation.'],
  upgrade: ['Quipolatl', 'Raise a room by one tier, up to III.'],
  reroll: ['Puhuarte', 'Reroll the remaining unrestricted cards.'],
  add: ['Uromoti', 'Add the room named on this medallion.'],
  extra: ['Estazunti', 'Place an extra restricted card after defeating the Architect.'],
  reward: ['Hayoxi', 'Reroll the reward on a restricted card.'],
  crystals: ['Xopec', 'Add six to crystal capacity, up to 60.'],
  waystone: ['Zantipi', 'Add a random Waystone modifier.'],
}
export const initial = () => ({ board: start(), hand: [], inventory: [], turn: 1, phase: 'setup' })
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
  return { ...tile(c.id, c.t, c.mask), locked: c.locked === true }
}
export function restore(raw) {
  const { board, hand, inventory, turn, phase } = JSON.parse(raw)
  if (
    board.length !== 81 ||
    hand.length > 12 ||
    inventory.length > 6 ||
    !Number.isSafeInteger(turn) ||
    turn < 1 ||
    !['setup', 'plan', 'review'].includes(phase)
  )
    throw Error()
  const valid = [
    ...Object.keys(medallions).filter((k) => k !== 'add'),
    ...offered.filter((k) => k !== 'path').map((k) => 'add:' + k),
  ]
  if (
    !Array.isArray(inventory) ||
    !inventory.every((k) => valid.includes(k)) ||
    !hand.every((c) => offered.includes(c.id))
  )
    throw Error()
  return {
    board: board.map((c) => (c === null ? null : cleanTile(c))),
    hand: hand.map(cleanTile),
    inventory,
    turn,
    phase,
  }
}
export function readLayout(raw) {
  const encoded = raw.trim().split('#L=').pop()
  if (!/^[a-zA-Z0-9+/]{216}$/.test(encoded)) throw Error()
  const str = atob(encoded)
  const ids = {
    P: 'path',
    G: 'garrison',
    C: 'commander',
    A: 'armoury',
    B: 'smithy',
    D: 'generator',
    S: 'spymaster',
    Y: 'synth',
    F: 'surgeon',
    W: 'golem',
    L: 'alchemy',
    T: 'thaumaturge',
    R: 'corruption',
    Z: 'sacrifice',
    J: 'reward',
  }
  return Array.from({ length: 81 }, (_, i) => {
    const code = str[2 * i],
      t = Number(str[2 * i + 1])
    if (code === '_') return null
    if (code === 'G' && t >= 4 && t <= 7) return tile(t > 5 ? 'legion' : 'transcendent', (t % 2) + 2)
    return cleanTile(tile(ids[code], t))
  })
}
export function demo() {
  const s = initial()
  for (const [i, k, t] of [
    [12, 'architect'],
    [67, 'path'],
    [58, 'path'],
    [49, 'path'],
    [66, 'armoury', 2],
    [65, 'legion', 3],
    [64, 'spymaster', 2],
    [55, 'legion', 3],
    [46, 'armoury', 2],
    [47, 'alchemy', 2],
    [48, 'thaumaturge'],
    [59, 'garrison', 2],
    [60, 'commander'],
    [68, 'smithy'],
    [40, 'path'],
    [41, 'corruption', 2],
    [50, 'sacrifice', 2],
  ])
    s.board[i] = tile(k, t)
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
