import { royalSlot } from './rush.mjs'
import { restricted, biomes } from './rooms.mjs'
import { royalAtRisk, reachable, tile, adj, connects, sacrificePlan } from './engine.mjs'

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

export function encounterPlan(board, event, atlasReady, rush = false) {
  if (event.kind === 'altar') return sacrificePlan(board, event.cards[0].tiles)
  const allowed = pool(board, event)
  if (rush && event.kind === 'console') {
    if (!allowed.includes('access')) return { board, moves: [] }
    const index = event.cards.findIndex((c) => c.id === 'access')
    if (index < 0) return { board, moves: [] }
    const slots = event.cards[index].tiles.filter((i) => canMark(board, 'console', i))
    const i = royalSlot(board, slots)
    if (i === undefined) return { board, moves: [], noSafeSlot: true }
    const next = board.slice()
    const card = tile('access')
    next[i] = card
    return { board: next, moves: [{ index, i, card }] }
  }
  const active = reachable(board)
  const priority = ['access', 'reward', 'gems', 'extraction']
  if (atlasReady) priority.push(priority.shift())
  const rank = (id) => (priority.includes(id) ? priority.indexOf(id) : priority.length)
  const cards = event.cards
    .flatMap(({ id, tiles }, index) => {
      if (!allowed.includes(id) || (id === 'access' && event.cards.findIndex((c) => c.id === id) !== index))
        return []
      const card = tile(id)
      const score = (i) => {
        const near = adj[i].filter((j) => active.has(j) && connects(card, board[j]))
        return (
          (id === 'access' && i === 4 ? 120 : 0) +
          (near.length ? 100 - near.length : 0) +
          (id === 'access' ? 12 - Math.floor(i / 9) - Math.abs((i % 9) - 4) : 0)
        )
      }
      const choices = tiles.filter((i) => canMark(board, 'console', i)).sort((a, b) => score(b) - score(a))
      return [{ index, card, choices }]
    })
    .sort((a, b) => rank(a.card.id) - rank(b.card.id))
  const taken = new Map()
  function assign(entry, seen) {
    for (const i of [...entry.choices].sort((a, b) => Number(taken.has(a)) - Number(taken.has(b)))) {
      if (seen.has(i)) continue
      seen.add(i)
      if (!taken.has(i) || assign(taken.get(i), seen)) {
        taken.set(i, entry)
        return true
      }
    }
    return false
  }
  for (const entry of cards) assign(entry, new Set())
  const next = board.slice()
  const moves = Array.from(taken, ([i, { index, card }]) => {
    next[i] = card
    return { i, index, card }
  }).sort((a, b) => rank(a.card.id) - rank(b.card.id))
  if (!royalAtRisk(next)) return { board: next, moves }

  const safe = board.slice()
  const kept = []
  for (const move of moves) {
    const alternatives = taken.get(move.i).choices.filter((j) => !taken.has(j))
    for (const i of [move.i, ...alternatives]) {
      if (safe[i]) continue
      safe[i] = move.card
      if (!royalAtRisk(safe)) {
        kept.push({ ...move, i })
        break
      }
      safe[i] = null
    }
  }
  return { board: safe, moves: kept }
}
