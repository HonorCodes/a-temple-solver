import {
  atlasRules,
  defaultFarm,
  device,
  exposedRewards,
  linked,
  lootValue,
  pace,
  reachable,
  royalAtRisk,
  sealedLab,
  withoutSealedLabs,
  totals,
  vulnerableSpies,
} from './engine.mjs'
import { biomes, rooms } from './rooms.mjs'
import { bossRoute, doorRooms, doorsNeed, lockedDoors } from './rush.mjs'
import { beginRun, medallions, recordPlan, skipFight } from './state.mjs'
import { fits, layoutOf } from './target.mjs'
import { bagSize, discards, slotWorth, weigh, wishes } from './wishes.mjs'

const entrance = 76
const mostRooms = 3
const farmingValue = 250
const valuePerNewRoom = 12
const roomCost = 4
const tileCost = 1
const leastDrop = 15
const dropRate = 0.5
const early = ['upgrade', 'add']
const late = ['add', 'reward', 'extra', 'waystone']
const drops = {
  commander: [early, ['add', 'waystone']],
  smithy: [early, late],
  spymaster: [early, ['add', 'reroll']],
  legion: [early, late],
  surgeon: [early, late],
  alchemy: [early, late],
  thaumaturge: [early, ['add', 'reward', 'extra', 'reroll']],
  golem: [early, ['upgrade', 'add', 'reroll']],
  sacrifice: [early, late],
}
const rarely = new Set(['alchemy', 'thaumaturge'])
const isRoom = (c) => c.id !== 'path'
const isDoor = (c) => lockedDoors.includes(c.id)
const blocked = (c) => isDoor(c) || sealedLab(c)
const dropsOf = (c) => drops[c.id]?.[Number(c.t >= 3)] ?? []
const chance = (c) => (c.t >= 3 ? 1 : 0.5) * (rarely.has(c.id) ? 0.5 : 1)
const beforeArchitect = (board) => reachable(board.map((c) => (c?.id === 'architect' ? null : c)))

export function lootRooms(state, board) {
  const floor = state.rush ? board : withoutSealedLabs(board)
  const active = reachable(floor)
  const rewards = exposedRewards(board, active).filter((i) => !isDoor(board[i]) && !biomes.includes(board[i].id))
  const forges = [...active].filter((i) => !state.rush && board[i].id === 'smithy' && board[i].t >= 3)
  const inFront = beforeArchitect(floor)
  const all = [...rewards, ...forges]
  return { loot: all.filter((i) => inFront.has(i)), beyond: all.filter((i) => !inFront.has(i)) }
}

function waysFrom(board, walked, closed) {
  const cost = new Map([...walked].map((i) => [i, 0]))
  const from = new Map()
  const queue = [...walked]
  for (const i of queue)
    for (const j of linked(board, i)) {
      const next = cost.get(i) + (isRoom(board[j]) ? roomCost : tileCost)
      if (closed(board[j]) || next >= (cost.get(j) ?? Infinity)) continue
      cost.set(j, next)
      from.set(j, i)
      queue.push(j)
    }
  return [...from.keys()].map((i) => {
    const way = []
    for (let j = i; !walked.has(j); j = from.get(j)) way.unshift(j)
    return { i, way, cost: cost.get(i) }
  })
}

const roomsIn = (board, tiles) => [...tiles].filter((i) => isRoom(board[i]))

function bestRooms(board, worth, begin) {
  let best = { value: 0, walked: begin }
  const seen = new Set()
  function add(walked, value) {
    if (value > best.value) best = { value, walked }
    const left = mostRooms - roomsIn(board, walked).length
    if (left <= 0) return
    for (const { i, way, cost } of waysFrom(board, walked, blocked)) {
      const fresh = roomsIn(board, way)
      if (!worth(i) || fresh.length > left) continue
      const next = new Set([...walked, ...way])
      const key = roomsIn(board, next).sort((a, b) => a - b).join()
      if (seen.has(key)) continue
      seen.add(key)
      add(next, value + fresh.reduce((sum, j) => sum + worth(j), 0) - cost)
    }
  }
  add(begin, 0)
  return best.walked
}

