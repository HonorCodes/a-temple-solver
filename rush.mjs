import {
  adj,
  afterRun,
  atlasRules,
  atziriDoor as door,
  royalAtRisk,
  connects,
  eligible,
  options,
  place,
  reachable,
  tile,
  turnCards,
  solve,
  future,
} from './engine.mjs'
import { offered, restricted } from './rooms.mjs'

const entrance = 76
const gapCost = 10000

const ends = new Set(['vault', ...restricted.filter((id) => id !== 'access')])
function distances(board, costs, start, terminals) {
  const distance = new Float64Array(81).fill(Infinity)
  const parent = new Int16Array(81).fill(-1)
  const queue = [start]
  distance[start] = costs[start]
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h]
    for (const j of adj[i]) {
      const d = distance[i] + costs[j]
      if (d >= distance[j] || (board[i] && board[j] && !connects(board[i], board[j]))) continue
      if ((!board[j] && terminals.has(i)) || (!board[i] && terminals.has(j))) continue
      distance[j] = d
      parent[j] = i
      queue.push(j)
    }
  }
  return { distance, parent }
}

export function bossRoute(board, active = reachable(board)) {
  const access = board.findIndex((c) => c?.id === 'access')
  const boss = board.findIndex((c) => c?.id === 'architect')
  const target = access >= 0 ? access : boss
  const stage = access >= 0 ? 'atziri' : boss >= 0 ? 'architect' : 'missing'
  const blocked = { stage, target, tiles: [], gaps: [], ready: false, cost: Infinity }
  if (target < 0 || !board[entrance]) return blocked
  const costs = board.map((c, i) => {
    if (!c) return gapCost + 1 + (access < 0 && i === door ? 200 : 0)
    if (i === boss && access >= 0) return 3500
    return c.id === 'path' ? 1 : 15
  })
  const terminals = new Set([...active].filter((i) => ends.has(board[i].id)))
  const fields = [distances(board, costs, target, terminals)]
  let junction = entrance
  let cost = fields[0].distance[entrance]
  if (access >= 0) {
    const fromEntry = distances(board, costs, entrance, terminals)
    const fromDoor = distances(board, costs, door, terminals)
    cost = Infinity
    for (let i = 0; i < 81; i++) {
      const sum = fromEntry.distance[i] + fields[0].distance[i] + fromDoor.distance[i] - 2 * costs[i]
      if (sum < cost) {
        cost = sum
        junction = i
      }
    }
    fields.push(fromEntry, fromDoor)
  }
  if (!Number.isFinite(cost)) return blocked
  const route = new Set()
  for (const { parent } of fields) {
    for (let i = junction; i >= 0; i = parent[i]) route.add(i)
  }
  const tiles = [...route]
  const gaps = tiles.filter((i) => !board[i])
  return { stage, target, tiles, gaps, ready: !gaps.length, cost }
}

export function royalSlot(board, tiles, rules = atlasRules()) {
  const projected = afterRun(board, { ...rules, architectDefeated: true }).board
  let best = Infinity,
    pick
  for (const i of tiles) {
    const copy = board.slice()
    copy[i] = tile('access')
    if (royalAtRisk(copy)) continue
    const next = projected.slice()
    next[i] = copy[i]
    if (royalAtRisk(next)) continue
    const { cost } = bossRoute(next)
    if (!Number.isFinite(cost)) continue
    if (cost < best || (cost === best && i === door)) {
      best = cost
      pick = i
    }
  }
  return pick
}

function comparePlans(a, b) {
  return (
    a.route.gaps.length - b.route.gaps.length ||
    a.moves.length - b.moves.length ||
    Number(a.openedEarly) - Number(b.openedEarly) ||
    Number(b.active.has(door)) - Number(a.active.has(door)) ||
    a.stored - b.stored ||
    a.route.cost - b.route.cost
  )
}

