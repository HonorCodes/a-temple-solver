import { adj, linked, connects, needsConnection, pathAnchor } from './connections.mjs'
import { rooms, restricted } from './rooms.mjs'

const forge = [75, 74, 73, 72, 63, 54, 45, 36, 27, 18, 9, 0]
const corner = forge.slice(0, 7).filter((j) => j !== 72)
const military = [1, 2, 3, 4, 5, 6, 7, 8, 17, 26, 35, 44, 53, 62, 71, 80, 79, 78, 69]
const bridge = [70, 61, 52, 43, 34, 25, 16]
const inner = [15, 14, 13, 12, 11, 10, 19, 28, 29, 30, 31]
const road = [67, 66, 65, 64, 55, 46, 37, 28, 19, 10]
const innerRoad = road.filter((i) => inner.includes(i))
const landing = new Set([22, 23, 24, 31, 32, 33, 40, 41, 42])
export const anchor = 32
const protectedLength = forge.length + military.length + 1
const minTarget = 40
export const buildsChain = (farm, rules) => rules.fullAtlas && !rules.smithies && farm.target >= minTarget
const route = new Map()
function segment(positions, ids) {
  positions.forEach((i, n) => route.set(i, ids[n % ids.length]))
}
segment(forge, ['golem', 'smithy'])
segment(military.slice(0, 6), ['armoury', 'garrison', 'spymaster', 'garrison', 'armoury', 'garrison'])
segment(military.slice(6, -1), ['commander', 'garrison'])
segment([69], ['armoury'])
segment(bridge, ['alchemy', 'thaumaturge', 'corruption', 'sacrifice', 'thaumaturge', 'alchemy', 'armoury'])
segment(inner.slice(0, 2), ['smithy', 'armoury'])
segment(inner.slice(2), ['alchemy', 'thaumaturge'])

function matches(board, i) {
  const id = board[i]?.id
  return id === route.get(i) || ((i === 2 || i === 4) && id === 'legion')
}
function depths(board) {
  if (!board[76]) return new Map()
  const depth = new Map([[76, 0]])
  for (const [i, d] of depth) for (const j of linked(board, i)) if (!depth.has(j)) depth.set(j, d + 1)
  return depth
}
function existingChain(board, depth, boss) {
  const path = new Set()
  let tip = depth.has(boss) ? boss : 76
  for (const [i, d] of depth) if (d > depth.get(tip)) tip = i
  for (let i = tip; depth.get(i) > 0; i = linked(board, i).find((j) => depth.get(j) === depth.get(i) - 1))
    path.add(i)
  return path
}
function supply(ids) {
  const counts = {}
  for (const id of ids) counts[id] = (counts[id] ?? 0) + 1
  return counts
}
function bridgeNeeds(missing) {
  return supply(bridge.filter(missing).map((i) => route.get(i)))
}
export function bridgeReserve(chain) {
  return chain && !chain.adaptive ? bridgeNeeds((i) => !chain.core.has(i)) : {}
}
function connectRoad(board, active, target) {
  const queue = new Map([[target, []]])
  for (const [i, trail] of queue) {
    if (active.has(i) && pathAnchor(board[i])) return new Set(trail)
    if (board[i] && i !== target) continue
    for (const j of adj[i])
      if (!queue.has(j) && (!route.has(j) || road.includes(j)) && (!landing.has(j) || landing.has(target)))
        queue.set(j, [...trail, i])
  }
  return new Set()
}

function losingGround(history, target) {
  if (history.length < 3) return false
  let placed = 0,
    lost = 0,
    sent = 0
  for (const turn of history) {
    placed += turn.sent - turn.before
    lost += Math.max(0, turn.sent - turn.kept)
    sent += turn.sent
  }
  return lost > 0 && placed * (sent - lost) < target * lost * history.length
}