function openDoor(board, worth, begin) {
  let walked = begin
  const need = doorRooms(board)
  const rank = ({ i, cost }) => worth(i) - cost
  for (let left = need - roomsIn(board, walked).length; left > 0; left = need - roomsIn(board, walked).length) {
    const pick = (closed) =>
      waysFrom(board, walked, closed)
        .filter(({ i, way }) => isRoom(board[i]) && roomsIn(board, way).length <= left)
        .sort((a, b) => sealedLab(board[a.i]) - sealedLab(board[b.i]) || rank(b) - rank(a))[0]
    const next = pick(blocked) ?? pick(isDoor)
    if (!next) break
    walked = new Set([...walked, ...next.way])
  }
  return walked
}

function withLoot(board, loot, begin, boss) {
  const barriers = [blocked, isDoor]
  if (!boss) barriers.push((c) => c.id === 'architect')
  return loot.reduce((walked, i) => {
    if (walked.has(i)) return walked
    const ways = barriers.map((closed) => waysFrom(board, walked, closed).find((next) => next.i === i)?.way)
    return new Set([...walked, ...(ways.find(Boolean) ?? [])])
  }, begin)
}

function walkingOrder(board, walked, road = new Set()) {
  const behind = new Map([[entrance, []]])
  for (const [i, next] of behind)
    for (const j of linked(board, i)) {
      if (!walked.has(j) || behind.has(j)) continue
      next.push(j)
      behind.set(j, [])
    }
  const depth = (i) => (road.has(i) ? Infinity : 1 + Math.max(0, ...behind.get(i).map(depth)))
  const shallowFirst = (a, b) => (depth(a) === depth(b) ? 0 : depth(a) - depth(b))
  const visit = (i) => [i, ...behind.get(i).sort(shallowFirst).flatMap(visit)]
  return roomsIn(board, visit(entrance))
}

function lootReason({ id, t }) {
  if (id !== 'smithy') return 'Connected reward rooms usually disappear when you leave, even unopened.'
  return t === 4 ? 'Take the Vaal Infuser and kill the boss for more.' : 'Take the Vaal Infuser to sell.'
}

// What the map marks as hands off: the devices and central vaults a turn lists under Preserve, an Alchemy Lab whose
// doors can lock, and an Architect the solver skips. Rooms placed to take the losses are left out, like in that list.
export function leaveAlone(state, board, spare = []) {
  const marks = new Map()
  if (state.rush) return marks
  const active = reachable(board)
  for (const i of active) {
    const name = device(board[i])
    if (!name || board[i].locked || spare.includes(i)) continue
    marks.set(i, name === 'central vault' ? 'Leave the central vault closed' : 'Don’t use the ' + name)
  }
  const boss = board.findIndex((c) => c?.id === 'architect')
  const fight = !state.encounter && beginRun(board, state).step === 'architect' && !doorsNeed(board)
  if (fight && skipFight(board, state, 'architect')) marks.set(boss, 'Skip the Architect')
  return marks
}

function bossToFight(state, board) {
  const { step } = beginRun(board, state)
  return step === 'update' || skipFight(board, state, step) ? undefined : step
}

const findsZantipi = ({ atlasReady, waystones, inventory = [] }) =>
  atlasReady || waystones?.active > 0 || inventory.includes('waystone')

function dropSources(state, board) {
  const active = reachable(board)
  const dead = vulnerableSpies(board, active, atlasRules(state).cap)
  const zantipi = findsZantipi(state)
  function kinds(i) {
    if (sealedLab(board[i]) || dead.includes(i)) return []
    return dropsOf(board[i]).filter((kind) => kind !== 'waystone' || zantipi)
  }
  return new Map([...active].map((i) => [i, kinds(i)]))
}