function extend(state, cards, cap) {
  const { board, remaining, active, route } = state
  const frontier = options(board, active)
  const seen = new Set()
  const next = []
  for (const index of remaining) {
    const card = cards[index]
    const key = card.id + ':' + card.mask
    if (seen.has(key) || (card.id === 'sacrifice' && board.some((c) => c?.id === card.id))) continue
    seen.add(key)
    for (const [i, near] of frontier) {
      if (!eligible(board, i, card, near)) continue
      const b = place(board, i, card, cap)
      const connected = reachable(b)
      if (!connected.has(i) || [...active].some((j) => !connected.has(j))) continue
      const path = bossRoute(b, connected)
      if (!path.tiles.length || path.gaps.length > route.gaps.length) continue
      if (
        !path.tiles.includes(i) &&
        !adj[i].some((j) => (card.id === 'path' ? path.tiles : path.gaps).includes(j))
      )
        continue
      const exposed = royalAtRisk(b, connected)
      if (exposed && path.gaps.length >= remaining.length) continue
      const candidate = {
        exposed,
        openedEarly: state.openedEarly || exposed,
        board: b,
        active: connected,
        route: path,
        remaining: remaining.filter((n) => n !== index),
        moves: [...state.moves, { index, i }],
        stored: state.stored + Number(!!card.source),
      }
      next.push(candidate)
    }
  }
  return next
}

function doorDistances(board, access) {
  const isolated = reachable(board, access)
  const costs = board.map((card, i) => {
    if (i === door) return 0
    if (card) return card.id === 'path' && !isolated.has(i) ? 1 : Infinity
    return adj[i].some((j) => isolated.has(j)) ? Infinity : 1
  })
  return distances(board, costs, door, new Set()).distance
}

function prepareDoor(state, cards, cap) {
  const { board, route, active } = state
  if (active.has(door) || !route.tiles.length || royalAtRisk(board, active)) return
  const beforeConsole = route.stage === 'architect'
  if (beforeConsole && !route.ready) return
  if (!beforeConsole && (state.moves.length || route.target === door)) return
  const distance = beforeConsole
    ? board.map((_, i) => Math.floor(i / 9) + Math.abs(door - (i % 9)))
    : doorDistances(board, route.target)
  while (!state.active.has(door)) {
    let pick
    let closest = Math.min(...[...state.active].map((i) => distance[i]))
    for (const [i, near] of options(state.board, state.active)) {
      if ((beforeConsole && i === door) || distance[i] >= closest) continue
      const index = state.remaining.find(
        (n) => cards[n].id === 'path' && eligible(state.board, i, cards[n], near),
      )
      if (index === undefined) continue
      closest = distance[i]
      pick = { i, index }
    }
    if (!pick) break
    const next = place(state.board, pick.i, cards[pick.index], cap)
    const connected = reachable(next)
    if (royalAtRisk(next, connected)) break
    state.moves.push(pick)
    state.remaining = state.remaining.filter((n) => n !== pick.index)
    state.board = next
    state.active = connected
    state.route = bossRoute(next, connected)
  }
}

export function rushPlan(board, hand, inventory, cap = 3) {
  const cards = turnCards(hand, inventory)
  let best = {
    board,
    openedEarly: false,
    route: bossRoute(board),
    active: reachable(board),
    moves: [],
    stored: 0,
    remaining: cards.flatMap((c, i) => (offered.includes(c.id) ? [i] : [])),
  }
  let beam = [best]
  for (
    let depth = 0;
    depth < cards.length && beam.length && !best.route.ready && best.route.tiles.length;
    depth++
  ) {
    const candidates = beam.flatMap((s) => extend(s, cards, cap)).sort(comparePlans)
    const safe = []
    const provisional = []
    const seen = new Set()
    for (const candidate of candidates) {
      const group = candidate.exposed ? provisional : safe
      if (group.length >= 14) continue
      const key = candidate.moves
        .map((m) => cards[m.index].id + ':' + cards[m.index].mask + '@' + m.i)
        .sort()
        .join()
      if (seen.has(key)) continue
      seen.add(key)
      group.push(candidate)
    }
    if (safe.length && comparePlans(safe[0], best) < 0) best = safe[0]
    beam = safe.concat(provisional)
  }
  prepareDoor(best, cards, cap)
  const result = best.board.slice()
  const spend = []
  for (const { index, i } of best.moves) {
    if (cards[index].source) spend.push({ n: cards[index].source - 1, i })
    result[i] = tile(result[i].id, result[i].t, result[i].mask)
  }
  return {
    board: result,
    cards,
    moves: best.moves,
    spend,
    skipped: best.remaining.filter((i) => i < hand.length),
    route: best.route,
  }
}

export function calculatePlan(state) {
  const { board, hand, inventory, rush, farm } = state
  const rules = atlasRules(state)
  if (!hand) return future(board, farm, { ...rules, used: state.used })
  return rush || royalAtRisk(board)
    ? rushPlan(board, hand, inventory, rules.cap)
    : solve(board, hand, inventory, farm, rules)
}
