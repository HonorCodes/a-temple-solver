import { adj, connects, linked, reachable } from './connections.mjs'
import {
  afterRun,
  atlasRules,
  disconnected,
  eligible,
  expectedLoss,
  farmValue,
  finishPlacements,
  hasPathOpening,
  isCrowded,
  layoutFor,
  lowersTier,
  markSpentUpgrades,
  options,
  place,
  possibleDraws,
  rewardGain,
  sealsLab,
  riskOf,
  roomCards,
  royalAtRisk,
  stakesOf,
  tile,
  turnCards,
} from './engine.mjs'
import { offered } from './rooms.mjs'
import { vaultLimit } from './blueprint.mjs'
import { gainAfter, roomPrices } from './chain.mjs'
import { addDetour } from './detour.mjs'
import { builtTiles, cellsOf, findSnake, roadTiles, snakeRooms, wayAhead } from './snake.mjs'
import { entrance } from './target.mjs'

const [snakeTile, lostTile, bridgeCard] = [60, 160, 120]
const [lootShare, sideRisk] = [0.5, 4]
const [openSpot, enoughSpots] = [4, 12]
const [mostWorse, storedCard] = [40, 8]
const fullHand = 4
const mostTries = 600

const opening = (b, left = []) => ({ b, active: reachable(b), left, moves: [] })
const highest = (list, key) => list.reduce((a, b) => (a && a[key] >= b[key] ? a : b), null)
const grown = (arms, arm) => arms.map((a) => (a === arm ? { ...a, built: a.built + 1 } : a))

function firstOfEach(left, cards) {
  const seen = new Set()
  return left.filter((n) => {
    const key = cards[n].id + cards[n].mask
    return !seen.has(key) && seen.add(key)
  })
}

function put(turn, cards, n, i, cap) {
  const b = place(turn.b, i, cards[n], cap)
  if (sealsLab(turn.b, b, i)) return null
  const active = reachable(b)
  if (active.size <= turn.active.size || royalAtRisk(b, active)) return null
  if (!hasPathOpening(b, active) && hasPathOpening(turn.b, turn.active)) return null
  return { b, active, left: turn.left.filter((m) => m !== n), moves: [...turn.moves, { index: n, i }] }
}

const cutOff = ({ b, active }) => disconnected(b, active).filter((i) => b[i].id !== 'path')

function stepsAway(board, goals) {
  const steps = new Map(goals.map((i) => [i, 0]))
  for (const [i, n] of steps) for (const j of adj[i]) if (!board[j] && !steps.has(j)) steps.set(j, n + 1)
  return steps
}

function bridge(turn, lost, cards, rules) {
  const steps = stepsAway(turn.b, lost)
  const found = []
  let tries = 0

  function search(at, most, last) {
    const next = [...options(at.b, at.active)].filter(([i]) => last === undefined || adj[last].includes(i))
    const picks = firstOfEach(at.left, cards).flatMap((n) =>
      next.flatMap(([i, near]) => {
        const left = steps.get(i) ?? Infinity
        return left <= most && eligible(at.b, i, cards[n], near, at.active) ? [{ n, i, left }] : []
      }),
    )
    for (const { n, i, left } of picks.toSorted((a, b) => a.left - b.left)) {
      if (++tries > mostTries) return
      const placed = put(at, cards, n, i, rules.cap)
      if (placed && lost.some((j) => placed.active.has(j))) found.push(placed)
      else if (placed && left > 1) search(placed, left - 1, i)
    }
  }

  search(turn, turn.left.length)
  const rated = found.map((next) => {
    const { arms, complete } = findSnake(next.b)
    const length = arms.flatMap(builtTiles).length + Number(complete)
    const spent = bridgeCard * next.moves.length
    return { next, worth: snakeTile * length + farmValue(next.b, next.active, rules) - spent }
  })
  return highest(rated, 'worth')?.next
}