export function clearAdvice(state, board, slots = bagSize - (state.inventory?.length ?? 0), sources) {
  if (state.rush) return { clear: false, reason: 'Take the shortest route to the boss.' }
  if (state.smithies) return { clear: false, reason: 'Prioritize Smithies that have Vaal Infusers.' }
  if (!board[entrance]) return { clear: false, reason: 'Place the entrance Path first.' }
  if (royalAtRisk(board) || (beginRun(board, state).step === 'atziri' && doorsNeed(board)))
    return { clear: false, reason: 'Protect Royal Access before opening the temple.' }

  if ([...reachable(board)].some((i) => sealedLab(board[i])) && bossToFight(state, board))
    return { clear: false, reason: 'Check the route to the boss before entering an Alchemy Lab.' }
  const routes = waysFrom(withoutSealedLabs(board), new Set([entrance]), isDoor)
  const visits = routes.filter(({ i }) => isRoom(board[i]))
  if (!visits.length) return { clear: false, reason: 'Connect rooms to the entrance first.' }
  const active = new Set([entrance, ...routes.map(({ i }) => i)])
  const layout = layoutOf(state)
  const matches = (id, i) => !id || (id === 'architect' ? board[i]?.id === id : active.has(i) && fits(board, layout, i))
  if (layout && layout.every(matches))
    return { clear: true, reason: 'Your custom layout is in place. Collect its rewards.' }

  const paths = new Set(visits.flatMap(({ way }) => way)).size - visits.length
  const bonuses = lootValue(totals(board, active, atlasRules(state)))
  const drops = sources ?? dropSources(state, board)
  const suppliers = visits.filter(({ i }) => drops.get(i).length)
  const expected = suppliers.reduce((sum, { i }) => sum + dropRate * chance(board[i]), 0)
  const value = bonuses + Math.min(slots, expected) * leastDrop
  const { n, gain, lost } = pace(state.farm ?? defaultFarm)
  const growth = n >= 3 ? Math.max(0, gain - lost) : 0
  const target = farmingValue + growth * valuePerNewRoom
  const effort = 1 + (paths * tileCost) / (visits.length * roomCost)
  if (value >= target * effort) {
    const count = suppliers.length
    const extra = slots && count ? ` ${count} ${count === 1 ? 'room' : 'rooms'} can drop medallions.` : ''
    return { clear: true, reason: `The bonuses look worth clearing ${visits.length} rooms.${extra}` }
  }
  if (growth > 0 && value >= farmingValue * effort)
    return { clear: false, reason: 'Your temple is growing quickly. Take the best rooms and get your next hand sooner.' }
  if (!slots && bonuses + expected * leastDrop >= target * effort)
    return { clear: false, reason: 'Your medallion bag is full. The loot alone looks too low for a full clear.' }
  if (value >= target)
    return { clear: false, reason: 'The rooms are spread out. Keep the run short to save walking time.' }
  return { clear: false, reason: 'The loot bonuses and medallion chances are still low for a full clear.' }
}

export const clearsEverything = (state, board) => clearAdvice(state, board).clear

