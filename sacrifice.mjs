import { needsAnchor, sacrificable, unsureAnchors } from './connections.mjs'
import {
  adj,
  adjustTiers,
  atlasRules,
  eligible,
  farmWorth,
  linked,
  lowersTier,
  options,
  place,
  playMoves,
  raiseRoom,
  reachable,
  royalAtRisk,
  tile,
} from './engine.mjs'
import { layoutWorth } from './planner.mjs'
import { snakeJudge } from './snake-plan.mjs'
import { restricted } from './rooms.mjs'
import { bossRoute, roadWorth } from './rush.mjs'
import { fits, layoutStatus } from './target.mjs'

const highestTier = 3
const untouchable = new Set(['architect', 'sacrifice', ...restricted])

export const chamber = (board, active = reachable(board)) =>
  board.findIndex((c, i) => c?.id === 'sacrifice' && active.has(i))

function raised(board, altar, cap) {
  const c = board[altar]
  return c.t < highestTier ? place(board, altar, { ...c, t: c.t + 1 }, cap) : board
}

function emptied(board, i, cap) {
  const next = board.slice()
  next[i] = null
  return adjustTiers(board, next, cap)
}

export const cleared = (board, i, altar, cap) => raised(emptied(board, i, cap), altar, cap)

export function fitsAt(board, i, card) {
  const active = reachable(board)
  const near = adj[i].filter((j) => active.has(j))
  return near.length > 0 && eligible(board, i, card, near, active)
}

export function carryOut(state, { cards, moves, spend, sacrifice }) {
  const { cap } = atlasRules(state)
  let board = playMoves(state, cards, moves.filter((m) => !m.after))
  if (!board) return null
  if (sacrifice) {
    const altar = chamber(board)
    if (altar < 0 || !sacrificable(board).includes(sacrifice.i)) return null
    board = cleared(board, sacrifice.i, altar, cap)
    for (const { index, i } of moves.filter((m) => m.after)) {
      const { id, t, mask } = cards[index]
      if (!fitsAt(board, i, cards[index])) return null
      board = place(board, i, tile(id, t, mask), cap)
    }
  }
  for (const { n, i } of spend) {
    if (state.inventory[n].startsWith('add:')) continue
    if (!board[i]) return null
    if (state.inventory[n] === 'upgrade') board = raiseRoom(board, i, cap)
    if (state.inventory[n] === 'lock') board = board.with(i, { ...board[i], locked: true })
  }
  return board
}

function withoutMove(state, { board, cards, spend }, { i }, others, cap) {
  const replay = playMoves(state, cards, others)
  const boosted = spend.some(({ n }) => ['upgrade', 'lock'].includes(state.inventory[n]))
  if (!replay || !boosted) return replay
  const rest = emptied(board, i, cap)
  return rest.every((c, j) => c?.id === replay[j]?.id) ? rest : null
}

function unusedRooms(state, plan, cap) {
  const { board, cards, moves } = plan
  const waiting = (index) => moves.every((m) => m.index !== index)
  const left = [...cards.keys()].filter(waiting).map((index) => ({ index, moves, board }))
  const spares = moves.flatMap((m) => {
    const others = moves.filter((x) => x !== m)
    const rest = m.side && withoutMove(state, plan, m, others, cap)
    return rest ? [{ index: m.index, moves: others, board: rest }] : []
  })
  return [...left, ...spares].filter(({ index }) => !needsAnchor(cards[index].id))
}

function layoutJudge(state, plan, layout, rules, raises) {
  const { board, cards } = plan
  const { cells } = layout
  const { landing } = layoutStatus(board, cells)
  const worth = layoutWorth(board, layout, rules)
  const now = worth(board)
  const lift = (next) => worth(next) - now
  const unused = plan.reroll ? [] : unusedRooms(state, plan, rules.cap)
  const loose = (rest, i) => rest === board || sacrificable(rest).includes(i)
  const fill = (i) => unused.find(({ index, board: rest }) => cards[index].id === cells[i] && loose(rest, i))
  return {
    lift,
    fill,
    gain(next, i) {
      if (lowersTier(board, next)) return 0
      const card = fill(i) && cards[fill(i).index]
      return lift(card && fitsAt(next, i, card) ? place(next, i, card, rules.cap) : next)
    },
    spare: (i) => !fits(board, cells, i) && (!!cells[i] || (raises && board[i].id === 'path')),
    open: (i) => !cells[i] && !landing.has(i),
  }
}

function judge(state, plan, layout, rules, raises) {
  if (state.rush) return roadWorth(plan.board, raises)
  if (layout?.arms) return { ...snakeJudge(plan.board, rules), snake: true }
  if (layout) return layoutJudge(state, plan, layout, rules, raises)
  return farmWorth(plan.board, state.farm, rules)
}

function keepUpgrade(state, plan, altar, cap) {
  const { board, spend } = plan
  const paid = spend.find(({ n, i }) => i === altar && state.inventory[n] === 'upgrade')
  if (!paid || board[altar].t !== highestTier) return plan
  const { id, t, mask, locked } = board[altar]
  const lowered = adjustTiers(board, board.with(altar, { ...tile(id, t - 1, mask), locked }), cap)
  return { ...plan, board: lowered, spend: spend.filter((s) => s !== paid) }
}