function reconnect(turn, cards, rules) {
  const lost = cutOff(turn)
  const joined = lost.length > 0 && bridge(turn, lost, cards, rules)
  return joined ? reconnect(joined, cards, rules) : turn
}

function nextRooms(turn, arms, { cards, price, cap }) {
  return arms.flatMap((arm) => {
    const i = arm.tiles[arm.built]
    if (i === undefined || turn.b[i]) return []
    const before = arm.tiles[arm.built - 1] ?? arm.from
    const near = adj[i].filter((j) => turn.active.has(j))
    const end = builtTiles(arm).slice(-2).map((j) => turn.b[j].id)
    return firstOfEach(turn.left, cards).flatMap((n) => {
      const card = cards[n]
      if (!snakeRooms.has(card.id) || !connects(card, turn.b[before], i, before)) return []
      if (!eligible(turn.b, i, card, near, turn.active)) return []
      const next = put(turn, cards, n, i, cap)
      return next ? [{ arm, i, id: card.id, next, gain: gainAfter(end, card.id, price) }] : []
    })
  })
}

function growSnake(turn, arms, view) {
  const pick = highest(nextRooms(turn, arms, view), 'gain')
  return pick ? growSnake(pick.next, grown(arms, pick.arm), view) : { turn, arms }
}

const shortcuts = (b, arms) =>
  arms.flatMap((arm) =>
    builtTiles(arm).filter((i, k, tiles) => k > 0 && reachable(b.with(tiles[k - 1], null)).has(i)),
  ).length

function sideStakes(board, arms, rules) {
  const snake = new Set(arms.flatMap(builtTiles))
  return stakesOf(opening(board), rules, (i, c) => !snake.has(i) && snakeRooms.has(c.id))
}

function outlook(arms, stakes, rules) {
  const snake = new Set(arms.flatMap(builtTiles))
  const reserved = new Set(arms.flatMap(wayAhead))
  const limit = vaultLimit(rules)
  function openSpots({ b, active }) {
    const spots = new Set()
    for (const i of active)
      if (b[i].id === 'path' && !b[i].converted)
        for (const j of adj[i]) if (!b[j] && !reserved.has(j)) spots.add(j)
    return spots.size
  }
  const worth = (turn) =>
    lootShare * farmValue(turn.b, turn.active, rules) +
    rewardGain(turn.b, turn.active, rules, limit) -
    sideRisk * riskOf(turn, stakes) -
    lostTile * expectedLoss(turn, (i) => snake.has(i)) +
    openSpot * Math.min(enoughSpots, openSpots(turn))
  return { reserved, worth }
}

function addSideRooms(turn, view) {
  const { cards, arms, reserved, worth, cap, useStored } = view
  const now = worth(turn)
  const rings = shortcuts(turn.b, arms)
  const picks = firstOfEach(turn.left, cards).flatMap((n) => {
    const card = cards[n]
    if (card.source && !useStored) return []
    return [...options(turn.b, turn.active)].flatMap(([i, near]) => {
      if (reserved.has(i) || (card.id !== 'path' && roadTiles.includes(i))) return []
      if (!eligible(turn.b, i, card, near, turn.active)) return []
      const next = put(turn, cards, n, i, cap)
      if (!next || (linked(next.b, i).length > 1 && shortcuts(next.b, arms) > rings)) return []
      return [{ next, total: worth(next) - (card.source ? storedCard : 0) }]
    })
  })
  const pick = highest(picks, 'total')
  return pick && pick.total > now - mostWorse ? addSideRooms(pick.next, view) : turn
}

