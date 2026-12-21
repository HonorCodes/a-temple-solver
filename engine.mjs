import { rooms } from './rooms.mjs'

export const coord = (i) => 'ABCDEFGHI'[i % 9] + (1 + Math.floor(i / 9))
export const start = () => Array.from({ length: 81 }, (_, i) => (i === 76 ? tile('path') : null))
export const tile = (id, t = 1, mask = 15) => ({ id, t, mask })
export const paths = [5, 10, 3, 6, 12, 9, 7, 14, 13, 11, 15]
export const masks = { 1: 'northeast', 2: 'southeast', 4: 'southwest', 8: 'northwest' }
export const pathName = (mask) =>
  Object.entries(masks)
    .filter(([n]) => mask & n)
    .map(([, s]) => s)
    .join(', ')
export const adj = Array.from({ length: 81 }, (_, i) =>
  [i - 9, i % 9 === 8 ? -1 : i + 1, i + 9, i % 9 === 0 ? -1 : i - 1].filter((x) => x >= 0 && x < 81),
)
export const direction = (i, j) => ({ '-9': 1, 1: 2, 9: 4, '-1': 8 })[j - i]
export function connects(a, b) {
  if (!a || !b) return false
  return (
    ['path', 'architect', 'access'].includes(a.id) ||
    ['path', 'architect', 'access'].includes(b.id) ||
    rooms[a.id].links.includes(b.id) ||
    rooms[b.id].links.includes(a.id)
  )
}
export const linked = (b, i) => adj[i].filter((j) => connects(b[i], b[j]))
export function reachable(b, from = 76) {
  const seen = new Set(b[from] ? [from] : [])
  for (const i of seen) for (const j of linked(b, i)) seen.add(j)
  return seen
}
export const labels = {
  packs: 'Monster packs',
  rare: 'Rare monsters',
  magic: 'Magic monsters',
  rareEffect: 'Rare effectiveness',
  rarity: 'Item rarity',
  rareMods: 'Extra rare modifier',
  normalEffect: 'Normal effectiveness',
  magicEffect: 'Magic effectiveness',
  uniqueEffect: 'Unique effectiveness',
  humanoidEffect: 'Humanoid effectiveness',
  constructEffect: 'Construct effectiveness',
  chestRarity: 'Chest rarity',
  rareChests: 'Rare chests',
  gold: 'Gold',
  experience: 'Experience',
  spyEffect: 'Spymaster bonus',
  golemEffect: 'Golem Works bonus',
  thaumEffect: 'Thaumaturge bonus',
}
export const defaultFarm = { target: 50, crystals: 3, pace: 1 }

export function validFarm(farm) {
  return (
    Number.isInteger(farm?.target) &&
    farm.target >= 1 &&
    farm.target <= 80 &&
    Number.isFinite(farm.crystals) &&
    Number.isInteger(farm.crystals * 10) &&
    farm.crystals >= 0.1 &&
    farm.crystals <= 60 &&
    Number.isFinite(farm.pace) &&
    Number.isInteger(farm.pace * 10) &&
    farm.pace >= 0.1 &&
    farm.pace <= 12
  )
}

const utility = new Set(['path', 'architect', 'access', 'reward', 'sacrificial'])

export function forecast(board, farm = defaultFarm, active = reachable(board)) {
  let count = 0
  let capacity = board.length
  for (let i = 0; i < board.length; i++) {
    if (!board[i]) continue
    if (utility.has(board[i].id)) capacity--
    else if (active.has(i)) count++
  }
  const left = Math.max(0, farm.target - count)
  const rebuild = Math.max(0, farm.target - capacity)
  const runs = Math.ceil((left * 10) / (farm.pace * 10))
  const maps = Math.ceil((runs * 60) / (farm.crystals * 10))
  return { count, rebuild, runs, maps }
}

function effort({ runs, maps, rebuild }, farm) {
  return runs + maps / 2 + rebuild * (1 + 3 / farm.crystals)
}

