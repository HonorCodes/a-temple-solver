import { bossRoute } from './rush.mjs'
import { restricted, biomes } from './rooms.mjs'
import {
  afterRun,
  atlasRules,
  atziriDoor,
  royalAtRisk,
  reachable,
  tile,
  adj,
  connects,
  sacrificePlan,
} from './engine.mjs'

export const chamber = (board) => board.findIndex((c) => c?.id === 'sacrifice' && c.t < 3)
export const architect = (board) => board.findIndex((c) => c?.id === 'architect')
export const newEncounter = (kind, atlasReady) => ({
  kind,
  area: '75+',
  secrets: atlasReady,
  cards: kind === 'altar' ? [{ id: 'sacrificial', tiles: [] }] : [],
  selected: 0,
  review: false,
})

export function pool(board, event) {
  if (event.kind !== 'console' || !reachable(board).has(architect(board))) return []
  if (event.area === 'Present') return ['reward', 'augments', 'uniques']
  return restricted.filter((id) => {
    if (biomes.includes(id)) return event.secrets
    if (id === 'access') return event.area === '75+' && !board.some((c) => c?.id === id)
    return true
  })
}

export function canMark(board, kind, i) {
  if (!Number.isInteger(i) || i < 0 || i >= board.length || i === 76) return false
  const c = board[i]
  if (kind === 'console') return !c
  return !!c && !c.locked && !['architect', 'sacrifice', 'sacrificial', 'path', ...restricted].includes(c.id)
}

export function restoreEncounter(board, event) {
  if (
    !event ||
    !['console', 'altar'].includes(event.kind) ||
    !Array.isArray(event.cards) ||
    event.cards.length > 12
  )
    return null
  const next = newEncounter(event.kind, event.secrets === true)
  if (['Present', 'Below 75', '75+'].includes(event.area)) next.area = event.area
  const allowed = pool(board, next)
  if (event.kind === 'altar') {
    if (chamber(board) < 0 || event.cards.length !== 1 || event.cards[0]?.id !== 'sacrificial') return null
  } else if (
    !allowed.length ||
    event.cards.some((c) => !allowed.includes(c?.id)) ||
    event.cards.filter((c) => c.id === 'access').length > 1
  )
    return null
  if (
    event.cards.some(
      (c) =>
        !Array.isArray(c.tiles) ||
        c.tiles.length > 81 ||
        !c.tiles.every((i) => canMark(board, event.kind, i)),
    )
  )
    return null
  next.cards = event.cards.map((c) => ({ id: c.id, tiles: [...new Set(c.tiles)] }))
  if (Number.isInteger(event.selected) && next.cards[event.selected]) next.selected = event.selected
  next.review = event.review === true && next.cards.some((c) => c.tiles.length)
  return next
}

function rushRewards(board, projected, cards) {
  const royal = cards.find((c) => c.card.id === 'access')
  if (!royal) return { board, moves: [] }
  let plans = [{ board, projected, moves: [] }]
  for (const entry of [royal, ...cards.filter((c) => c !== royal)]) {
    const choices = entry === royal ? [] : plans.slice()
    const seen = new Set()
    const { card, index } = entry
    for (const plan of plans) {
      if (plan.route?.ready && !plan.unsafe) continue
      for (const i of entry.choices) {
        if (plan.board[i]) continue
        const moves = [...plan.moves, { index, card, i }]
        const key =
          moves[0].i +
          ':' +
          moves
            .slice(1)
            .map((m) => m.i)
            .sort()
            .join()
        if (seen.has(key)) continue
        seen.add(key)
        const current = plan.board.slice()
        const after = plan.projected.slice()
        current[i] = after[i] = card
        const route = bossRoute(after)
        if (!route.tiles.length) continue
        const unsafe = royalAtRisk(current) || royalAtRisk(after)
        choices.push({ board: current, projected: after, moves, route, unsafe })
      }
    }
    choices.sort(
      (a, b) =>
        a.route.gaps.length - b.route.gaps.length ||
        a.moves.length - b.moves.length ||
        a.route.cost - b.route.cost ||
        Number(b.route.target === atziriDoor) - Number(a.route.target === atziriDoor),
    )
    const safe = choices.filter((p) => !p.unsafe).slice(0, 24)
    const provisional = choices.filter((p) => p.unsafe).slice(0, 24)
    plans = safe.concat(provisional)
  }
  const best = plans.find((p) => !p.unsafe)
  return best ? { board: best.board, moves: best.moves } : { board, moves: [], noSafeSlot: true }
}

export function encounterPlan(board, event, atlasReady, rush = false, rules = atlasRules({ atlasReady })) {
  if (event.kind === 'altar') return sacrificePlan(board, event.cards[0].tiles, rules.cap)
  const allowed = pool(board, event)
  const projected = afterRun(board, { ...rules, architectDefeated: event.area !== 'Present' }).board
  const active = reachable(projected)
  const priority = ['access', 'reward', 'gems', 'extraction']
  if (atlasReady) priority.push(priority.shift())
  const rank = (id) => (priority.includes(id) ? priority.indexOf(id) : priority.length)
  const cards = event.cards
    .flatMap(({ id, tiles }, index) => {
      if (!allowed.includes(id) || (id === 'access' && event.cards.findIndex((c) => c.id === id) !== index))
        return []
      const card = tile(id)
      const score = (i) => {
        const near = adj[i].filter((j) => active.has(j) && connects(card, projected[j]))
        return (
          (id === 'access' && i === atziriDoor ? 120 : 0) +
          (near.length ? 100 - near.length : 0) +
          (id === 'access' ? 12 - Math.floor(i / 9) - Math.abs((i % 9) - 4) : 0)
        )
      }
      const choices = tiles.filter((i) => canMark(board, 'console', i)).sort((a, b) => score(b) - score(a))
      return [{ index, card, choices }]
    })
    .sort((a, b) => rank(a.card.id) - rank(b.card.id))
  if (rush && allowed.includes('access')) return rushRewards(board, projected, cards)
  function assign(taken, entry, seen, slots = entry.choices) {
    for (const i of [...slots].sort((a, b) => Number(taken.has(a)) - Number(taken.has(b)))) {
      if (seen.has(i)) continue
      seen.add(i)
      if (!taken.has(i) || assign(taken, taken.get(i), seen)) {
        taken.set(i, entry)
        return true
      }
    }
    return false
  }
  function placement(taken) {
    const next = board.slice()
    const moves = Array.from(taken, ([i, { index, card }]) => {
      next[i] = card
      return { i, index, card }
    }).sort((a, b) => rank(a.card.id) - rank(b.card.id))
    return { board: next, moves }
  }
  function safePlacement(plan) {
    if (royalAtRisk(plan.board)) return false
    const next = projected.slice()
    for (const { i, card } of plan.moves) next[i] = card
    return !royalAtRisk(next)
  }
  const taken = new Map()
  for (const entry of cards) assign(taken, entry, new Set())
  const all = placement(taken)
  if (safePlacement(all)) return all

  let safe = new Map()
  for (const entry of cards) {
    for (const slot of entry.choices) {
      const trial = new Map(safe)
      if (!assign(trial, entry, new Set(), [slot])) continue
      if (!safePlacement(placement(trial))) continue
      safe = trial
      break
    }
  }
  return placement(safe)
}
