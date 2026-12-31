import { bossRoute, companions, stepsTo, waitsForAtziri } from './rush.mjs'
import { findSnake, wayAhead } from './snake.mjs'
import { restricted, biomes } from './rooms.mjs'
import { vaultLimit } from './blueprint.mjs'
import { layoutOf, layoutStatus } from './target.mjs'
import {
  afterRun,
  atlasRules,
  atziriDoor,
  royalAtRisk,
  reachable,
  tile,
  adj,
  growthTiles,
  blocksGrowth,
  chestRarity,
  withoutSealedLabs,
} from './engine.mjs'

export const architect = (board) => board.findIndex((c) => c?.id === 'architect')
export const newEncounter = (kind, atlasReady) => ({
  kind,
  area: '75+',
  secrets: atlasReady,
  cards: [],
  tiles: [],
  review: false,
})

export function canUseConsole({ board, run, rush, redraw, consoleUsed }) {
  return !redraw && !consoleUsed && (!!run || !rush || !board.some((c) => c?.id === 'access'))
}

export function pool(board, event) {
  if (event.kind !== 'console' || !reachable(board).has(architect(board))) return []
  if (event.area === 'Present') return ['reward', 'augments', 'uniques']
  return restricted.filter((id) => {
    if (biomes.includes(id)) return event.secrets
    if (id === 'access') return event.area === '75+' && !board.some((c) => c?.id === id)
    return true
  })
}

export const canMark = (board, i) => Number.isInteger(i) && i >= 0 && i < board.length && i !== 76 && !board[i]

function spentCards({ cards, placed = [] }) {
  const spent = new Set()
  for (const { id } of placed) spent.add(cards.findIndex((c, n) => c.id === id && !spent.has(n)))
  return spent
}

function restorePlaced(saved, { cards, tiles }) {
  const placed = Array.isArray(saved) ? saved.map((p) => ({ i: p?.i, id: p?.id })) : []
  const known = placed.every(({ i }, n) => tiles.includes(i) && placed.findIndex((p) => p.i === i) === n)
  return known && !spentCards({ cards, placed }).has(-1) ? placed : []
}

export function restoreEncounter(board, event) {
  if (
    !event ||
    event.kind !== 'console' ||
    !Array.isArray(event.cards) ||
    event.cards.length > 12
  )
    return null
  const next = newEncounter(event.kind, event.secrets === true)
  if (['Present', 'Below 75', '75+'].includes(event.area)) next.area = event.area
  const allowed = pool(board, next)
  if (
    !allowed.length ||
    event.cards.some((c) => !allowed.includes(c?.id)) ||
    event.cards.filter((c) => c.id === 'access').length > 1
  )
    return null
  const groups = event.tiles === undefined ? event.cards.map((c) => c.tiles) : [event.tiles]
  if (
    groups.some(
      (tiles) =>
        !Array.isArray(tiles) || tiles.length > 81 || !tiles.every((i) => canMark(board, i)),
    )
  )
    return null
  next.cards = event.cards.map(({ id }) => ({ id }))
  next.tiles = [...new Set(groups.flat())]
  const placed = restorePlaced(event.placed, next)
  if (placed.length) next.placed = placed
  next.review = event.review === true && !!next.cards.length && !!next.tiles.length && groups.length === 1
  if (next.review && Array.isArray(event.picks)) {
    const picks = [...new Set(event.picks.filter((i) => Number.isInteger(i) && next.cards[i]))]
    if (picks.length) next.picks = picks
  }
  return next
}

const joined = (layout) => [...reachable(layout)].filter((i) => waitsForAtziri(layout[i])).length
const wasted = (before, after, route) => !route.ready && joined(after) > joined(before)

function leavesBehind(layout) {
  const active = reachable(layout)
  const open = active.has(layout.findIndex((c) => c?.id === 'access'))
  return open && layout.some((c, i) => c?.along && !active.has(i))
}

const tooSoon = (before, after, route) =>
  wasted(before, after, route) || (leavesBehind(after) && !leavesBehind(before))