export function snakeProfile(board, active, farm, rules, cards = []) {
  if (!buildsChain(farm, rules)) return null
  const boss = board.findIndex((c) => c?.id === 'architect')
  const core = new Set([...route.keys()].filter((i) => matches(board, i)))
  const blocked = [...route.keys(), anchor].filter(
    (i) => board[i] && !core.has(i) && !(innerRoad.includes(i) && board[i].id === 'path'),
  )
  const depth = depths(board)
  const recent = farm.history?.slice(-3) ?? []
  const longest = Math.max(...depth.values())
  const anchored = active.has(boss) && depth.get(boss) >= protectedLength
  const adaptive =
    (anchored && boss !== anchor) ||
    (core.size < forge.length && losingGround(recent, farm.target)) ||
    blocked.some((i) => i !== boss && (!restricted.includes(board[i].id) || !active.has(i))) ||
    (longest >= 15 && core.size < longest / 2 && !active.has(1))
  const outer = military.filter((i) => core.has(i) && active.has(i)).length
  const relocating =
    !adaptive &&
    !anchored &&
    boss !== anchor &&
    boss !== -1 &&
    (outer >= 15 || route.has(boss) || road.includes(boss))
  const approach = !adaptive && !active.has(1) && !active.has(2) && !active.has(0)
  const helper = new Set(approach ? road : [])
  if (!adaptive && !anchored) {
    for (let n = 0; n < 7; n++) if (!board[63 - n * 9]) for (const i of road.slice(0, n + 4)) helper.add(i)
  }
  const blockedRoad = [...helper].some((i) => board[i] && (board[i].id !== 'path' || board[i].converted))
  const detour = blockedRoad ? connectRoad(board, active, 10) : new Set()
  const toBoss = relocating && !active.has(boss) ? connectRoad(board, active, boss) : new Set()
  const diverted =
    adaptive ||
    (blockedRoad && approach && !detour.size && !active.has(10) && !relocating) ||
    board.some((c, i) => c?.id === 'sacrifice' && i !== 43)
  const spine = diverted ? existingChain(board, depth, boss) : core
  const needs = !diverted && (outer >= 12 || active.has(69)) ? bridgeNeeds((i) => !board[i]) : {}
  const offered = supply(cards.map((c) => c.id))
  const bank = Object.keys(needs).length > 0
  const missing = {}
  for (const [id, n] of Object.entries(needs)) {
    const count = n - (offered[id] ?? 0)
    if (count > 0) missing[id] = count
  }
  const ready = bank && !Object.keys(missing).length
  const partial = bridge.some((i) => board[i])
  const repair = repairDistances(board, active)
  const loose = [...active].filter((i) => {
    const c = board[i]
    return (
      i !== 76 &&
      !spine.has(i) &&
      !c.locked &&
      !restricted.includes(c.id) &&
      !['architect', 'spymaster', 'vault'].includes(c.id) &&
      linked(board, i).length === 1
    )
  })
  const loss =
    recent.length === 3 ? recent.reduce((n, s) => n + Math.max(0, s.sent - s.kept), 0) / 3 : active.size / 8
  const need = Math.max(0, Math.ceil(loss) - loose.length)
  const retire = forge.every((i) => core.has(i)) && core.has(1)
  const stalled = recent.length === 3 && recent.every((s) => s.kept <= s.before)
  return {
    boss,
    core: spine,
    depth,
    anchored,
    adaptive: diverted,
    outer,
    relocating: !diverted && relocating,
    approach,
    helper,
    detour,
    toBoss,
    needs,
    missing,
    bank,
    ready,
    partial,
    repair,
    need,
    retire,
    stalled,
  }
}

export function reservedSlot(p, i) {
  return p && !p.adaptive && (landing.has(i) || route.has(i) || p.helper.has(i))
}

export function obsoletePath(p, i) {
  return p?.retire && !p.adaptive && innerRoad.includes(i)
}

export function describeChain(p, board) {
  if (!p) return null
  if (p.repair.size)
    return {
      label: 'Reconnect the chain',
      detail: 'Reconnect the rooms cut off from the entrance to get their bonuses back.',
    }
  if (p.anchored)
    return {
      label: 'Keep the Architect alive',
      detail:
        'Clear the chain and skip the boss. ' +
        (p.need
          ? 'Add spare side rooms to help protect the chain.'
          : 'Keep spare branches for the next run.'),
    }
  if (p.adaptive)
    return {
      label: 'Keep building on your chain',
      detail: 'Build from an open end. Avoid connecting the chain back to itself.',
    }
  if (p.relocating)
    return {
      label: 'Move the Architect',
      detail: 'Keep F4 and its neighbors open. Defeat the Architect when you can, then check where he lands.',
    }
  if (p.approach)
    return {
      label: p.detour.size ? 'Route around the blockage' : 'Build toward B1',
      detail: 'Use temporary Paths to reach B2. Start with an Armoury at B1 and build along both edges.',
    }
  if (!p.bank && p.retire && p.outer === military.length && innerRoad.some((i) => board[i]?.id === 'path'))
    return {
      label: 'Leave lost Paths empty',
      detail:
        'Keep the outer chain connected. Mark lost Paths here and save those tiles for the inner chain.',
    }
  if (p.bank) {
    const { sacrifice, ...rest } = p.missing
    const missing = Object.entries(rest).map(([id, n]) => rooms[id].name + (n === 1 ? '' : ' ×' + n))
    if (missing.length)
      return {
        label: 'Save Uromoti for H8 to H2',
        detail: missing.join(', ') + '.' + (sacrifice ? ' Wait for a Sacrificial Chamber card.' : ''),
      }
    if (!board[69])
      return { label: 'Reach G8', detail: 'Place an Armoury at G8 before starting the link from H8 to H2.' }
    return {
      label: sacrifice ? 'Wait for a Sacrificial Chamber' : 'Finish the chain to H2',
      detail: 'Link H8 to H2 in one turn. Keep both Alchemy Labs at tier II or lower.',
    }
  }
  if (p.outer >= military.length && board[anchor]?.id === 'architect')
    return {
      label: 'Reach the Architect from E4',
      detail: 'Link the inner chain to F4. Leave the Architect alive.',
    }
  return {
    label: 'Build along the edges',
    detail:
      'Alternate Smithies and Golem Works on the left. Extend the other side with Garrisons and Commanders toward G8.',
  }
}

