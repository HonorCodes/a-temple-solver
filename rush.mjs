import {
  adj,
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
const door = 4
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

export function royalSlot(board, tiles) {
  let best = Infinity,
    pick
  for (const i of tiles) {
    const copy = board.slice()
    copy[i] = tile('access')
    const { cost } = bossRoute(copy)
    if (cost < best || (cost === best && i === door)) {
      best = cost
      pick = i
    }
  }
  return pick
}

function priority(state) {
  const { route, moves, stored } = state
  return route.gaps.length * 1000000 + moves.length * 5000 + stored * 2500 + (route.cost % gapCost)
}

function extend(state, cards) {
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
      const b = place(board, i, card)
      const connected = reachable(b)
      if (!connected.has(i) || [...active].some((j) => !connected.has(j))) continue
      const path = bossRoute(b, connected)
      if (!path.tiles.length || path.gaps.length > route.gaps.length) continue
      if (
        !path.tiles.includes(i) &&
        !adj[i].some((j) => (card.id === 'path' ? path.tiles : path.gaps).includes(j))
      )
        continue
      const candidate = {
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

function prepareDoor(state, cards) {
  if (state.route.stage !== 'architect' || !state.route.ready || state.active.has(door)) return
  const distance = (i) => Math.floor(i / 9) + Math.abs(4 - (i % 9))
  for (;;) {
    let pick
    let closest = Math.min(...[...state.active].map(distance))
    for (const [i, near] of options(state.board, state.active)) {
      if (i === door || distance(i) >= closest) continue
      const index = state.remaining.find(
        (n) => cards[n].id === 'path' && eligible(state.board, i, cards[n], near),
      )
      if (index === undefined) continue
      closest = distance(i)
      pick = { i, index }
    }
    if (!pick) break
    state.moves.push(pick)
    state.remaining = state.remaining.filter((n) => n !== pick.index)
    state.board = place(state.board, pick.i, cards[pick.index])
    state.active = reachable(state.board)
    state.route = bossRoute(state.board)
  }
}

export function rushPlan(board, hand, inventory) {
  const cards = turnCards(hand, inventory)
  let best = {
    board,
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
    const candidates = beam.flatMap((s) => extend(s, cards)).sort((a, b) => priority(a) - priority(b))
    const seen = new Set()
    beam = []
    for (const candidate of candidates) {
      const key = candidate.moves
        .map((m) => cards[m.index].id + ':' + cards[m.index].mask + '@' + m.i)
        .sort()
        .join()
      if (seen.has(key)) continue
      seen.add(key)
      beam.push(candidate)
      if (beam.length === 14) break
    }
    if (beam.length && priority(beam[0]) < priority(best)) best = beam[0]
  }
  prepareDoor(best, cards)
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

export function calculatePlan({ board, hand, inventory, rush, farm }) {
  if (!hand) return future(board, farm)
  return rush ? rushPlan(board, hand, inventory) : solve(board, hand, inventory, farm)
}