function rushRewards(board, projected, cards, open) {
  const royal = cards.find((c) => c.card.id === 'access')
  if (!royal && !projected.some((c) => c?.id === 'access')) return { moves: withForest(board, projected, cards, [], open) }
  let plans = [{ board, projected, moves: [], route: bossRoute(projected), unsafe: royalAtRisk(projected), hasty: false }]
  const ordered = royal ? [royal, ...cards.filter((c) => c !== royal)] : cards
  for (const entry of ordered) {
    const choices = entry === royal ? [] : plans.slice()
    const seen = new Set()
    const { card, index } = entry
    for (const plan of plans) {
      if (entry !== royal && plan.route.ready && !plan.unsafe) continue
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
        if (!route.tiles.length || (!route.ready && blocksGrowth(after, open)) || wasted(plan.projected, after, route)) continue
        const unsafe = royalAtRisk(current) || royalAtRisk(after)
        choices.push({ board: current, projected: after, moves, route, unsafe, hasty: leavesBehind(after) })
      }
    }
    choices.sort(
      (a, b) =>
        Number(a.hasty) - Number(b.hasty) ||
        a.route.steps - b.route.steps ||
        Number(a.route.detour) - Number(b.route.detour) ||
        a.moves.length - b.moves.length ||
        a.route.cost - b.route.cost ||
        Number(b.route.target === atziriDoor) - Number(a.route.target === atziriDoor),
    )
    const safe = choices.filter((p) => !p.unsafe).slice(0, 24)
    const provisional = choices.filter((p) => p.unsafe).slice(0, 24)
    plans = safe.concat(provisional)
  }
  const best = plans.find((p) => !p.unsafe && p.route.tiles.length)
  if (!best) return { moves: withForest(board, projected, cards, [], open), noSafeSlot: !!royal }
  const moves = withForest(board, projected, cards, best.moves, open)
  const layout = withRewards(projected, moves)
  const road = bossRoute(layout)
  for (const { index, card, choices } of cards) {
    if (!['reward', 'gems'].includes(card.id) || moves.some((m) => m.index === index)) continue
    for (const i of choices) {
      if (moves.some((m) => m.i === i) || !adj[i].some((j) => road.tiles.includes(j))) continue
      const candidate = [...moves, { index, card, i }]
      const after = withRewards(projected, candidate)
      if (!reachable(after).has(i) || blocksGrowth(after, open)) continue
      if (royalAtRisk(withRewards(board, candidate)) || royalAtRisk(after)) continue
      const route = bossRoute(after)
      if (route.cost > road.cost || routeGaps(route) > routeGaps(road) || tooSoon(layout, after, route)) continue
      moves.push({ index, card, i })
      break
    }
  }
  return { moves }
}

const isForest = (c) => c?.id === 'Forest'

function withForest(board, projected, cards, moves, open) {
  const forest = cards.find(({ card, index }) => isForest(card) && !moves.some((m) => m.index === index))
  if (!forest || projected.some(isForest)) return moves.slice()
  const { index, card, choices } = forest
  const before = withRewards(projected, moves)
  let best = { passed: true, steps: Infinity, moves: moves.slice() }
  for (const i of choices) {
    if (i === atziriDoor || moves.some((m) => m.i === i)) continue
    const chosen = [...moves, { index, card, i }]
    const [current, after] = [board, projected].map((layout) => withRewards(layout, chosen))
    const route = bossRoute(after, { along: [i] })
    if (tooSoon(before, after, route) || royalAtRisk(current) || royalAtRisk(after) || blocksGrowth(after, open)) continue
    const passed = !reachable(after).has(i) && !companions(after).apart.includes(i)
    const steps = route.tiles.length ? route.steps : stepsTo(after, i)
    if (passed < best.passed || (passed === best.passed && steps < best.steps)) best = { passed, steps, moves: chosen }
  }
  return best.moves
}

function withRewards(layout, moves) {
  const next = layout.slice()
  for (const { i, card } of moves) next[i] = card
  return next
}

function opensVault(before, after) {
  const active = reachable(before)
  return [...reachable(after)].some((i) => after[i].id === 'reward' && !after[i].wanted && !active.has(i))
}

function preferOpenSlots(choices, board, active) {
  const walkable = reachable(withoutSealedLabs(board))
  if (walkable.size === active.size) return choices
  const cutOff = (i) => adj[i].some((j) => active.has(j)) && !adj[i].some((j) => walkable.has(j))
  return choices.toSorted((a, b) => cutOff(a) - cutOff(b))
}

