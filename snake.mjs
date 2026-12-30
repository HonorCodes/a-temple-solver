import { adj, linked, pathAnchor, reachable } from './connections.mjs'
import { freeRoute, routesTo } from './routes.mjs'
import { baseRoom, entrance } from './target.mjs'

export const snakeRooms = new Set([
  'garrison',
  'legion',
  'transcendent',
  'commander',
  'armoury',
  'smithy',
  'golem',
  'spymaster',
  'alchemy',
  'thaumaturge',
  'corruption',
  'sacrifice',
])
export const roadTiles = [67, 58]
const besideRoad = new Set(roadTiles.flatMap((i) => [i, ...adj[i]]).filter((i) => i !== entrance))
export const [longestWay, mostReplaced] = [5, 3]
const growingArms = 2
const reservedTiles = 3
const [shortestArm, longChain] = [3, 8]
const [freshStart, shortestWay, lookAhead] = [6, 5, 14]
const [wallBonus, reachBonus] = [0.15, 1]

const turns = [
  { '-9': [-1, -9, 1], '-1': [9, -1, -9], 9: [1, 9, -1], 1: [-9, 1, 9] },
  { '-9': [1, -9, -1], 1: [9, 1, -9], 9: [-1, 9, 1], '-1': [-9, -1, 9] },
]
const neighbor = (i, heading) => (adj[i].includes(i + heading) ? i + heading : -1)

function roadFrom(board) {
  const road = new Set([entrance])
  for (const i of road) for (const j of linked(board, i)) if (board[j].id === 'path') road.add(j)
  return road
}

function builtArms(board, active, road, boss) {
  const taken = new Set()
  const isRoom = (i) => active.has(i) && snakeRooms.has(board[i].id)
  const joins = (i) => isRoom(i) || (board[i].converted && !road.has(i))
  const beside = (i) => adj[i].includes(boss)

  function longest(from, first) {
    const came = new Map([[first, from]])
    const length = new Map([[first, 1]])
    const rank = (i) => length.get(i) + (beside(i) ? 0.5 : 0) - (isRoom(i) ? 0 : 1)
    let end = first
    for (const [i, n] of length) {
      if (rank(i) > rank(end)) end = i
      for (const j of linked(board, i))
        if (!length.has(j) && !taken.has(j) && joins(j)) {
          came.set(j, i)
          length.set(j, n + 1)
        }
    }
    const tiles = []
    for (let i = end; i !== from; i = came.get(i)) tiles.unshift(i)
    return throughRooms(tiles)
  }

  function throughRooms(tiles) {
    const count = (way) => way.filter(isRoom).length
    for (let k = 0; k < tiles.length; k++)
      for (let end = k + 2; end < tiles.length && end <= k + 1 + mostReplaced; end++) {
        const old = tiles.slice(k + 1, end)
        let best = old
        const walk = (way) => {
          for (const j of linked(board, way.at(-1) ?? tiles[k])) {
            if (j === tiles[end] && count(way) > count(best)) best = way
            const open = isRoom(j) && !taken.has(j) && !tiles.includes(j) && !way.includes(j)
            if (open && way.length < longestWay) walk([...way, j])
          }
        }
        walk([])
        if (best !== old) return throughRooms([...tiles.slice(0, k + 1), ...best, ...tiles.slice(end)])
      }
    return tiles
  }

  function next(starts, least) {
    let best = null
    for (const from of starts)
      for (const first of linked(board, from)) {
        if (!isRoom(first) || taken.has(first)) continue
        const tiles = longest(from, first)
        if (tiles.length >= least && tiles.length > (best?.tiles.length ?? 0)) best = { from, tiles }
      }
    best?.tiles.forEach((i) => taken.add(i))
    return best
  }

  const arms = []
  const paths = [...active].filter((i) => road.has(i) || pathAnchor(board[i]))
  const generators = [...active].filter((i) => board[i].id === 'generator')
  for (const [starts, least] of [
    [[entrance], 1],
    [paths, shortestArm],
    [generators, longChain],
  ])
    for (let arm; (arm = next(starts, least)); ) arms.push({ ...arm, built: arm.tiles.length })
  return arms
}

function presetRoute(board, arms, taken, boss) {
  let best = null
  for (const route of routesTo(boss)) {
    for (const arm of arms) {
      const at = route.indexOf(arm.tiles.at(-1))
      const way = route.slice(at + 1)
      const fits = at >= 0 && (arm.tiles[0] === route[0] || arm.built >= shortestArm)
      if (fits && at > (best?.at ?? -1) && !way.some((i) => taken.has(i))) best = { at, arm, way }
    }
  }
  if (best || arms.some((arm) => arm.from === entrance && arm.built >= freshStart)) return best
  for (const way of routesTo(boss)) {
    const inTheWay = way.slice(0, 8).filter((i) => board[i]).length
    if (inTheWay < (best?.inTheWay ?? 9) && !way.some((i) => taken.has(i)))
      best = { inTheWay, arm: { from: entrance, tiles: [], built: 0 }, way }
  }
  return best
}