const weights = {
  packs: 1.4,
  rare: 1,
  magic: 0.33,
  rareEffect: 1.2,
  rarity: 0.85,
  rareMods: 0.85,
  normalEffect: 0.24,
  magicEffect: 0.35,
  uniqueEffect: 0.12,
  humanoidEffect: 0.28,
  constructEffect: 0.22,
  chestRarity: 0.16,
  rareChests: 0.14,
  gold: 0.03,
  experience: 0,
}
const groups = {
  spyEffect: ['garrison', 'commander', 'armoury', 'smithy', 'legion'],
  golemEffect: ['generator', 'synth', 'surgeon', 'transcendent', 'alchemy'],
  thaumEffect: ['corruption', 'vault', 'sacrifice'],
}
export function totals(b, active = reachable(b)) {
  const ranks = {},
    result = {}
  for (const i of active) {
    const { id, t } = b[i]
    ;(ranks[id] ??= []).push(t)
  }
  const mods = {}
  for (const [id, ts] of Object.entries(ranks)) {
    const sum = (mods[id] = {})
    ts.sort((a, b) => b - a).forEach((t, n) => {
      const effect = 0.9 ** Math.max(0, n - 2)
      for (const [k, v] of Object.entries(rooms[id].tiers[t - 1] ?? {})) sum[k] = (sum[k] || 0) + v * effect
    })
  }
  const boost = {}
  for (const [key, ids] of Object.entries(groups)) {
    const bonus = Object.values(mods).reduce((n, m) => n + (m[key] || 0), 0)
    if (bonus) for (const id of ids) boost[id] = bonus / 100
  }
  for (const [id, m] of Object.entries(mods))
    for (const [k, v] of Object.entries(m)) result[k] = (result[k] || 0) + v * (1 + (boost[id] || 0))
  return result
}
const value = (mods) => Object.entries(mods).reduce((s, [k, v]) => s + v * (weights[k] ?? 0.07), 0)
const has = (b, i, id) => adj[i].some((j) => b[j]?.id === id)
function commanderInChain(b, i) {
  const seen = new Set([i])
  for (const p of seen) {
    if (b[p].id === 'commander') return true
    if (b[p].id === 'path') continue
    for (const j of linked(b, p)) seen.add(j)
  }
  return false
}
function eligible(b, i, card, near) {
  const { id, mask } = card
  if (id === 'path')
    return (i === 76 && mask & 4) || near.some((j) => b[j].id === 'path' && mask & direction(i, j))
  if (id === 'generator') return near.some((j) => b[j].id === 'path' && b[j].mask & direction(j, i))
  if (
    id === 'spymaster' &&
    adj[i].some((j) => b[j]?.id === 'garrison' && (has(b, j, 'commander') || commanderInChain(b, j)))
  )
    return false
  if (id === 'garrison' && has(b, i, 'spymaster') && (has(b, i, 'synth') || has(b, i, 'commander')))
    return false
  if (id === 'synth' && has(b, i, 'legion')) return false
  if (['alchemy', 'thaumaturge', 'corruption', 'armoury'].includes(id)) {
    const blocked = {
      alchemy: 'armoury',
      armoury: 'alchemy',
      thaumaturge: 'corruption',
      corruption: 'thaumaturge',
    }[id]
    if (
      adj[i].filter((j) => b[j]?.id === blocked).length > 1 ||
      adj[i].some((j) => b[j]?.id === blocked && has(b, j, id))
    )
      return false
  }
  return near.some((j) => connects(card, b[j]))
}
function power(b) {
  const counts = {}
  b.forEach((c, i) => {
    if (c?.id !== 'generator') return
    const dist = new Map([[i, 0]])
    for (const [p, d] of dist) {
      if (d >= Math.min(5, c.t + 2)) continue
      for (const j of linked(b, p)) {
        if (dist.has(j)) continue
        if (b[j].id === 'path') dist.set(j, d + 1)
        else if (['smithy', 'golem', 'synth'].includes(b[j].id)) {
          counts[j] = (counts[j] || 0) + 1
          dist.set(j, 99)
        }
      }
    }
  })
  return counts
}
function upgraded(b, i, counts) {
  const { id } = b[i]
  const around = adj[i].map((j) => b[j]).filter(Boolean)
  const matches = around.filter((c) => rooms[id].upgrades.includes(c.id))
  const different = new Set(matches.map((c) => c.id)).size
  switch (id) {
    case 'commander':
      return Math.max(1, matches.length)
    case 'legion':
      return 2 + Number(has(b, i, 'armoury'))
    case 'transcendent':
      return 2
    case 'alchemy':
      return 1 + around.filter((c) => c.id === 'thaumaturge').length
    case 'thaumaturge':
      return Math.max(1, ...around.filter((c) => c.id === 'sacrifice').map((c) => c.t))
    case 'spymaster':
    case 'sacrifice':
      return 1
    case 'surgeon':
      return has(b, i, 'synth') ? 2 + Number(adj[i].some((j) => b[j]?.id === 'synth' && counts[j])) : 1
    case 'golem':
      return 1 + (counts[i] || 0)
    case 'smithy':
    case 'synth':
      return 1 + Number(matches.some((c) => c.id !== 'generator')) + Number(!!counts[i])
    default:
      return 1 + different
  }
}
export function place(board, i, card) {
  const b = board.slice()
  b[i] = card
  const local = [i, ...adj[i]].filter((j) => b[j])
  for (const j of local) {
    if (b[j].id !== 'garrison') continue
    if (has(b, j, 'spymaster')) b[j] = tile('legion', 2)
    else if (has(b, j, 'synth')) b[j] = tile('transcendent', 2)
  }
  function raise(j, counts) {
    const c = b[j]
    const t = Math.min(3, rooms[c.id].max, upgraded(b, j, counts))
    if (t > c.t) b[j] = { ...c, t }
  }
  for (const j of local) raise(j, {})
  if (b.some((c) => c?.id === 'generator')) {
    const counts = power(b)
    b.forEach((c, j) => {
      if (c) raise(j, counts)
    })
  }
  return b
}
function options(b, active) {
  const result = new Map()
  if (!b[76]) result.set(76, [])
  for (const p of active)
    for (const i of adj[p])
      if (!b[i] && !result.has(i))
        result.set(
          i,
          adj[i].filter((j) => active.has(j)),
        )
  return result
}
function moves(state, cards, limit, farm) {
  const route = !farm
  const { b, active } = state
  const frontier = options(b, active)
  const seen = new Set()
  const candidates = []
  for (const index of state.remaining) {
    const card = cards[index],
      key = card.id + card.mask + card.t
    if (seen.has(key)) continue
    seen.add(key)
    if (card.id === 'access' && b.some((c) => c?.id === 'access')) continue
    const choices = []
    for (const [i, near] of frontier) {
      if (!eligible(b, i, card, near)) continue
      const degree = near.filter((j) => connects(card, b[j])).length
      const onward = adj[i].filter((j) => !b[j]).length
      const end = near.some((j) => connects(card, b[j]) && linked(b, j).length + Number(j === 76) <= 1)
      const join = adj[i].some((j) => b[j] && !active.has(j) && connects(card, b[j]))
      const upgrades = near.filter(
        (j) => rooms[b[j].id].upgrades.includes(card.id) || rooms[card.id].upgrades.includes(b[j].id),
      ).length
      const rank = upgrades * 4 + Number(end) * 3 + Number(join) * 10 + onward - (degree - 1) * 2
      const tail = state.moves.at(-1)?.i
      const continues = tail !== undefined && near.includes(tail) && connects(card, b[tail])
      const bends = route ? (continues ? 22 : 0) + (end ? 12 : 0) - Math.max(0, degree - 1) * 48 : 0
      choices.push({ i, rank: rank + bends, degree, end, onward, join, bends })
    }
    choices.sort((a, b) => b.rank - a.rank)
    for (const { i, degree, end, onward, join, bends } of choices.slice(0, limit)) {
      const next = place(b, i, card)
      const access = reachable(next)
      if (!access.has(i) || access.size <= active.size || [...active].some((j) => !access.has(j))) continue
      const score = value(totals(next, access))
      const path = card.id === 'path'
      const growth = (end ? 6 : -5) + (onward ? 1 : -3) - Math.max(0, degree - 1) * 15
      const penalty = path
        ? end && onward && degree <= 1
          ? 7
          : 12
        : ['access', 'reward'].includes(card.id)
          ? 8
          : 2
      const stored = state.stored + Number(!!card.source)
      const reserve = card.source ? (7 + 3 / farm.crystals) * stored : 0
      const remainingCost = farm ? effort(forecast(next, farm, access), farm) : 0
      const extra =
        state.extra +
        growth +
        bends -
        penalty +
        (join ? 5 : 0) -
        reserve -
        (card.id === 'spymaster' && b.some((c) => c?.id === 'spymaster') ? 3 : 0)
      candidates.push({
        b: next,
        active: access,
        remaining: state.remaining.filter((n) => n !== index),
        moves: [...state.moves, { index, i }],
        extra,
        stored,
        remainingCost,
        modifiers: score,
        score: score + extra - remainingCost,
      })
    }
  }
  return candidates
}
function keyOf(s) {
  return s.moves
    .map((m) => m.index + '@' + m.i)
    .sort()
    .join()
}
function closesLoop(board, i) {
  const neighbors = linked(board, i)
  if (neighbors.length < 2) return false
  const without = board.slice()
  without[i] = null
  const seen = new Set()
  for (const neighbor of neighbors) {
    if (seen.has(neighbor)) return true
    for (const j of reachable(without, neighbor)) seen.add(j)
  }
  return false
}
function growthMove(state, cards, candidates) {
  for (const next of candidates) {
    const { index, i } = next.moves[0]
    const card = cards[index]
    if (card.source || ['access', 'reward'].includes(card.id)) continue
    if (next.modifiers < state.modifiers || next.remainingCost > state.remainingCost) continue
    if (closesLoop(next.b, i)) continue
    if (next.active.size > state.active.size + 1) return { ...next, extension: 'reconnect' }
    if (next.modifiers > state.modifiers) return { ...next, extension: 'bonus' }
    if (card.id === 'path' && adj[i].some((j) => !next.b[j] && adj[j].every((k) => !state.b[k])))
      return { ...next, extension: 'space' }
  }
}
function search(board, cards, width, depth, farm) {
  const route = !farm
  const active = reachable(board)
  const modifiers = value(totals(board, active))
  const remainingCost = farm ? effort(forecast(board, farm, active), farm) : 0
  let best = {
    b: board,
    active,
    remaining: cards.map((_, i) => i),
    moves: [],
    extra: 0,
    stored: 0,
    remainingCost,
    modifiers,
    score: modifiers - remainingCost,
  }
  let beam = [best]
  for (let d = 0; d < depth; d++) {
    const next = beam.flatMap((s) => moves(s, cards, route ? 3 : 7, farm)).sort((a, b) => b.score - a.score)
    if (!next.length) break
    const seen = new Set()
    beam = []
    for (const s of next) {
      const k = keyOf(s)
      if (seen.has(k)) continue
      seen.add(k)
      beam.push(s)
      if (beam.length === width) break
    }
    if (beam[0].score > best.score) best = beam[0]
  }
  return best
}
export function solve(board, hand, inventory, strategy = 'efficient', farm = defaultFarm) {
  const cards = hand.slice()
  inventory.forEach((item, n) => {
    if (item.startsWith('add:')) cards.push({ ...tile(item.slice(4)), source: n + 1 })
  })
  let best = search(board, cards, 14, cards.length, farm)
  let noPlacement = false
  if (hand.length && !best.moves.length) {
    const choices = moves(best, cards, board.length, farm).sort((a, b) => b.score - a.score)
    noPlacement = !choices.length
    if (strategy === 'efficient') best = growthMove(best, cards, choices) ?? best
  }
  const boardAfter = best.b.slice()
  const spend = []
  for (const { index, i } of best.moves) {
    const c = cards[index]
    if (c.source) spend.push({ n: c.source - 1, i })
    boardAfter[i] = tile(boardAfter[i].id, boardAfter[i].t, boardAfter[i].mask)
  }
  for (const kind of ['upgrade', 'lock']) {
    inventory.forEach((item, n) => {
      if (item !== kind) return
      let gain = (kind === 'upgrade' ? 4 : 10) + 3 / farm.crystals,
        pick
      const base = value(totals(boardAfter, best.active))
      for (const i of best.active) {
        const c = boardAfter[i]
        if (c.id === 'path' || c.locked || ['architect', 'reward', 'access', 'sacrificial'].includes(c.id))
          continue
        if (kind === 'upgrade' && c.t >= Math.min(rooms[c.id].max, 3)) continue
        const copy = boardAfter.slice()
        copy[i] = kind === 'upgrade' ? { ...c, t: c.t + 1 } : null
        const delta =
          (value(
            totals(copy, kind === 'lock' ? new Set([...best.active].filter((p) => p !== i)) : best.active),
          ) -
            base) *
          (kind === 'lock' ? -1 : 1)
        if (delta > gain) {
          pick = i
          gain = delta
        }
      }
      if (pick !== undefined) {
        const c = boardAfter[pick]
        boardAfter[pick] = kind === 'lock' ? { ...c, locked: true } : { ...c, t: c.t + 1 }
        spend.push({ n, i: pick })
      }
    })
  }
  return {
    board: boardAfter,
    cards,
    moves: best.moves,
    noPlacement,
    extension: best.extension,
    skipped: best.remaining.filter((i) => i < hand.length),
    spend,
  }
}
export function future(board) {
  let b = board
  const steps = []
  const cards = [
    'garrison',
    'spymaster',
    'armoury',
    'commander',
    'alchemy',
    'thaumaturge',
    'corruption',
    'smithy',
    'synth',
    'path',
  ].map((id) => tile(id))
  for (let n = 0; n < 56; n++) {
    const next = search(b, cards, 3, 2)
    if (!next.moves.length) break
    const m = next.moves[0]
    b = place(b, m.i, cards[m.index])
    steps.push({ ...m, card: cards[m.index] })
  }
  return { board: b, steps }
}