function farmRewards(board, projected, cards, open) {
  const key = cards.find((entry) => entry.card.id === 'access')
  const saving = cards.some((entry) => entry.early)
  const withKey = (i) => (i === undefined ? projected : withRewards(projected, [{ i, card: key.card }]))
  const opens = (i) => saving && opensVault(projected, withKey(i))
  const safe = (moves, start) => {
    const next = withRewards(projected, moves)
    if (saving && opensVault(start, next)) return false
    return !royalAtRisk(withRewards(board, moves)) && !royalAtRisk(next) && !blocksGrowth(next, open)
  }
  let best = []
  let bestScore = 0
  const doors = (key?.choices ?? []).toSorted((a, b) => opens(a) - opens(b))
  for (const reserved of [...doors, undefined]) {
    if (best.length && opens(reserved)) break
    const start = withKey(reserved)
    const moves = []
    if (reserved !== undefined) moves.push({ i: reserved, index: key.index, card: key.card })
    for (const { index, card, choices, early, apart } of cards) {
      if (card.id === 'access') continue
      const waits = card.id === 'reward' && early
      const next = withRewards(projected, moves)
      const active = reachable(next)
      const isNear = (i) => adj[i].some((j) => active.has(j) || (!next[j] && open.has(j)))
      const near = waits ? [] : preferOpenSlots(choices.filter(isNear), next, active).map((i) => ({ index, card, i }))
      const later = apart.map((i) => ({ index, card, i, saved: waits || true }))
      const move = [...near, ...later].find((m) => !next[m.i] && safe([...moves, m], start))
      if (move) moves.push(move)
    }
    if (!safe(moves, start)) continue
    const score = cards.reduce((n, entry) => n * 2 + Number(moves.some((m) => m.index === entry.index)), 0)
    if (score > bestScore) {
      best = moves
      bestScore = score
    }
    if (best.length === cards.length) break
  }
  return { moves: cards.flatMap((entry) => best.filter((m) => m.index === entry.index)) }
}

function routeGaps(route) {
  return route.tiles.length ? route.gaps.length + Number(route.detour) : Infinity
}

function slotRank(i, replaced, active, open, next) {
  if (replaced) return replaced.card.id === 'reward' ? 4 : 3
  if (adj[i].some((j) => active.has(j))) return 0
  return adj[i].some((j) => open.has(j) && !next[j]) ? 1 : 2
}

function optionalSlot(board, projected, moves, open, entry, rush) {
  const next = withRewards(projected, moves)
  const active = reachable(next)
  const route = next.some((c) => c?.id === 'access') ? bossRoute(next) : null
  let best
  const choices = rush ? entry.choices : preferOpenSlots(entry.choices, next, active)
  for (const i of choices) {
    const replaced = moves.find((m) => m.i === i)
    if (replaced && (replaced.card.id === 'access' || replaced.optional)) continue
    const after = next.slice()
    after[i] = entry.card
    const current = withRewards(board, moves)
    current[i] = entry.card
    if (royalAtRisk(current) || royalAtRisk(after) || blocksGrowth(after, open)) continue
    if (rush && tooSoon(next, after, bossRoute(after))) continue
    const gaps = route ? routeGaps(bossRoute(after)) : 0
    if (route && (!Number.isFinite(gaps) || gaps > routeGaps(route))) continue
    const rank = entry.early && opensVault(next, after) ? 3.5 : slotRank(i, replaced, active, open, next)
    if (!best || gaps < best.gaps || (gaps === best.gaps && rank < best.rank))
      best = { i, gaps, rank, replaces: replaced?.card.id }
  }
  return best
}

function royalChoice(board, projected, moves, cards, open, key) {
  const chosen = moves.filter((m) => m.optional)
  const layout = withRewards(projected, chosen)
  const automatic = cards.filter((c) => moves.some((m) => !m.optional && m.index === c.index))
  const candidates = [key, ...automatic].map((c) => ({
    ...c,
    choices: c.choices.filter((i) => !layout[i]),
  }))
  const planned = farmRewards(withRewards(board, chosen), layout, candidates, open).moves
  const placement = planned.find((m) => m.index === key.index)
  if (!placement) return
  const replaced = automatic.find((c) => !planned.some((m) => m.index === c.index))
  return {
    i: placement.i,
    replaces: replaced?.card.id,
    keep: [...planned.filter((m) => m !== placement), ...chosen],
  }
}

