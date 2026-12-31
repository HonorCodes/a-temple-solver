import {
  afterRun,
  atlasRules,
  coord,
  defaultFarm,
  farmingReserve,
  layoutFor,
  roomCards,
  roomGains,
  roomToRaise,
  royalAtRisk,
} from './engine.mjs'
import { layoutGains } from './planner.mjs'
import { roadGains } from './rush.mjs'
import { snakeRooms } from './snake.mjs'
import { snakeGains } from './snake-plan.mjs'
import { medallionRooms, rooms } from './rooms.mjs'
import { layoutOf, layoutSupply } from './target.mjs'
import {
  beginRun,
  canRerollReward,
  medallionUse,
  mostModifiers,
  openTemple,
  roomMedallions,
  skipFight,
  waystoneSettings,
} from './state.mjs'

export const bagSize = 6
const wishCount = 3
const leastWish = 15
const someday = 4
const sideRoom = 12
const tooGood = 40
const longestWait = 2
const secondRoom = 0.6
const laterRoom = 0.4
const mostLinks = 4
const snakeSupply = Object.fromEntries([...snakeRooms].map((id) => [id, 2]))
const tiers = ['', 'I', 'II', 'III', 'IV']
const values = {
  rush: { extra: 100, reroll: 75, add: 45, waystone: 35, lock: 20, upgrade: 0 },
  smithies: { add: 100, reroll: 70, waystone: 52, upgrade: 40, lock: 8, extra: 0 },
  custom: { add: 100, waystone: 52, upgrade: 50, reroll: 25, lock: 10, extra: 0 },
  full: { add: 100, waystone: 52, upgrade: 50, reroll: 22, lock: 8, extra: 0 },
}
const throwFirst = ['waystone', 'upgrade', 'extra', 'reward', 'add', 'lock', 'reroll']
const kindOf = (item) => item.split(':')[0]
const count = (list, item) => list.filter((k) => k === item).length

const wishReasons = {
  rush: {
    add: (i) => `Fits at ${coord(i)} and brings you closer to the boss.`,
    any: (i) => `Any room that fits at ${coord(i)} brings you closer to the boss.`,
    reroll: 'A new draw when your cards don’t reach the boss.',
    lock: 'Keeps the loose end of your road for one run.',
  },
  smithies: {
    add: (i, id) => `Fits at ${coord(i)}. ${id === 'smithy' ? 'More Smithies, more Infusers.' : 'It helps the Smithies there.'}`,
    reroll: 'A new draw can bring the Smithy or Golem Works you need.',
    lock: 'Protects your best Smithy for one run.',
  },
  custom: {
    add: (i) => `Your layout needs it at ${coord(i)}.`,
    reroll: 'A new draw when your cards don’t fit the layout.',
    lock: 'Protects a room of your layout for one run.',
  },
  full: {
    add: (i) => `Fits at ${coord(i)} and adds bonuses.`,
    snake: (i) => `Fits your Snake at ${coord(i)}.`,
    reroll: 'A new draw when your cards don’t fit.',
    lock: 'Protects your best room for one run.',
  },
}

const extraReasons = {
  rush: 'One more reward tile at the Architect, so Royal Access lands closer more often.',
  farm: 'One more reward tile at the Architect.',
}
const roomReasons = {
  rush: 'Doesn’t close a gap',
  smithies: 'No use for your Smithies',
  custom: 'Not needed in your layout',
  full: 'No good spot for it',
}
const raiseReason = (i, { id, t }) => `Raises the ${rooms[id].name} at ${coord(i)} to tier ${tiers[t + 1]}.`

function goalOf(state) {
  if (state.rush) return 'rush'
  if (state.smithies) return 'smithies'
  return layoutOf({ ...state, rush: false }) ? 'custom' : 'full'
}

