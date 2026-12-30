import { adj, connects, looseTiles, reachable } from './connections.mjs'
import { worthInRow } from './chain.mjs'
import { eligible, tile } from './engine.mjs'
import { builtTiles, longestWay, mostReplaced, snakeRooms } from './snake.mjs'

const [leastGain, handCard, storedCard] = [20, 2, 6]
const oldGoesFirst = 0.7
const mostTries = 40

const fits = (id) => snakeRooms.has(id) && id !== 'sacrifice'
const joins = (a, b) => connects(tile(a), tile(b))
const kinds = (steps) => steps.filter(({ id }, k) => steps.findIndex((step) => step.id === id) === k)

function* waysAround(from, to, view, way = []) {
  const { b, snake, cards } = view
  const at = way.at(-1)?.i ?? from
  const before = way.at(-1)?.id ?? b[from].id
  for (const i of adj[at]) {
    const room = b[i]
    if (snake.has(i) || way.some((step) => step.i === i) || (room && !fits(room.id))) continue
    const last = adj[i].includes(to)
    const unused = () => kinds(cards.filter(({ n }) => way.every((step) => step.n !== n)))
    for (const { id, n } of room ? [{ id: room.id }] : unused()) {
      if (!joins(before, id)) continue
      const next = [...way, { i, id, n }]
      if (last && joins(id, b[to].id)) yield next
      if (!last && next.length < longestWay) yield* waysAround(from, to, view, next)
    }
  }
}

function around({ arm, at, old, way }) {
  const tiles = arm.tiles.toSpliced(at, old.length, ...way.map(({ i }) => i))
  return { ...arm, tiles, built: arm.built - old.length + way.length }
}

function lay(turn, way, cards, put) {
  let next = turn
  for (const { i, n } of way) {
    if (n === undefined) continue
    const near = adj[i].filter((j) => next.active.has(j))
    next = near.length && eligible(next.b, i, cards[n], near, next.active) && put(next, n, i)
    if (!next) return null
  }
  return next
}

export function addDetour(turn, arms, { cards, price, put }) {
  const { b, active, left } = turn
  const snake = new Set(arms.flatMap(builtTiles))
  const loose = new Set(looseTiles(b, active))
  const choices = left.map((n) => ({ id: cards[n].id, n })).filter(({ id }) => fits(id))
  const found = []
  for (const arm of arms) {
    const tiles = builtTiles(arm)
    const id = (i) => b[i].id
    for (let k = 0; k + 2 < tiles.length; k++)
      for (let end = k + 2; end < tiles.length && end <= k + 1 + mostReplaced; end++) {
        const old = tiles.slice(k + 1, end)
        const [before, after] = [tiles.slice(Math.max(0, k - 1), k + 1).map(id), tiles.slice(end, end + 2).map(id)]
        const row = (between) => worthInRow([...before, ...between, ...after], price)
        const now = row(old.map(id))
        for (const way of waysAround(tiles[k], tiles[end], { b, snake, cards: choices })) {
          const more = row(way.map((step) => step.id)) - now
          const spent = way.filter(({ n }) => n !== undefined)
          const cost = spent.reduce((sum, { n }) => sum + (cards[n].source ? storedCard : handCard), 0)
          const gain = (oldGoesFirst * old.length * more) / (old.length + way.length) - cost
          if (spent.length && more > leastGain && gain > 0) found.push({ gain, way, old, arm, at: k + 1 })
        }
      }
  }
  function opens({ b: next }, { way, old }) {
    const own = [...snake].filter((i) => !old.includes(i)).concat(way.map(({ i }) => i))
    const gone = looseTiles(next, reachable(next)).filter((i) => old.includes(i) && b[i].id !== 'sacrifice')
    return gone.some((i) => {
      const after = next.with(i, null)
      return !looseTiles(after, reachable(after)).some((j) => own.includes(j) && !loose.has(j))
    })
  }
  for (const pick of found.toSorted((x, y) => y.gain - x.gain).slice(0, mostTries))
    for (const way of [pick.way, pick.way.toReversed()]) {
      const next = lay(turn, way, cards, put)
      if (next && opens(next, pick))
        return { turn: next, arms: arms.map((arm) => (arm === pick.arm ? around(pick) : arm)) }
    }
  return { turn, arms }
}