function optionalRewards(board, projected, base, cards, picks, open, optionalKey, rush) {
  let moves = base.moves
  function suggestions() {
    const remaining = cards.filter((c) => !moves.some((m) => m.index === c.index))
    return remaining.flatMap((entry) => {
      const { card, index } = entry
      const choice =
        card.id === 'access'
          ? optionalKey && royalChoice(board, projected, moves, cards, open, entry)
          : optionalSlot(board, projected, moves, open, entry, rush)
      if (!choice || choice.replaces === card.id) return []
      const move = {
        index,
        i: choice.i,
        card: { ...card, wanted: true },
        optional: true,
        replaces: choice.replaces,
      }
      return [{ move, keep: choice.keep ?? moves.filter((m) => m.i !== choice.i) }]
    })
  }
  let optional = suggestions()
  for (const index of picks) {
    const choice = optional.find((c) => c.move.index === index)
    if (!choice) continue
    moves = choice.keep.concat(choice.move)
    optional = suggestions()
  }
  return { ...base, board: withRewards(board, moves), moves, optional: optional.map((c) => c.move) }
}

const placedRooms = (placed = []) => placed.map(({ i, id }) => ({ i, card: tile(id) }))
export const withPlaced = (board, { placed }) => withRewards(board, placedRooms(placed))

export function planEncounter(state) {
  const { board, encounter, atlasReady, rush } = state
  const rules = { ...atlasRules(state), layout: layoutOf(state) }
  const solve = (event) => encounterPlan(board, event, atlasReady, rush, rules)
  const { placed = [] } = encounter
  const whole = solve({ ...encounter, placed: [] })
  const isPlaced = (m) => placed.some((p) => p.i === m.i && p.id === m.card.id)
  const moves = whole.moves.filter((m) => !isPlaced(m))
  return moves.length + placed.length === whole.moves.length ? { ...whole, moves } : solve(encounter)
}

function stepsFrom(board, active) {
  const steps = new Map([...active].map((i) => [i, 0]))
  for (const [i, n] of steps) for (const j of adj[i]) if (!board[j] && !steps.has(j)) steps.set(j, n + 1)
  return (i) => steps.get(i) ?? 99
}

export function encounterPlan(board, event, atlasReady, rush = false, rules = atlasRules({ atlasReady })) {
  const allowed = pool(board, event)
  const spent = spentCards(event)
  const standing = withPlaced(board, event)
  const slots = [...new Set(event.tiles)].filter((i) => canMark(standing, i))
  const projected = withPlaced(afterRun(board, { ...rules, architectDefeated: event.area !== 'Present' }).board, event)
  const active = reachable(projected)
  const open = growthTiles(projected, active)
  const reserved = rules.snake ? findSnake(projected).arms.flatMap(wayAhead) : []
  const kept = rules.layout && layoutStatus(projected, rules.layout)
  const isPlanned = (i) => reserved.includes(i) || !!kept?.landing.has(i) || !!rules.layout?.[i]
  const steps = stepsFrom(projected, active)
  const farthest = slots.filter((i) => !isPlanned(i)).sort((a, b) => steps(b) - steps(a))
  const apart = rules.snake || rules.layout ? farthest : []
  const limit = vaultLimit(rules)
  const early = chestRarity(projected, rules, active) < limit && limit
  const priority = atlasReady ? ['reward', 'gems', 'access'] : ['access', 'reward', 'gems']
  const rank = (id) => (priority.includes(id) ? priority.indexOf(id) : priority.length)
  const cards = event.cards
    .flatMap(({ id }, index) => {
      if (spent.has(index) || !allowed.includes(id)) return []
      if (id === 'access' && event.cards.findIndex((c) => c.id === id) !== index) return []
      const score = (i) => {
        const near = adj[i].filter((j) => active.has(j))
        return (
          (isPlanned(i) ? -60 : 0) +
          (id === 'access' && i === atziriDoor ? 120 : 0) +
          (near.length ? 100 - near.length : 0) +
          (id === 'access' ? 12 - Math.floor(i / 9) - Math.abs((i % 9) - 4) : 0)
        )
      }
      const choices = slots.slice().sort((a, b) => score(b) - score(a))
      return [{ index, card: tile(id), choices, early, apart }]
    })
    .sort((a, b) => rank(a.card.id) - rank(b.card.id))
  const optionalKey = atlasReady && !rush
  const base = rush
    ? rushRewards(
        standing,
        projected,
        cards.filter((c) => c.card.id !== 'uniques'),
        open,
      )
    : farmRewards(
        standing,
        projected,
        cards.filter((c) => priority.includes(c.card.id) && !(optionalKey && c.card.id === 'access')),
        open,
      )
  return optionalRewards(standing, projected, base, cards, event.picks ?? [], open, optionalKey, rush)
}