function routeFor(board, arms, taken, boss) {
  if (!routesTo(boss).length) return null
  const preset = presetRoute(board, arms, taken, boss)
  let best = preset
  const cost = (way) => way.reduce((n, i, k) => n + (board[i] ? (k < reservedTiles ? 7 : 3) : 0), 0)
  if (best && !cost(best.way) && (best.arm.built || arms.every((arm) => arm.built < 2))) return best
  let score = best ? best.arm.built + best.way.length - cost(best.way) : 0
  const starts = arms.slice()
  if (!arms.some((arm) => arm.from === entrance && arm.built >= freshStart))
    starts.push({ from: entrance, tiles: [], built: 0 })
  for (const arm of starts) {
    const way = freeRoute(board, boss, taken, besideRoad, arm)
    const worth = arm.built + way.length
    if (way.length && worth > score) {
      best = { arm, way }
      score = worth
    }
  }
  if (best && preset && !preset.arm.built && best.arm.built && best.arm.tiles[0] !== preset.way[0])
    best.arm.alternative = preset.way.slice(0, reservedTiles)
  return best
}

export function findSnake(board) {
  const boss = board.findIndex((c) => c?.id === 'architect')
  const active = reachable(board)
  const road = roadFrom(board)
  const beside = (i) => adj[i].includes(boss)
  const arms = builtArms(board, active, road, boss)
  const taken = new Set(arms.flatMap(({ tiles }) => tiles))
  const complete = arms.some(({ tiles }) => tiles.some(beside))
  let reached = complete
  let growing = 0

  function lead(arm, way) {
    if (!way.length) return
    arm.tiles = [...arm.tiles, ...way]
    for (const i of way) taken.add(i)
    if (beside(way.at(-1))) reached = true
    growing++
  }

  function walk(start, headings, turn) {
    const tiles = []
    const crowded = (i, from) =>
      adj[i].some((j) => j !== from && (taken.has(j) || tiles.includes(j) || (active.has(j) && board[j].id === 'path')))
    const unused = (i) => i >= 0 && !board[i] && !taken.has(i) && !tiles.includes(i) && !besideRoad.has(i)
    const open = (i, from) => unused(i) && !(reached && beside(i)) && !crowded(i, from)
    let [from, ways, done] = [start, headings, false]
    while (!done && tiles.length < lookAhead) {
      const heading = ways.find((d) => open(neighbor(from, d), from))
      if (heading === undefined) break
      from += heading
      tiles.push(from)
      ways = turns[turn][heading]
      done = beside(from)
    }
    const walls = tiles.reduce((n, i) => n + 4 - adj[i].length, 0)
    return { from: start, tiles, score: tiles.length + wallBonus * walls + (done ? reachBonus : 0) }
  }
  const longer = (ways) => ways.reduce((a, b) => (b.score > a.score + 0.01 ? b : a))

  function extend(arm) {
    const tip = arm.tiles.at(-1)
    const heading = tip - (arm.tiles.at(-2) ?? arm.from)
    lead(arm, longer([0, 1].map((turn) => walk(tip, turns[turn][heading], turn))).tiles)
  }

  function begin(starts) {
    const ways = [...starts].flatMap((from) =>
      adj[from].flatMap((i) => (roadTiles.includes(i) ? [] : [0, 1].map((turn) => walk(from, [i - from], turn)))),
    )
    const best = ways.length && longer(ways)
    if (!best || best.tiles.length < shortestWay) return false
    const arm = { from: best.from, tiles: [], built: 0 }
    arms.push(arm)
    lead(arm, best.tiles)
    return true
  }

  const main = complete ? null : routeFor(board, arms, taken, boss)
  if (main) {
    if (!arms.includes(main.arm)) arms.unshift(main.arm)
    lead(main.arm, main.way)
    reached = true
  }
  for (const arm of arms) if (arm !== main?.arm && growing < growingArms && !beside(arm.tiles.at(-1))) extend(arm)
  for (const starts of [[entrance], road]) while (growing < growingArms && begin(starts));
  const stray = boss >= 0 && !reached && !routesTo(boss).length
  return { arms, boss, complete, stray }
}

export const builtTiles = ({ tiles, built }) => tiles.slice(0, built)
export const wayAhead = ({ tiles, built, alternative = [] }) => [
  ...tiles.slice(built, built + reservedTiles),
  ...alternative,
]

export function cellsOf(board, { arms, boss }) {
  const cells = Array(81).fill(null)
  for (const i of arms.flatMap(builtTiles)) cells[i] = baseRoom(board[i].id)
  if (boss >= 0) cells[boss] = 'architect'
  return cells
}
