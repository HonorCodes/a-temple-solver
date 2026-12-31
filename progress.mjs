import { turnCards } from './engine.mjs'
import { carryOut, chamber } from './sacrifice.mjs'

const kind = ({ id, mask }) => (id === 'path' ? id + mask : id)

export const beginning = ({ board, hand, inventory, sacrifice }) => ({ board, hand, inventory, sacrifice })

export { carryOut }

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
  const moves = plan.moves.filter((m) => !done(m)).map(({ after, ...m }) => ({
    ...m,
    ...(!cut && after ? { after } : {}),
    index: take(plan.cards[m.index]),
  }))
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
