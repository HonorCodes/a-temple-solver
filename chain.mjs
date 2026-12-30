import { adj } from './connections.mjs'
import { farmValue, minimum, place, tile } from './engine.mjs'
import { builtTiles } from './snake.mjs'

const mostTiers = 4
const chamberTier = 3
const mostCopies = 6
const finished = {
  garrison: [4, 4, 4, 3],
  legion: [4, 4, 4, 3],
  commander: [3, 3, 3],
  armoury: [4, 4, 3, 3, 3, 2],
  smithy: [3, 3, 3, 3, 3],
  golem: [2, 2, 2, 2],
  spymaster: [2, 2],
  alchemy: [3, 3],
  thaumaturge: [2, 2],
  corruption: [4, 3],
  sacrifice: [4],
}

const [left, center, right] = [39, 40, 41]
const empty = () => Array(81).fill(null)
const asNeighbor = (id) => tile(id, id === 'sacrifice' ? chamberTier : minimum(id))
const between = new Map()

function roomBetween(before, id, after) {
  const key = [before, id, after].join()
  if (!between.has(key)) {
    const board = empty()
    if (before) board[left] = asNeighbor(before)
    if (after) board[right] = asNeighbor(after)
    const room = place(board, center, tile(id, minimum(id)), mostTiers)[center]
    between.set(key, { id: room.id, t: id === 'sacrifice' ? mostTiers : Math.min(mostTiers, room.t + 1) })
  }
  return between.get(key)
}

export const roomsInRow = (ids) =>
  ids.flatMap((id, k) => (id === 'path' ? [] : [roomBetween(ids[k - 1], id, ids[k + 1])]))

const spots = adj.flatMap((_, i) => ((i + Math.floor(i / 9)) % 2 ? [i] : [])).concat(
  adj.flatMap((_, i) => ((i + Math.floor(i / 9)) % 2 ? [] : [i])),
)
function worthOf(rooms, rules) {
  const board = empty()
  rooms.forEach(({ id, t }, n) => (board[spots[n]] = tile(id, t)))
  return farmValue(board, new Set(spots.slice(0, rooms.length)), rules)
}

export function roomPrices(board, arms, rules) {
  const snake = arms.flatMap(builtTiles).map((i) => board[i])
  const known = new Map()
  const others = (kind) =>
    Object.entries(finished).flatMap(([id, tiers]) => (id === kind ? [] : tiers.map((t) => ({ id, t }))))
  return ({ id, t }) => {
    const key = id + t
    if (!known.has(key)) {
      const rest = [...others(id), ...snake.filter((c) => c.id === id).slice(0, mostCopies)]
      known.set(key, worthOf([...rest, { id, t }], rules) - worthOf(rest, rules))
    }
    return known.get(key)
  }
}

export const worthInRow = (ids, price) => roomsInRow(ids).reduce((sum, room) => sum + price(room), 0)
export const gainAfter = (end, id, price) => worthInRow([...end, id], price) - worthInRow(end, price)