export function planSnake(state, layout) {
  const { hand, inventory, farm } = state
  const rules = atlasRules(state)
  const { cap } = rules
  const cards = turnCards(hand, inventory)
  const playable = cards.flatMap((c, n) => (offered.includes(c.id) ? [n] : []))
  const board = markSpentUpgrades(state.board)
  const start = reconnect(opening(board, playable), cards, rules)
  const { boss, arms: found } = start.moves.length ? findSnake(start.b) : layout
  const price = roomPrices(start.b, found, rules)
  const longer = growSnake(start, found, { cards, price, cap })
  const canPut = (next, n, i) => put(next, cards, n, i, cap)
  const { turn, arms } = addDetour(longer.turn, longer.arms, { cards, price, put: canPut })
  const grew = turn.moves.length > 0
  const useStored = isCrowded(inventory, cards, turn.moves)
  const view = { ...outlook(arms, sideStakes(start.b, arms, rules), rules), cards, arms, cap, useStored }
  const { b, moves, left } = addSideRooms(turn, view)
  const cells = cellsOf(b, { arms, boss })
  const placed = b.slice()
  const spend = []
  for (const { index, i } of moves) {
    if (cards[index].source) spend.push({ n: cards[index].source - 1, i })
    placed[i] = tile(placed[i].id, placed[i].t, placed[i].mask)
  }
  const skipped = left.filter((n) => n < hand.length)
  const plan = {
    board: placed,
    cards,
    moves,
    cells,
    noPlacement: false,
    extension: undefined,
    skipped,
    reroll: false,
    spend,
  }
  const canReroll = inventory.includes('reroll') && !rules.skipReroll && !state.skipReroll
  const canGrow = arms.some(({ tiles, built }) => tiles[built] !== undefined && !b[tiles[built]])
  if (canReroll && canGrow && !grew && !spend.length && hand.length >= fullHand)
    return { ...plan, board, moves: [], skipped: [...hand.keys()], reroll: true }
  return finishPlacements(plan, inventory, farm, { ...rules, layout: cells })
}

function openWay(board, draw) {
  const { arms, boss } = findSnake(board)
  const active = reachable(board)
  const snake = arms.flatMap(builtTiles)
  const way = new Set(arms.flatMap(({ tiles, built }) => tiles.slice(built)))
  const onTheWay = (i) => ![boss, entrance, ...snake].includes(i) && (way.has(i) || adj[i].some((j) => way.has(j)))
  const obstacles = [...active].filter(onTheWay)
  const stuck = arms.filter((arm) => arm.built && arm.built < arm.tiles.length && !draw(board, [arm]).length)
  for (const i of obstacles.length ? obstacles : stuck.map((arm) => builtTiles(arm).at(-1))) {
    const next = board.with(i, null)
    const reach = reachable(next)
    const hangsOn = (j) => j !== boss && active.has(j) && !reach.has(j)
    if (snake.every((j) => j === i || reach.has(j))) return openWay(next.map((c, j) => (hangsOn(j) ? null : c)), draw)
  }
  return board
}

export function futureSnake({ board, used, architectDefeated }, rules) {
  const steps = []
  const now = afterRun(board, { ...rules, used, architectDefeated }).board
  const draw = (b, arms, price = () => 0) =>
    nextRooms(opening(b, [...possibleDraws.keys()]), arms, { cards: possibleDraws, price, cap: rules.cap })
  const goesOn = ({ arm, next }) =>
    arm.built + 1 === arm.tiles.length || draw(next.b, [{ ...arm, built: arm.built + 1 }]).length > 0
  function build(b, arms = findSnake(b).arms, done = steps.length) {
    const picks = draw(b, arms, roomPrices(b, arms, rules))
    const pick = highest(picks.filter(goesOn), 'gain') ?? highest(picks, 'gain')
    if (!pick) return steps.length > done ? build(b) : b
    steps.push({ index: steps.length, i: pick.i, card: tile(pick.id) })
    return build(pick.next.b, grown(arms, pick.arm), done)
  }
  const kept = build(now)
  if (findSnake(kept).complete) return { board: kept, steps }
  steps.length = 0
  return { board: build(openWay(now, draw)), steps }
}

export function snakeGains(board, { arms }, rules) {
  const turn = opening(board, [...roomCards.keys()])
  const price = roomPrices(board, arms, rules)
  return nextRooms(turn, arms, { cards: roomCards, price, cap: rules.cap }).map(({ id, i, gain }) => ({
    id,
    i,
    gain: snakeTile + gain,
  }))
}