function openRooms(state, board, goal) {
  const flexible = (id) => Math.min(1, rooms[id].links.length / mostLinks)
  if (goal === 'rush') return { gains: roadGains(board), later: flexible }
  const farmer = { ...state, rush: false, board, hand: [] }
  const rules = atlasRules(farmer)
  const planned = layoutFor(farmer)
  const layout = royalAtRisk(board) ? null : planned
  const raise = roomToRaise(board, { ...rules, layout: planned?.cells })
  const view = (gains, supply) => ({ gains, later: (id) => Number(supply[id] > 0), supply, exact: !!layout, raise })
  if (layout?.arms) return view(snakeGains(board, layout, rules), snakeSupply)
  if (layout) return view(layoutGains(board, layout, rules), layoutSupply(board, layout.cells))
  return view(roomGains(board, state.farm ?? defaultFarm, rules), farmingReserve(board, farmer))
}

export function savedUpgrade(state, plan) {
  const rules = atlasRules(state)
  const custom = layoutOf(state)
  if ((!custom && !rules.snake) || roomToRaise(plan.board, rules) === undefined) return 'No further bonus upgrade'
  return custom ? 'Save for your layout' : 'Save for your Snake'
}

let latest
function outlook(state, start, architectDefeated, settled) {
  const goal = goalOf(state)
  const { layout, snake, atlasReady, progress, inventory, farm } = state
  const asked = [goal, architectDefeated, settled, layout, snake, atlasReady, progress, farm, inventory]
  const key = JSON.stringify([asked, start])
  if (latest?.key === key) return latest
  const board = settled ? start : afterRun(start, { ...atlasRules(state), architectDefeated }).board
  const { gains, later, supply = {}, exact, raise } = openRooms(state, board, goal)
  const free = gains.filter(({ i }) => !start[i]).sort((a, b) => b.gain - a.gain)
  const best = new Map()
  for (const { id, i, gain } of free)
    if (gain > 0 && !best.has(id)) best.set(id, { i, share: gain / free[0].gain })
  function roomWorth(id, copies) {
    const spare = Math.max(0, copies + 1 - Math.max(supply[id] ?? 0, exact ? 0 : 1))
    if (spare && exact) return 0
    return Math.max(best.get(id)?.share ?? 0, laterRoom * later(id)) / 2 ** spare
  }
  const equals = [...best.values()].filter(({ share }) => share === 1).length
  const any = goal === 'rush' && equals > roomCards.length / 2
  latest = { key, goal, board, best, any, roomWorth, exact, raise }
  return latest
}

export function weigh(state, plan) {
  const settled = !!plan.settled
  const { step } = beginRun(plan.board, state)
  const fights = !settled && step !== 'update' && !skipFight(plan.board, state, step)
  const view = outlook(state, plan.board, fights && step === 'architect', settled)
  const { goal, board, best, raise, roomWorth } = view
  const { left, added } = medallionUse(state, plan)
  const applied = roomMedallions(state, plan).map(({ n }) => n)
  const { active, limit, remaining } = state.run ? waystoneSettings(state.waystones) : openTemple(state.waystones, added)
  const modifiers = active + (state.run ? added : 0)
  const meets = goal === 'rush' || !skipFight(board, state, 'architect')
  const extra = values[goal].extra || (meets ? 30 : 0)
  const reward = board.some(canRerollReward) ? 20 : 0

  function zantipi(copies) {
    const over = modifiers + copies - limit
    if (over < 0) return values[goal].waystone
    const wait = remaining + 10 * over
    return limit && wait <= longestWait ? values[goal].waystone / 2 ** wait : 0
  }
  function worth(item, copies = 0) {
    const [kind, id] = item.split(':')
    if (kind === 'waystone') return zantipi(copies)
    if (kind === 'add') return Math.max(sideRoom, values[goal].add * roomWorth(id, copies))
    if (kind === 'reward') return Math.max(someday, reward / 4 ** copies)
    if (kind === 'extra') return Math.max(someday, extra / 3 ** copies)
    return Math.max(someday, values[goal][kind] / 2 ** copies)
  }
  function another(kind, held) {
    const items = kind === 'add' ? medallionRooms.map((id) => 'add:' + id) : [kind]
    return items.reduce((sum, item) => sum + worth(item, count(held, item)), 0) / items.length
  }
  function idleRooms(before, item) {
    if (goal !== 'rush' || !item.startsWith('add:') || best.has(item.slice(4))) return 0
    return new Set(before.filter((k) => k !== item && k.startsWith('add:') && !best.has(k.slice(4)))).size
  }
  const kinds = ['extra', 'reroll', 'reward']
  if (raise !== undefined) kinds.push('upgrade')
  if (modifiers < limit) kinds.push('waystone')
  if (fights) kinds.push('lock')
  return {
    ...view,
    bag: left.filter(({ n }) => !applied.includes(n)),
    slots: bagSize - (state.run ? added : 0),
    kinds,
    limit,
    modifiers,
    worth,
    another,
    idleRooms,
  }
}

