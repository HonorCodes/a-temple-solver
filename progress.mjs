import { atlasRules, place, playMoves, raiseRoom, tile, turnCards } from './engine.mjs'
import { chamber, cleared, fitsAt } from './sacrifice.mjs'

const kind = ({ id, mask }) => (id === 'path' ? id + mask : id)

export const beginning = ({ board, hand, inventory, sacrifice }) => ({ board, hand, inventory, sacrifice })

export function carryOut(state, { cards, moves, spend, sacrifice }) {
  const { cap } = atlasRules(state)
  const targets = (item) => spend.flatMap(({ n, i }) => (state.inventory[n] === item ? [i] : []))
  let board = playMoves(state, cards, moves.filter((m) => !m.after))?.slice()
  if (!board || spend.some(({ i }) => !board[i])) return null
  for (const i of targets('upgrade')) board = raiseRoom(board, i, cap)
  for (const i of targets('lock')) board[i] = { ...board[i], locked: true }
  if (!sacrifice) return board
  const altar = chamber(board)
  if (altar < 0) return null
  board = cleared(board, sacrifice.i, altar, cap)
  for (const { index, i } of moves.filter((m) => m.after)) {
    const { id, t, mask } = cards[index]
    if (!fitsAt(board, i, cards[index])) return null
    board = place(board, i, tile(id, t, mask), cap)
  }
  return board
}

function picker(cards) {
  const taken = new Set()
  const find = (card, stored) =>
    cards.findIndex((c, n) => !taken.has(n) && !!c.source === stored && kind(c) === kind(card))
  function take(card) {
    const own = find(card, !!card.source)
    const index = own < 0 && card.source ? find(card, false) : own
    if (index >= 0) taken.add(index)
    return index
  }
  return { taken, take }
}

function openSpends(start, plan, now) {
  const spend = []
  for (const [item, fact] of [
    ['upgrade', 'upgraded'],
    ['lock', 'locked'],
  ]) {
    const copies = now.inventory.flatMap((k, n) => (k === item ? [n] : []))
    const open = plan.spend.filter(({ n, i }) => start.inventory[n] === item && !now.board[i]?.[fact])
    if (open.length > copies.length) return null
    spend.push(...open.map(({ i }, k) => ({ n: copies[k], i })))
  }
  return spend
}

export function restOfTurn(start, plan, now) {
  const { board } = now
  const cards = turnCards(now.hand, now.inventory)
  const { taken, take } = picker(cards)
  const cut = !!plan.sacrifice && chamber(board) >= 0 && !now.sacrifice
  const done = ({ i, after }) => (i === plan.sacrifice?.i ? (after ? cut && !!board[i] : cut || !!board[i]) : !!board[i])
  const moves = plan.moves.filter((m) => !done(m)).map((m) => ({ ...m, index: take(plan.cards[m.index]) }))
  const spend = openSpends(start, plan, now)
  if (!spend || moves.some((m) => m.index < 0) || (plan.reroll && !now.inventory.includes('reroll'))) return null
  const stored = moves.flatMap(({ index, i }) => (cards[index].source ? [{ n: cards[index].source - 1, i }] : []))
  const { sacrifice, ...kept } = plan
  const rest = {
    ...kept,
    ...(sacrifice && !cut ? { sacrifice } : {}),
    cards,
    moves,
    spend: [...stored, ...spend],
    skipped: now.hand.flatMap((_, n) => (taken.has(n) ? [] : [n])),
  }
  const result = carryOut(now, rest)
  const promised = result?.every((c, i) => c?.id === plan.board[i]?.id && c?.t === plan.board[i]?.t)
  return promised ? { ...rest, board: result } : null
}