function canGrow(b, arm) {
  const i = arm.tiles[arm.built]
  const before = arm.tiles[arm.built - 1] ?? arm.from
  return i !== undefined && !b[i] && !adj[i].some((j) => j !== before && b[j]?.id === 'path')
}

export function snakeJudge(board, rules) {
  const { arms } = findSnake(board)
  const stakes = sideStakes(board, arms, rules)
  function total(b) {
    const found = findSnake(b)
    const rooms = found.arms.flatMap(builtTiles).filter((i) => b[i].id !== 'path').length
    const growing = found.arms.filter((arm) => canGrow(b, arm)).length
    return outlook(found.arms, stakes, rules).worth(opening(b)) + snakeTile * (rooms + growing)
  }
  const reserved = arms.flatMap(wayAhead)
  const now = total(board)
  const lift = (next) => total(next) - now
  return {
    lift,
    gain: (next) => (lowersTier(board, next) ? 0 : lift(next)),
    spare: (i) => board[i].id === 'path',
    open: (i) => !reserved.includes(i),
  }
}

function snakeStage(board, { boss, complete, moveBoss }) {
  if (cutOff(opening(board)).length) return 'reconnect'
  if (moveBoss) return 'move'
  if (complete) return 'complete'
  return boss < 0 ? 'missing' : 'building'
}

function sideGap(board, arm, boss) {
  const side = new Set([...reachable(board)].filter((i) => snakeRooms.has(board[i].id)))
  for (const i of builtTiles(arm)) side.delete(i)
  if (side.size < 2) return Infinity
  for (const [i, steps] of stepsAway(board, [boss]))
    if (steps && adj[i].some((j) => side.has(j) && linked(board, j).some((k) => side.has(k)))) return steps
  return Infinity
}

export function snakeEstimate(board, state, preview) {
  if (!atlasRules(state).snake) return null
  const layout = layoutFor({ ...state, board })
  const stage = snakeStage(board, layout)
  const unavailable = (status) => ({ status, remaining: null, low: null, high: null })
  if (stage === 'complete') return { status: stage, remaining: 0, low: 0, high: 0 }
  if (stage !== 'building') return unavailable(stage)
  if (preview) {
    const { boss, complete } = findSnake(preview.board)
    if (!complete || boss !== layout.boss) return unavailable('blocked')
  }
  const arm = layout.arms.find(({ tiles }) => adj[tiles.at(-1)].includes(layout.boss))
  if (!arm || board[arm.tiles[arm.built]]) return unavailable('blocked')
  const remaining = arm.tiles.length - arm.built
  const low = Math.ceil(Math.min(remaining / 3, 1.5 * sideGap(board, arm, layout.boss)))
  const high = Math.ceil((2 * remaining) / 3) + 9
  return { status: 'building', remaining, low, high }
}

export function snakeGuide(board, state) {
  if (!atlasRules(state).snake) return null
  const layout = layoutFor({ ...state, board })
  const stage = snakeStage(board, layout)
  if (stage === 'reconnect')
    return {
      label: 'Reconnect the chain',
      detail: 'Reconnect the rooms cut off from the entrance to get their bonuses back.',
    }
  if (stage === 'move')
    return {
      label: 'Move the Architect',
      detail: 'He stands in the way. Defeat him while there’s little to lose, then check where he lands.',
    }
  if (stage === 'complete')
    return {
      label: 'Keep the Architect alive',
      detail: 'Your Snake ends at him. Skip the fight and keep adding side rooms. They take the losses, so the Snake doesn’t.',
    }
  const count = layout.arms.flatMap(builtTiles).filter((i) => board[i].id !== 'path').length
  return {
    label: `Build your Snake · ${count} ${count === 1 ? 'room' : 'rooms'}`,
    detail: 'Every room boosts the one before it, so there’s no fixed layout. Spare rooms and Paths beside it take the losses.',
  }
}