function atLeast(number, mean) {
  let odds = Math.exp(-mean)
  let fewer = 0
  for (let n = 0; n < number; n++) {
    fewer += odds
    odds *= mean / (n + 1)
  }
  return 1 - fewer
}

export function slotWorth({ slots, another }, held, { count: drops, shares }) {
  if (!drops) return 0
  const typical = [...shares].reduce((sum, [kind, share]) => sum + share * another(kind, held), 0) / drops
  return atLeast(slots - held.length, drops) * typical
}

const useless = { upgrade: 'No help in Rush', reward: 'No reward to reroll', extra: 'No Architect fight planned' }
function spareReason({ goal, limit, worth }, item, held) {
  const kind = kindOf(item)
  if (kind === 'waystone' && !limit) return 'Too hard for your build'
  if (kind === 'waystone') return limit === mostModifiers ? 'Eight modifiers active' : `Your limit is ${limit}`
  if (worth(item) <= (kind === 'add' ? sideRoom : someday)) return useless[kind] ?? roomReasons[goal]
  return held.includes(item) ? 'Spare copy' : 'Makes room for a better one'
}

export function discards(view, drops, spared = []) {
  const items = view.bag.map(({ item }) => item)
  const bag = view.bag.map(({ item, n }, k) => {
    const before = items.slice(0, k)
    return { item, n, value: view.worth(item, count(before, item) + view.idleRooms(before, item)) }
  })
  const order = ({ item }) => throwFirst.indexOf(kindOf(item))
  const kept = spared.slice()
  const thrown = []
  let left = bag
  for (const worst of [...bag].sort((a, b) => a.value - b.value || order(a) - order(b) || b.n - a.n)) {
    if (kept.includes(worst.item)) {
      kept.splice(kept.indexOf(worst.item), 1)
      continue
    }
    const rest = left.filter((m) => m !== worst)
    if (worst.value && worst.value >= Math.min(tooGood, slotWorth(view, rest.map(({ item }) => item), drops))) break
    thrown.push(worst)
    left = rest
  }
  const held = left.map(({ item }) => item)
  return { held, thrown: thrown.map((m) => ({ ...m, reason: spareReason(view, m.item, held) })) }
}

function wishReason({ goal, best, exact, raise, board, limit, modifiers }, kind, id) {
  if (kind === 'extra') return extraReasons[goal === 'rush' ? 'rush' : 'farm']
  if (kind === 'waystone') return `Adds a Waystone modifier for more loot. You have ${modifiers} of ${limit}.`
  if (kind === 'reward') return 'Rerolls an Architect reward you don’t need.'
  if (kind === 'upgrade') return raiseReason(raise, board[raise])
  if (kind !== 'add') return wishReasons[goal][kind]
  if (!id) return wishReasons.rush.any([...best.values()][0].i)
  const fits = goal === 'full' && exact ? wishReasons.full.snake : wishReasons[goal].add
  return fits(best.get(id).i, id)
}

export function wishes(view, held, least, canDrop) {
  const { best, any, kinds, worth } = view
  const wanted = (item) => !held.includes(item) && canDrop(kindOf(item)) && worth(item) >= Math.max(leastWish, least)
  const except = medallionRooms.filter((id) => best.get(id)?.share !== 1)
  const chosen = [...best.keys()]
    .map((id) => 'add:' + id)
    .filter(wanted)
    .slice(0, any ? 1 : 2)
    .map((item, n) => ({ item: any ? 'add' : item, value: worth(item) * secondRoom ** n }))
  return [...chosen, ...kinds.filter(wanted).map((item) => ({ item, value: worth(item) }))]
    .sort((a, b) => b.value - a.value)
    .slice(0, wishCount)
    .map(({ item }) => ({ item, reason: wishReason(view, ...item.split(':')), ...(item === 'add' ? { except } : {}) }))
}