function inTheWay(board, altar, unoffered, { spare, gain }, cap) {
  let best = null
  for (const i of sacrificable(board)) {
    if (untouchable.has(board[i].id) || unoffered.includes(i) || !spare(i)) continue
    const next = cleared(board, i, altar, cap)
    if (royalAtRisk(next)) continue
    const worth = gain(next, i)
    if (worth > (best?.worth ?? 0)) best = { i, board: next, worth }
  }
  return best
}

function disposableSpot(state, board, cards, leftover, view, cap, beforeEnd) {
  const active = reachable(board)
  const free = (i) => adj[i].filter((j) => !board[j]).length
  const spots = [...options(board, active)].sort(([i], [j]) => free(i) - free(j))
  let loop = null
  let reserved = null
  let uncertainEnd = null
  for (const index of leftover)
    for (const [i, near] of spots) {
      const card = cards[index]
      if (!eligible(board, i, card, near, active)) continue
      const unsure = unsureAnchors(state.board, board, i, card, active).length > 0
      if (beforeEnd && unsure) continue
      const placed = place(board, i, card, cap)
      const unchanged = placed[i].id === card.id && placed.every((c, j) => j === i || c === board[j])
      if (!unchanged || !sacrificable(placed).includes(i)) continue
      const found = { i, index }
      if (!view.open(i, placed)) {
        if (view.snake && card.id === 'path' && !unsure) reserved ??= found
      } else if (linked(placed, i).length === 1) {
        if (!unsure) return found
        uncertainEnd ??= found
      } else loop ??= found
    }
  return uncertainEnd ?? loop ?? reserved
}

function throwaway(state, plan, altar, view, cap) {
  const { board, cards, moves } = plan
  if (plan.reroll || !plan.skipped.length) return null
  const next = raised(board, altar, cap)
  if (next === board) return null
  const worth = view.lift(next)
  if (worth <= 0) return null
  const room = (index) => cards[index].id !== 'path'
  const leftover = plan.skipped.filter((index) => !view.roomsOnly || room(index)).sort((a, b) => room(b) - room(a))
  if (!leftover.length) return null
  for (let n = moves.length; n >= 0; n--) {
    const before = moves.slice(0, n)
    const current = playMoves(state, cards, before)
    if (!current || chamber(current) !== altar) break
    const spot = disposableSpot(state, current, cards, leftover, view, cap, n < moves.length)
    if (!spot) continue
    const { i, index } = spot
    const after = moves.slice(n).map((m) => ({ ...m, after: true }))
    const sequence = [...before, { index, i, spare: true }, ...after]
    const result = carryOut(state, { ...plan, moves: sequence, sacrifice: { i } })
    const matches = result?.every((c, j) =>
      c?.id === next[j]?.id && c?.t === next[j]?.t && c?.mask === next[j]?.mask && !!c?.locked === !!next[j]?.locked,
    )
    if (matches) return { i, index, board: next, worth, moves: sequence }
  }
  return null
}

function listedLast(state, { cards, moves }, own) {
  const { index, i } = own
  const reordered = [...moves.filter((m) => m !== own), { index, i, spare: true }]
  return playMoves(state, cards, reordered) ? reordered : moves
}

export const holdsCard = (state, board) =>
  chamber(board) >= 0 && (state.sacrifice || !state.board.some((c) => c?.id === 'sacrifice'))

export function giveUp(state, solved, layout) {
  const altar = chamber(solved.board)
  if (!holdsCard(state, solved.board) || royalAtRisk(solved.board)) return solved
  const rules = atlasRules(state)
  const plan = keepUpgrade(state, solved, altar, rules.cap)
  const { board, moves } = plan
  const view = judge(state, plan, layout, rules, board[altar].t < highestTier)
  const cut = inTheWay(board, altar, state.unoffered, view, rules.cap)
  const thrown = state.unoffered.length ? null : throwaway(state, plan, altar, view, rules.cap)
  if (!cut && !thrown) return solved
  const others = (index) => plan.skipped.filter((n) => n !== index)
  if (thrown && thrown.worth > (cut?.worth ?? 0)) {
    const { i, index } = thrown
    return {
      ...plan,
      board: thrown.board,
      moves: thrown.moves,
      skipped: others(index),
      sacrifice: { i, card: plan.cards[index] },
    }
  }
  const { i } = cut
  const next = { ...plan, board: cut.board, sacrifice: { i, card: board[i] } }
  if (plan.route) next.route = bossRoute(cut.board)
  const own = moves.find((m) => m.i === i)
  if (own) return { ...next, moves: listedLast(state, plan, own) }
  const fill = view.fill?.(i)
  const freed = fill && cleared(fill.board, i, altar, rules.cap)
  if (!fill || !fitsAt(freed, i, plan.cards[fill.index])) return next
  const { index } = fill
  const { id, t, mask, source } = plan.cards[index]
  const filled = place(freed, i, tile(id, t, mask), rules.cap)
  if (lowersTier(board.with(i, null), filled)) return next
  const spend = plan.spend.filter(({ n }) => n + 1 !== source)
  return {
    ...next,
    board: filled,
    moves: [...fill.moves, { index, i, after: true }],
    skipped: others(index),
    spend: source ? [...spend, { n: source - 1, i }] : spend,
  }
}