function pickRooms(state, board, sources, value) {
  if (state.run?.atziri || state.run?.architectDefeated) return null
  const goal = bossToFight(state, board)
  const locked = goal && doorsNeed(board) > 0
  if (locked && goal === 'atziri') return null
  const boss = locked ? undefined : goal
  function worth(i) {
    const kinds = sources.get(i)
    if (!kinds.some((kind) => value(kind) >= leastDrop)) return 0
    return (chance(board[i]) * kinds.reduce((sum, kind) => sum + value(kind), 0)) / kinds.length
  }
  const { loot } = lootRooms(state, board)
  const target = boss === 'architect' ? board.map((c) => (c?.id === 'access' ? null : c)) : board
  const detour = boss && target.some(sealedLab) && bossRoute(withoutSealedLabs(target))
  const route = new Set(boss ? (detour?.ready ? detour : bossRoute(target)).tiles : [entrance])
  const road = reachable(board.map((c, i) => (c && route.has(i) && !isDoor(c) ? c : null)))
  const floor = boss === 'atziri' && board.some(sealedLab) && withoutSealedLabs(board)
  const afterAccess = floor && beforeArchitect(floor)
  const beforeAccess = floor && beforeArchitect(floor.map((c) => (c?.id === 'access' ? null : c)))
  const immediate = afterAccess ? loot.filter((i) => beforeAccess.has(i) || !afterAccess.has(i)) : loot
  const visited = withLoot(board, immediate, road, boss)
  const best = state.rush ? visited : bestRooms(board, worth, visited)
  return {
    boss,
    loot,
    tiles: walkingOrder(board, boss ? openDoor(board, worth, visited) : best, boss && road),
    drops: (i) => !boss && !state.rush && worth(i) > 0,
  }
}

function expectedDrops(board, sources, tiles, bossDrops) {
  const shares = new Map()
  let count = 0
  function add(kinds, odds) {
    if (kinds.length) count += odds
    for (const kind of kinds) shares.set(kind, (shares.get(kind) ?? 0) + odds / kinds.length)
  }
  for (const i of tiles) add(sources.get(i), dropRate * chance(board[i]))
  add(bossDrops, 1)
  return { count, shares }
}

function visitReason(board, i, { boss, loot, drops }, kinds, value) {
  if (loot.includes(i)) return lootReason(board[i])
  if (drops(i)) {
    const names = kinds
      .filter((kind) => value(kind) >= leastDrop)
      .sort((a, b) => value(b) - value(a))
      .map((kind) => medallions[kind][0])
    return 'Can drop ' + [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' or ') + '.'
  }
  const why = sealedLab(board[i]) ? 'Running it can cost you the Lab.' : boss ? 'It counts for the door.' : 'It’s on the way.'
  return rooms[board[i].id].name + '. ' + why
}

export function advise(state, plan, board = plan.board) {
  if (plan.reroll) return { rooms: null, discards: [], wishes: [] }
  const view = weigh(state, plan)
  const sources = dropSources(state, board)
  const anything = Object.keys(medallions).filter((kind) => kind !== 'waystone' || findsZantipi(state))
  const expect = (run) => {
    const boss = run ? run.boss : bossToFight(state, board)
    const floor = withoutSealedLabs(board)
    const tiles = run?.tiles ?? (boss ? reachable(floor) : beforeArchitect(floor))
    return expectedDrops(board, sources, tiles, boss ? anything : [])
  }
  const drops = expect(null)
  let { held, thrown } = discards(view, drops, state.kept)
  let least
  let run
  let clearing
  function choose() {
    least = slotWorth(view, held, drops)
    clearing = clearAdvice(state, board, view.slots - held.length, sources)
    run = clearing.clear ? null : pickRooms(state, board, sources, value)
  }
  function value(kind) {
    const worth = held.length < view.slots ? view.another(kind, held) : 0
    return worth >= least ? worth : 0
  }
  choose()
  if (run && !run.tiles.length) {
    ;({ held, thrown } = discards(view, expectedDrops(board, sources, [], []), state.kept))
    choose()
  }
  const { shares } = run ? expect(run) : drops
  return {
    clearing,
    boss: run?.boss,
    behind: run?.loot.filter((i) => !run.tiles.includes(i)) ?? [],
    rooms:
      run?.tiles.map((i) => ({
        i,
        reason: visitReason(board, i, run, sources.get(i), value),
        ...(run.loot.includes(i) || run.drops(i) ? {} : { small: true }),
      })) ?? null,
    discards: thrown,
    wishes: held.length < view.slots ? wishes(view, held, least, (kind) => shares.has(kind)) : [],
  }
}

export function finishTurn(state, plan) {
  return recordPlan(state, plan, plan.reroll, advise(state, plan).discards.map(({ n }) => n))
}