function repairDistances(board, active) {
  const distances = new Map()
  for (let i = 0; i < board.length; i++) {
    const c = board[i]
    if (needsConnection(c) && !active.has(i)) distances.set(i, 0)
  }
  for (const [i, d] of distances) {
    for (const j of adj[i]) if (!board[j] && !distances.has(j)) distances.set(j, d + 1)
  }
  return distances
}

export function snakeFit(p, b, active, card, i, end, near, join) {
  if (!p) return 0
  if (i === 76) return 135
  const { id, source } = card
  const { adaptive, anchored, helper, detour, toBoss, relocating, bank, ready, needs } = p
  const links = near.filter((j) => connects(card, b[j], i, j))
  const depth = Math.max(0, ...links.map((j) => p.depth.get(j) ?? 0))
  const gap = p.repair.get(i)
  const repair = join
    ? 65
    : gap > 1 && near.every((j) => (p.repair.get(j) ?? Infinity) > gap)
      ? Math.max(0, 25 - 4 * gap)
      : 0
  if (!adaptive) {
    const desired = route.get(i),
      correct = desired === id
    if (source && bank && needs[id] && !bridge.includes(i) && !join) return -Infinity
    if (helper.has(i) || detour.has(i) || toBoss.has(i)) {
      if (id === 'path') return toBoss.has(i) ? 109 : detour.has(i) ? 94 : 82
      if (!correct && !join && !repair) return -Infinity
    }
    if (correct) {
      const n = military.indexOf(i)
      if (n > 0 && !active.has(military[n - 1]) && !join && !b[military[n - 1]]) return -Infinity
      if (bridge.includes(i) && !active.has(69) && !p.partial && !join) return -Infinity
      if (!b[72] && corner.includes(i) && corner.every((j) => j === i || matches(b, j))) return -Infinity
      if (bridge.includes(i) && bank && !ready && !p.partial && !join) return -Infinity
      if (i === 3 && b.some((c) => c?.id === 'spymaster') && !join) return -Infinity
      const previous = inner[inner.indexOf(i) - 1] ?? 16
      if (inner.includes(i) && (!active.has(previous) || !matches(b, previous)) && !join) return -Infinity
      if (i === 1) return 135
      if (i === 3) return 160
      if (bridge.includes(i) && ready) return 190
      return (military.includes(i) ? 106 : 85) + repair
    }
    if (desired && !join && !toBoss.has(i)) return -Infinity
    if (relocating && landing.has(i) && !toBoss.has(i) && !join && !landing.has(p.boss)) return -Infinity
    if (!anchored && landing.has(i) && !toBoss.has(i) && !repair) return -Infinity
    if (((id === 'spymaster' && !b[3]) || (id === 'sacrifice' && !b[43])) && !join) return -Infinity
    if (toBoss.has(i)) return 75
    if (!repair && source && !p.stalled) return -Infinity
    if (!repair && id === 'path' && p.retire && road.includes(i)) return -Infinity
    if (!repair && i === 77 && rooms.garrison.links.includes(id) && (!p.stalled || b[78])) return -Infinity
    if (!repair && i === 68 && rooms.armoury.links.includes(id)) return -Infinity
    if (!repair && links.length > 1 && links.some((j) => p.core.has(j))) return -90
    if (!repair && p.stalled && p.need && id !== 'path' && !anchored) return 12
    if (!repair && id === 'path' && ![58, 49].includes(i)) return p.need && end ? -7 : -32
    if (!repair && anchored && !p.need) return -55
  }
  if (repair) return repair
  if (adaptive) {
    if (links.length > 1 && depth > 8 && links.some((j) => p.depth.get(j) < depth - 2)) return -25
    return end && id !== 'path' ? Math.min(3, depth / 5) : 0
  }
  if (end) return 3 + Math.min(15, depth)
  return links.length > 1 ? -10 : 0
}

export function preservesChain(p, board, preview = false) {
  if (!p) return true
  if (
    !preview &&
    p.ready &&
    !p.partial &&
    bridge.some((i) => board[i]) &&
    !bridge.every((i) => matches(board, i))
  )
    return false
  return !p.anchored || depths(board).get(p.boss) >= p.depth.get(p.boss)
}
