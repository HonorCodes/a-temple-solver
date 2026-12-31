import { bossRoute, companions, doorsNeed, waitsForAtziri } from './rush.mjs'
import { architect, canMark, canUseConsole, newEncounter, pool, planEncounter } from './encounters.mjs'
import { chamber, holdsCard } from './sacrifice.mjs'
import { rooms, restricted, offered, biomes, medallionRooms } from './rooms.mjs'
import { hint, refreshHint } from './hints.mjs'
import { icon, glyph, medal, roman, tileArt } from './icons.mjs'
import { encodeLayout, isMatch, layoutGuide, layoutOf, layoutStatus, layoutTurns, roomsIn } from './target.mjs'
import { advise, clearAdvice, finishTurn, lootRooms } from './visits.mjs'
import { adj, clearRebuilt, matchExits, rebuild } from './connections.mjs'
import { vaultLimit } from './blueprint.mjs'
import { snakeEstimate, snakeGuide } from './snake-plan.mjs'
import {
  initial,
  beginRun,
  leaveBoss,
  meetsArchitect,
  mostModifiers,
  skipFight,
  medallionUse,
  roomMedallions,
  recordRoomMedallion,
  notOffered,
  waystoneSettings,
  planTurn,
  canRecordExposedRun,
  canTakeAlong,
  recordExposedRun,
  runLayout,
  amendRun,
  restoreRunTile,
  completeRun,
  endsTurnAtConsole,
  applyEncounter,
  finishRun,
  refuse,
  unsureMoves,
  restore,
  editTile,
  minimum,
  medallions,
  demo,
} from './state.mjs'
import {
  afterRun,
  atlasRules,
  device,
  coord,
  tile,
  paths,
  pathName,
  linked,
  reachable,
  disconnected,
  royalAtRisk,
  sealedLab,
  atziriDoor,
  chestRarity,
  displayedTotals,
  forecast,
  defaultFarm,
  recoveryPlan,
  pace,
  labels,
} from './engine.mjs'

const $ = (s) => document.querySelector(s)
const app = $('#app'),
  modal = $('#modal')
const storageKey = 'temple-solver-v1'
const updateKey = 'temple-solver-update-snake-v2'
const undo = [],
  redo = []
const mobile = () => matchMedia('(max-width:800px)').matches
function reveal(selector) {
  if (mobile()) $(selector).scrollIntoView({ block: 'start' })
}
const upgradeTiers = (room) => roman[room.t - 1] + ' → ' + roman[room.t]
let state = initial(),
  brush = null,
  view = 'plan',
  plan = null,
  goal = null,
  projection = null,
  adjustment = null,
  runTool = null,
  timer,
  editing = null,
  temp = null
let enlarged = false
let running = null
let settled = 0
let refocus = false
let worker = null
let previewTimer
const version = new URL(import.meta.url).search
const versionKey = 'temple-solver-scripts'
const slowNetwork = 4000
function storage(action) {
  try {
    return action(localStorage)
  } catch {
    return null
  }
}
async function refreshWorkerScripts() {
  if (storage((s) => s.getItem(versionKey)) === version) return true
  const { imports } = JSON.parse($('script[type="importmap"]').textContent)
  const load = async (name) => (await fetch(name, { cache: 'reload' })).text()
  const files = await Promise.all([...Object.keys(imports).sort(), './style.css'].map(load))
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(files.join('')))
  const found = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
  if (!found.startsWith(version.slice(1))) return false
  storage((s) => s.setItem(versionKey, version))
  return true
}
const refreshed = refreshWorkerScripts().catch(() => false)
const tooSlow = new Promise((done) => setTimeout(done, slowNetwork, false))
function cancelCalculation() {
  if (!running) return
  worker?.terminate()
  worker = running = null
}
function calculate(kind) {
  if (running?.snapshot === state && running.kind === kind) return
  cancelCalculation()
  const job = { snapshot: state, kind }
  running = job
  const data =
    kind === 'plan'
      ? state
      : {
          ...state,
          board: plan.board,
          inventory: medallionUse(state, plan).inventory,
          hand: null,
          used: projection.used,
          architectDefeated: projection.architectDefeated,
        }
  function finish(result) {
    if (running !== job) return
    if (worker) worker.onmessage = worker.onerror = null
    running = null
    if (state !== job.snapshot) return
    if (!result) {
      change({ layout: '' })
      return notify('That layout can’t be built in game. Paste another one.')
    }
    if (kind === 'plan') {
      plan = result
      projection = predict()
    } else goal = result
    render()
    if (refocus) $('[data-act="cut"], [data-act="confirm"]')?.focus({ preventScroll: true })
    refocus = false
    if (modal.open && modal.querySelector('#modifierList')) updateModifiers()
  }
  function local() {
    if (running !== job || state !== job.snapshot) return
    worker?.terminate()
    worker = null
    try {
      finish(planTurn(data))
    } catch (error) {
      if (running === job) {
        running = null
        change({ phase: 'plan' })
        notify('Couldn’t solve this turn. Reload and try again.')
      }
      throw error
    }
  }
  Promise.race([refreshed, tooSlow]).then((ready) => {
    if (running !== job) return
    if (!ready) return local()
    try {
      worker ??= new Worker(new URL('./route.mjs', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => finish(data)
      worker.onerror = local
      worker.postMessage(data)
    } catch {
      local()
    }
  })
}
let storageError = false
try {
  const stored = localStorage.getItem(storageKey)
  if (stored) state = restore(stored)
} catch {
  storageError = true
}
function notify(s) {
  clearTimeout(timer)
  $('#notice').textContent = s
  timer = setTimeout(() => ($('#notice').textContent = ''), Math.max(3400, s.length * 65))
}
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
    storageError = false
  } catch {
    storageError = true
  }
}
function change(patch, nextPlan = null, pendingPlan = null) {
  if (!patch.run || patch.run.step !== state.run?.step) runTool = null
  undo.push(state)
  if (undo.length > 80) undo.shift()
  redo.length = 0
  state = { ...state, ...patch }
  if (pendingPlan) pendingPlan.snapshot = state
  if (state.phase !== 'review') state.skipReroll = false
  else state.solved = true
  view = 'plan'
  plan = nextPlan
  goal = null
  projection = plan ? predict() : null
  save()
  render()
}
function historyStep(from, to) {
  if (!from.length) return
  notify('')
  to.push(state)
  state = { ...from.pop(), snake: state.snake, bannerDismissed: state.bannerDismissed }
  brush = plan = goal = projection = runTool = null
  view = 'plan'
  save()
  render()
  checkArchitect()
}
const button = (action, text, cls = '', attr = '') =>
  `<button type="button" data-act="${action}" class="${cls}" ${attr}>${text}</button>`
const tool = (a, k, label, disabled = false) =>
  button(a, icon(k), 'tool', `title="${label}" aria-label="${label}" ${disabled ? 'disabled' : ''}`)
const name = (c) =>
  rooms[c.id].name +
  (c.id === 'path'
    ? (c.converted ? ' · Rebuilt · ' : ' · ') + pathName(c.mask)
    : rooms[c.id].max > 1
      ? ' ' + roman[c.t]
      : '')
const titleOf = (k) =>
  medallions[k.split(':')[0]][0] + (k.startsWith('add:') ? ' · ' + rooms[k.slice(4)].name : '')
const percent = (n) => (n > 0 ? '+' : '') + Number(n.toFixed(1)) + '%'
const count = (b) => b.filter(Boolean).length
const locked = () => state.phase !== 'setup' && !adjustment
function predict(used = []) {
  const architectDefeated = fightsArchitect(plan.board)
  return {
    ...afterRun(plan.board, { ...atlasRules(state), architectDefeated, used }),
    used,
    architectDefeated,
  }
}
const runningTurn = () => ({ board: adjustment?.board ?? state.board, spend: [], settled: !!adjustment })
let advice = null
let advised = []
function currentAdvice() {
  if (advised[0] === state && advised[1] === plan) return advice
  advised = [state, plan]
  if (state.encounter) return null
  if (state.run) return advise(state, runningTurn(), state.board)
  return state.phase === 'review' && plan ? advise(state, plan) : null
}
function roomsThisRun() {
  if (!state.run || !advice?.rooms) return null
  if (adjustment && (beginRun(state.board, state).step !== 'update' || Object.keys(state.run.edits).length)) return null
  return advice
}
function preview() {
  if (adjustment) return adjustment.board
  if (state.encounter?.review && plan) return plan.board
  if (!plan || state.phase !== 'review' || view === 'current') return state.board
  if (view === 'after') return projection.board
  return view === 'goal' && goal ? goal.board : plan.board
}
function upgradePending(i) {
  return (
    state.phase === 'review' &&
    view === 'plan' &&
    plan?.spend.some((s) => s.i === i && state.inventory[s.n] === 'upgrade')
  )
}
function rushPreview() {
  return state.phase === 'plan' && state.rush && !state.encounter && !state.run && plan?.moves.length
    ? plan
    : null
}
let previousCells = []
let previousBoard, previousMarks, previousSelection, previousRoute, previousTarget
let visiting = null
const noMoves = []
const markup = new WeakMap()
function update(element, html) {
  if (markup.get(element) === html) return
  element.innerHTML = html
  markup.set(element, html)
}
function activeTool() {
  return runTool ?? (adjustment.needsArchitect ? 'move' : 'remove')
}
function mapTools() {
  const tools = [
    ['remove', icon('erase'), 'Remove'],
    ['path', glyph('path'), 'Path'],
    ['change', icon('edit'), 'Edit'],
  ]
  if (state.run.architectDefeated) tools.unshift(['move', glyph('architect'), 'Move'])
  return `<div class="switch runTools">${tools
    .map(([id, image, label]) =>
      button(
        'runTool:' + id,
        image + label,
        activeTool() === id ? 'active' : '',
        `aria-pressed="${activeTool() === id}"`,
      ),
    )
    .join('')}</div>`
}
function boardHeading(selection) {
  if (state.encounter) return state.encounter.review ? 'Preview' : selection ? 'Mark tiles' : 'Rewards'
  if (adjustment) return activeTool() === 'move' ? 'Place Architect' : 'After run'
  if (state.phase === 'review' && !needsLayout())
    return {
      plan: 'This turn',
      current: 'Current layout',
      after: 'After run',
      goal: goalTitle(),
    }[view]
  return 'Your temple'
}
function goalTitle() {
  return state.rush ? 'Boss route' : layoutOf(state) ? 'Your layout' : 'Future route'
}
function boardAction() {
  if (state.encounter)
    return button('toCards', icon('down') + (state.encounter.review ? ' Review' : ' Cards'), 'small')
  if (adjustment) return button('toCards', icon('down') + ' Check', 'small mobile')
  if (state.run) return ''
  return locked() ? button('edit', icon('edit') + ' Edit', 'small') : tool('reset', 'reset', 'Start over')
}
const waits = (c) => state.rush && waitsForAtziri(c)
function renderBoard() {
  const b = preview(),
    active = reachable(b)
  const gaps = disconnected(b, active)
  const route =
    state.rush && !state.encounter && !adjustment && state.phase !== 'setup' && view !== 'after'
      ? state.phase === 'review' && view !== 'current'
        ? plan?.route
        : (rushPreview()?.route ?? bossRoute(b))
      : null
  const outline = route?.tiles.join(',') ?? ''
  const selection = state.encounter
  const planned = view !== 'goal' && !state.encounter && !state.run
  const target = planned ? layoutOf(state) : null
  const targetKey = target ? state.layout : ''
  const marks = state.encounter?.review
    ? plan.moves
    : plan && state.phase === 'review' && view !== 'current' && view !== 'after'
      ? view === 'goal'
        ? goal?.steps || noMoves
        : plan.moves
      : (visiting?.rooms ?? noMoves)
  const cells =
    b === previousBoard &&
    marks === previousMarks &&
    selection === previousSelection &&
    previousRoute === outline &&
    previousTarget === targetKey
      ? previousCells
      : b.map((c, i) => {
          const order = marks.findLastIndex((m) => m.i === i)
          const upgrade = upgradePending(i)
          const marked = selection?.tiles.includes(i) && !state.encounter.review
          const onRoute = route?.tiles.includes(i)
          const changed = adjustment?.changes.includes(i)
          const cut = !c && cutAt(i)
          const lost = (view === 'after' && projection?.changes.includes(i)) || (changed && !c) || cut
          const next = !c && !lost && target?.[i]
          const classes = [
            next ? 'planned' : '',
            changed && c ? 'amended' : '',
            onRoute ? 'bossRoute' : '',
            lost ? 'lost' : '',
            marked ? 'marked' : '',
            'cell',
            c ? 'filled' : '',
            c?.id === 'path' ? 'road' : '',
            c?.converted ? 'rebuilt' : '',
            order >= 0 ? 'proposed' : '',
            upgrade ? 'upgrade' : '',
            gaps.includes(i) ? 'isolated' : '',
            c?.locked ? 'protected' : '',
            waits(c) && !active.has(i) ? 'along' : '',
          ].join(' ')
          const title =
            (order >= 0 ? 'Step ' + (order + 1) + ' · ' : '') +
            (upgrade ? 'Upgrade ' + upgradeTiers(c) + ' · ' : '') +
            (cut ? 'Sacrifice ' + rooms[plan.sacrifice.card.id].name + ' · ' : '') +
            (onRoute ? 'Boss route · ' : '') +
            (changed
              ? lost
                ? name(adjustment.original[i]) + ' removed · '
                : 'Updated · '
              : lost && !cut
                ? 'Expected change · '
                : '') +
            (marked ? 'Selected · ' : '') +
            coord(i) +
            (cut ? '' : ' · ' + (c ? name(c) : next ? rooms[next].name + ' in your layout' : 'Empty')) +
            (c?.locked ? ' · Protected' : '') +
            (gaps.includes(i) ? ' · Disconnected' : '') +
            (restricted.includes(c?.id) && !active.has(i) ? (waits(c) ? ' · Saved for Atziri' : ' · Saved for later') : '')
          const badge = c?.locked ? icon('lock') : waits(c) && !active.has(i) ? icon('saved') : ''
          const inner = c ? tileArt(b, i) + badge : next ? glyph(next) : ''
          return button(
            'cell:' + i,
            inner +
              ((changed && !c) || cut ? icon('close') : '') +
              (marked ? '<b aria-hidden="true">✓</b>' : '') +
              (order >= 0 ? `<b data-order="${order + 1}" aria-hidden="true"></b>` : ''),
            classes,
            `aria-label="${title}" title="${title}" tabindex="${i === 76 ? 0 : -1}"`,
          )
        })
  update(
    $('.maphead'),
    `<div class="maptop"><h2>${locked() ? icon('lock') : ''}${boardHeading(selection)}</h2><div class="tools">${tool('undo', 'undo', 'Undo', !undo.length)}${tool('redo', 'redo', 'Redo', !redo.length)}${boardAction()}</div></div>
    ${adjustment ? mapTools() : ''}
    ${selection && !selection.review ? `<div class="markBar">${glyph('architect')}<span>Highlighted tiles · ${selection.tiles.length}</span></div>` : ''}
    ${
      state.phase === 'review' && !needsLayout()
        ? `<div class="switch">${[
            ['current', 'Current'],
            ['plan', 'This turn'],
            ['after', 'After run'],
            ['goal', goalTitle()],
          ]
            .map(([v, label]) =>
              button('view:' + v, label, view === v ? 'active' : '', `aria-pressed="${view === v}"`),
            )
            .join('')}</div>`
        : ''
    }`,
  )
  update(
    $('.mapfoot'),
    `${button('zoom', icon(enlarged ? 'minus' : 'plus') + (enlarged ? 'Fit board' : 'Zoom in'), 'small', `aria-pressed="${enlarged}"`)}${gaps.length ? button('gaps', icon('info') + gaps.length + ' disconnected', 'warning small') : `<span>${count(b)} / 81 tiles</span>`}${button('stats', icon('stats') + ' Modifiers', 'small')}`,
  )
  renderSummary(b, active)
  if (cells === previousCells) return
  if (!previousCells.length) {
    $('.grid').insertAdjacentHTML('beforeend', cells.join(''))
  } else {
    const buttons = $('.grid').getElementsByClassName('cell')
    const tabStop = $('.grid .cell[tabindex="0"]')?.dataset.act ?? 'cell:76'
    cells.forEach((html, i) => {
      if (previousCells[i] === html) return
      buttons[i].outerHTML = html
      buttons[i].tabIndex = buttons[i].dataset.act === tabStop ? 0 : -1
    })
  }
  previousCells = cells
  previousBoard = b
  previousMarks = marks
  previousSelection = selection
  previousRoute = outline
  previousTarget = targetKey
}
const steps = () =>
  `<ol class="steps">${['Setup', 'Plan', 'Review']
    .map((s, i) => {
      const diff = ['setup', 'plan', 'review'].indexOf(state.phase) - i
      return `<li ${!diff ? 'aria-current="step"' : ''} class="${diff >= 0 ? 'on' : ''}"><span>${diff > 0 ? icon('check') : i + 1}</span>${s}</li>`
    })
    .join('')}</ol>`
function picker(ids, action, current) {
  return `<div class="picker">${ids
    .map((id) => {
      const choices = action === 'special' ? state.encounter.cards : []
      const qty = choices.filter((c) => c.id === id).length
      return button(
        action + ':' + id,
        glyph(id) + (qty ? `<b>${qty}</b>` : '') + '<span>' + rooms[id].name + '</span>',
        current === id || (action === 'special' && qty) ? 'active' : '',
        `title="${rooms[id].description}${qty ? ' Right-click to remove one.' : ''}" ${action === 'brush' ? 'aria-pressed="' + (current === id) + '"' : ''}`,
      )
    })
    .join('')}</div>`
}
function tierRow(c, action) {
  const min = minimum(c.id),
    max = rooms[c.id].max
  if (max === 1) return ''
  return `<div class="tier"><span>Tier</span>${Array.from({ length: max - min + 1 }, (_, i) => button(action + ':' + (min + i), roman[min + i], c.t === min + i ? 'active' : '', `aria-pressed="${c.t === min + i}"`)).join('')}</div>`
}
const ids = [
  'path',
  'garrison',
  'armoury',
  'commander',
  'spymaster',
  'smithy',
  'alchemy',
  'generator',
  'synth',
  'surgeon',
  'golem',
  'thaumaturge',
  'corruption',
  'sacrifice',
  'legion',
  'transcendent',
  'architect',
  'vault',
  ...restricted,
]
const priorities = ['rarity', 'packs', 'rare', 'chestRarity', 'rareChests', 'rareEffect', 'rareMods', 'magic']
function strategy() {
  return state.rush ? 'rush' : state.smithies ? 'smithies' : state.custom ? 'custom' : 'farm'
}
const needsLayout = () => strategy() === 'custom' && !state.layout

function modeSwitch() {
  const selected = strategy()
  const modes = [
    [
      'farm',
      'Full Temple',
      'vault',
      state.snake
        ? 'Build one long chain for monster drops, chests and Infusers. Leave the Architect alive once connected.'
        : 'Pick rooms for loot and bonuses wherever they fit. Turn Snake on in Settings to build one long chain.',
    ],
    [
      'smithies',
      'Smithies',
      'smithy',
      'Sell Vaal Infusers from tier III and IV Smithies. Tier IV bosses drop extras. No crafting required.',
    ],
    [
      'rush',
      'Atziri Rush',
      'atziri',
      'Reach Atziri quickly for Zerphi’s Infamy and Atziri’s Communion. Pick up loot along the way.',
    ],
    ['custom', 'Custom', '', 'Follow your own layout. Build one or paste a code to see which rooms to place next.'],
  ]
  const setting =
    selected === 'farm'
      ? button('settings', 'Snake ' + (state.snake ? 'on' : 'off') + icon('edit'), 'small snakeStatus')
      : selected === 'custom' && state.layout
        ? button('layout', 'Change layout' + icon('edit'), 'small snakeStatus')
        : ''
  return `<div class="row strategyHeading"><span id="strategyLabel">Select Strategy:</span>${setting}</div>
    <div class="switch strategy" role="group" aria-labelledby="strategyLabel">${modes
      .map(([id, label, room, detail]) =>
        button(
          id,
          (room ? glyph(room) : icon('layout')) + '<span>' + label + '</span>',
          id === selected ? 'active' : '',
          `aria-pressed="${id === selected}" aria-description="${detail}"`,
        ),
      )
      .join('')}</div>`
}

function layoutForm() {
  const paste = navigator.clipboard?.readText
    ? button('pasteLayout', icon('clipboard') + ' Paste', 'primary')
    : ''
  return `<div class="layoutForm"><label for="layoutCode">Layout code</label>
    <div class="row"><input id="layoutCode" placeholder="TS1…" autocomplete="off" autocapitalize="off" spellcheck="false">${paste}</div>
    <p id="layoutError" class="warning" role="alert"></p></div>
    ${state.layout ? button('editLayout', icon('layout') + ' Edit this layout', 'secondary') : button('build', icon('layout') + ' Build a Layout', 'secondary')}`
}
function layoutPanel() {
  return `<h2>Add your layout</h2><p>Paste a code and the solver will build toward it, one hand at a time.</p>${layoutForm()}`
}

const crowdedDetail =
  'Loose ends go first when the temple closes, so every run takes some of these Paths. About half of them are gone after ten runs. A crowded temple does as well as a fresh one, so don’t fight bosses just to make space.'
function recoveryHint() {
  const { action, paths } = recoveryPlan(state.board, state.farm, atlasRules(state)) ?? {}
  if (action === 'crowded' && strategy() === 'farm' && !state.snake) {
    const detail = 'The Snake builds around Paths. Without it, a crowded temple has few places left for new rooms.'
    return `<div class="rushNote switchNow"><strong>${hint(paths + ' Paths in the way? Turn Snake on.', detail)}</strong>
      <div class="chips">${button('snakeOn', glyph('vault') + ' Turn Snake on', 'small')}</div></div>`
  }
  if (action === 'crowded')
    return `<div class="rushNote"><strong>${hint(paths + ' Paths in the way? Keep building.', crowdedDetail)}</strong></div>`
  if (action === 'blocked')
    return '<div class="rushNote"><strong>Run for space</strong><span>No room fits. Check what clears when you close the temple.</span></div>'
  if (layoutOf(state)) return ''
  if (action === 'full')
    return '<div class="rushNote"><strong>Keep your farm</strong><span>Skip the bosses. Check what clears after a normal run.</span></div>'
  return ''
}
function buildTime(board, preview) {
  if (state.custom) {
    const turns = layoutTurns(board, state)
    if (!turns) return ''
    const detail = 'Based on how many layout tiles stayed connected after recent runs. Cards and losses can change the pace.'
    return hint(`About ${turns} more ${turns === 1 ? 'turn' : 'turns'} to finish your layout`, detail)
  }
  const estimate = snakeEstimate(board, state, preview)
  if (!estimate) return ''
  const { status, low, high, remaining } = estimate
  if (status === 'complete') return 'Snake complete'
  if (status === 'missing') return 'Mark the Architect to estimate turns.'
  if (status === 'blocked') return 'No turn estimate until the route opens.'
  if (status !== 'building') return ''
  const detail = `${remaining} more ${remaining === 1 ? 'placement' : 'placements'} on the chain to the Architect. Based on simulated runs. A side chain can reach him sooner. Draws and losses can delay you.`
  return hint(`Estimated turns to finish the Snake · ${low}–${high}`, detail)
}

function timeNote(board, preview) {
  const text = buildTime(board, preview)
  return text ? `<div class="rushNote">${text}</div>` : ''
}

function chainHint(board, inventory = state.inventory) {
  if (state.rush || state.smithies) return ''
  const target = layoutOf(state)
  const step = target ? layoutGuide(board, target) : snakeGuide(board, { ...state, inventory })
  const time = buildTime(board)
  if (!step && !time) return ''
  const title = step ? `<strong>${hint(step.label, step.detail)}</strong>` : ''
  return `<div class="rushNote">${title}${time ? '<span>' + time + '</span>' : ''}</div>`
}
function planningHint() {
  if (state.rush) return '<div id="rushPreview"></div>'
  if (royalAtRisk(state.board) || beginRun(state.board, state).step === 'atziri') return rushNote(state.board)
  const recovery = recoveryHint()
  return recovery ? recovery + timeNote(state.board) : chainHint(state.board)
}
function fightsArchitect(board) {
  const { step } = beginRun(board, state)
  if (step === 'update' || skipFight(board, state, step)) return false
  return step === 'architect' || architectToo(board)
}
const architectToo = (board) =>
  !state.consoleUsed &&
  meetsArchitect(board) &&
  !skipFight(board, { ...state, run: { atziri: true } }, 'architect')
const lockedDetail =
  'The Architect and Royal Access open once you complete half of the temple’s rooms. Paths don’t count, and you can’t reach rooms behind those doors.'
function routeStatus(route, board) {
  if (route.stage === 'missing') return 'Mark the Architect or Royal Access'
  if (!route.tiles.length) return 'Route blocked · Check the layout'
  const target = route.stage === 'atziri' ? 'Atziri' : 'Architect'
  if (route.ready && doorsNeed(board)) return target + ' · Door locked'
  if (route.detour) return target + ' · Detour needed'
  return (
    target +
    ' · ' +
    (route.ready ? 'Route open' : route.gaps.length + (route.gaps.length === 1 ? ' gap' : ' gaps'))
  )
}
function keepAccess(label) {
  return hint(
    label,
    'Royal Access can disappear after one run. You need E1 connected and half of the temple’s rooms complete to use it, so connect it only when you can do both.',
  )
}
function rushAction(route, board) {
  if (route.stage === 'missing') return 'Mark the Architect from your Temple Console.'
  if (!route.tiles.length) return 'Route blocked. Tap Edit to check your layout against the game.'
  if (route.detour) return 'No single card closes this gap. Build around it.'
  const at = coord(route.target)
  const others = companions(board).along.map((i) => ' and ' + rooms[board[i].id].name + ' at ' + coord(i)).join('')
  if (route.stage === 'architect')
    return route.ready
      ? 'Defeat the Architect at ' + at + '. Select a card on his console and paste a screenshot.'
      : 'Connect the Architect at ' + at + ' in a level 75+ temple.'
  if (!route.ready) {
    const reached = reachable(board).has(atziriDoor)
    const need = doorsNeed(board, reached ? 1 : 2)
    const missing = need > 1 ? 'more rooms' : 'a room'
    if (reached)
      return need
        ? keepAccess('E1 connected. Place ' + missing + ' before you connect Royal Access at ' + at + '.')
        : 'E1 connected. Royal Access at ' + at + (others ? others + ' are next.' : ' is next.')
    if (route.target === atziriDoor) return 'Connect Royal Access at E1' + others + '.'
    return keepAccess(
      'Don’t connect Royal Access at ' + at + ' until you can reach E1' + others + (need ? ' and have ' + missing + '.' : '.'),
    )
  }
  return (
    'Complete the ritual at ' +
    at +
    (route.target === atziriDoor ? '. Defeat Atziri.' : '. Enter at E1 and defeat Atziri.') +
    (architectToo(board) ? ' Then take the Architect at ' + coord(architect(board)) + ' too.' : '')
  )
}
const forestDetail =
  'Do it before you open the temple. Forest is connected, so the whole temple counts as a Forest area, and that option finds 60% more Lineage Supports there. Nobody knows yet if it reaches her vault.'
function forestNote(board) {
  if (![...reachable(board)].some((i) => board[i].id === 'Forest')) return ''
  return `<strong>${hint('Pick Lineage Supports in Forest Mastery on your Atlas.', forestDetail)}</strong>`
}
function rushNote(board) {
  if (royalAtRisk(board)) {
    const risk = atlasRules(state).retention
      ? 'Atziri’s door is cut off. Even with Royal Prerogative, Royal Access has only a 15% chance to stay.'
      : 'Atziri’s door is cut off. You could lose Royal Access without getting to fight her.'
    const record = canRecordExposedRun(state) ? button('exposedRun', 'Already ran?', 'small') : ''
    return `<div class="rushNote danger" role="alert"><strong>Don’t open the temple yet.</strong> ${hint('Connect Atziri’s door at E1 first.', risk)} ${record}</div>`
  }
  const route = bossRoute(board)
  if (route.stage === 'atziri' && route.ready && skipFight(board, state, 'atziri')) return skipAtziri(board)
  const need = route.ready ? doorsNeed(board) : 0
  if (need) {
    const missing = need > 1 ? 'more rooms' : 'a room'
    if (route.stage === 'architect')
      return `<div class="rushNote"><strong>Connect ${missing} to open the Architect’s door.</strong> ${hint('He stays locked this run.', lockedDetail)}</div>`
    return `<div class="rushNote danger" role="alert"><strong>Connect ${missing} before you open the temple.</strong> ${hint('Royal Access will stay locked, and you could lose it.', lockedDetail)}</div>`
  }
  const text = rushAction(route, board)
  if (rushPreview()?.route.ready && !route.ready) {
    const target = route.stage === 'atziri' ? 'Atziri' : 'the Architect'
    return `<div class="rushNote ready"><strong>${text}</strong><strong>Reach ${target} this turn.</strong></div>`
  }
  if (state.rush && state.phase === 'review' && route.gaps.length === 1 && state.hand?.some((c) => c?.id === 'synth')) {
    const [gap] = route.gaps
    const guard = adj[gap].find((i) => board[i]?.id === 'garrison' && board[i].t > 1)
    if (guard !== undefined)
      return `<div class="rushNote"><strong>${text}</strong><span>A Synthflesh Lab at ${coord(gap)} can’t convert the Garrison at ${coord(guard)}. Only tier I Garrisons can convert.</span></div>`
  }
  const vault = route.stage === 'atziri' && route.ready
  return `<div class="rushNote">${vault ? forestNote(board) : ''}<strong>${text}</strong>${vault ? '<span>Use Atziri’s Medallion to open her vault.</span>' : ''}</div>`
}
function rushDone() {
  if (!state.rushed || !state.rush) return ''
  const detail =
    'Rush only builds a road, so your temple stays small. The other strategies use that road and fill your temple with rooms. Stay in Rush if you want to kill her again.'
  return `<div class="rushNote switchNow"><strong>${hint('Atziri is down. Time to switch your strategy.', detail)}</strong>
    <div class="chips">${button('farm', glyph('vault') + ' Full Temple', 'small')}${button('smithies', glyph('smithy') + ' Smithies', 'small')}${button('rushAgain', 'Rush again', 'small')}</div></div>`
}
function bossView() {
  const { route, board } = plan
  return `<h2>${routeStatus(route, board)}</h2>${rushNote(board)}
    <p>Teal marks the route. ${route.gaps.length ? 'Dashed tiles need future cards.' : ''}</p>
    ${button('view:plan', 'Back to this turn', 'primary')}`
}

function clearingFor(board) {
  if (advice?.clearing && board === (state.run ? state.board : plan?.board)) return advice.clearing
  return clearAdvice(state, board)
}

function renderSummary(board, active) {
  const mods = displayedTotals(board, active, atlasRules(state))
  const smithies = strategy() === 'smithies'
  const order = smithies ? ['chestRarity', 'golemEffect', 'rareChests', ...priorities] : priorities
  const keys = [...new Set([...order, ...Object.keys(mods)])]
  const visible = keys.filter((k) => mods[k]).slice(0, 6)
  const stats = visible.length || state.rush ? visible : keys.slice(0, 6)
  const { count } = forecast(board, active)
  const { clear, reason } = clearingFor(board)
  const size = count + (count === 1 ? ' room' : ' rooms')
  const forges = smithies ? [...active].map((i) => board[i]).filter((c) => c.id === 'smithy') : []
  const progress = smithies
    ? `${forges.length} ${forges.length === 1 ? 'Smithy' : 'Smithies'} · ${forges.filter((c) => c.t === 4).length} tier IV`
    : hint((clear ? 'Farming' : 'Building') + ' · ' + size, reason)
  const cells = stats
    .map((k) => `<div><dt>${labels[k]}</dt><dd>${mods[k] ? percent(mods[k]) : '0%'}</dd></div>`)
    .join('')
  const projected = state.phase === 'review' && view !== 'current' && plan
  const heading =
    state.encounter?.review || adjustment
      ? 'After changes'
      : projected
        ? view === 'after'
          ? 'Estimated bonuses'
          : view === 'goal' && goal
            ? goalTitle()
            : 'After this turn'
        : 'Current bonuses'
  const more = Object.keys(mods).filter((k) => mods[k]).length - visible.length
  const route = state.rush && !state.run ? bossRoute(board) : null
  const target = layoutOf(state)
  const layout = target && layoutStatus(view === 'goal' && plan ? plan.board : board, target)
  const finish = rushPreview()
  const steps = finish?.moves.filter((m) => !m.side && !m.spare).length
  const status =
    finish?.route.ready && !route.ready
      ? (route.stage === 'atziri' ? 'Atziri' : 'Architect') +
        ' · ' +
        steps +
        (steps === 1 ? ' placement' : ' placements')
      : route && routeStatus(route, board)
  const title = hint(heading, 'The three highest tiers of each room type count in full, the fourth copy counts half, the fifth a quarter and so on.')
  const bonuses = `<div class="row"><h3>${title}</h3>${more > 0 ? button('stats', '+' + more + ' more', 'small') : ''}</div>
    <dl class="bonuses">${cells}</dl>`
  update(
    $('.summary'),
    (stats.length ? bonuses : '') +
      (state.rush && state.run
        ? ''
        : view === 'after'
          ? '<p class="estimateNote">Estimate only · Random losses may vary.</p>'
          : route
            ? `<div class="rushSummary">${glyph(route.stage === 'atziri' ? 'atziri' : 'architect')}<strong>${status}</strong></div>`
            : layout
            ? `<div class="layoutProgress"><span>Layout</span><progress max="${layout.total}" value="${layout.done}" aria-label="Layout progress"></progress><strong>${layout.done}/${layout.total}</strong></div>`
            : `<div class="growth"><span>${progress}</span><strong>${smithies ? size : growthText(state.farm)}</strong></div>`),
  )
}

function growthText(farm) {
  const { n, gain, lost } = pace(farm)
  const change = Math.round((gain - lost) * 10) / 10
  return n < 3 ? '' : (change < 0 ? '−' : '+') + Math.abs(change).toFixed(1) + ' per run'
}
function setup() {
  const afterRun = state.turn > 1
  const moving = brush?.id === 'architect'
  let hint = state.rush
    ? 'Match your level 75+ temple. Mark the Architect. Add Royal Access only if it’s already there.'
    : 'Tap a tile to set its room and tier. Pick a brush to place the same room several times.<span class="desktop"> Right-click to remove a tile.</span>'
  if (afterRun) hint = 'Erase lost tiles. Tap a room to change its tier, replace it or turn it into a Path.'
  if (moving) hint = 'Tap an empty tile for the Architect. The old chamber will clear automatically.'
  const label = architect(state.board) >= 0 ? 'Move Architect' : 'Place Architect'
  const action = button(
    'brush:architect',
    glyph('architect') + (moving ? ' Cancel move' : ' ' + label),
    'small example',
    `aria-pressed="${moving}"`,
  )
  return `<h2>${afterRun ? 'Update your temple' : 'Match your temple'}</h2>
  <p>${hint}</p>
  ${!state.atlasReady && !afterRun ? button('guide', icon('guide') + ' Set your Temple Atlas progress', 'atlas-tip') : ''}
  <div class="row setupTools">${action}${afterRun ? '' : button('demo', icon('example') + ' Try example', 'small example')}</div>
  <div class="bar"><strong class="desktop">${brush ? (brush.id === 'erase' ? 'Eraser' : rooms[brush.id].name) : 'Room brushes'}</strong>
    ${button('palette', brush && brush.id !== 'erase' ? glyph(brush.id, brush.mask) + rooms[brush.id].name : icon('plus') + ' Pick brush', 'mobile small')}
    ${brush && brush.id !== 'erase' ? tierRow(brush, 'tier') : ''}
    ${button('erase', icon('erase') + ' Erase', 'small ' + (brush?.id === 'erase' ? 'active' : ''))}</div>
  <div class="desktop">${picker(
    ids.filter((id) => id !== 'architect'),
    'brush',
    brush?.id,
  )}</div>
  <div class="cta">${button('lock', icon('lock') + ' Lock layout', 'primary')}</div>`
}
function chips(items, action, keyOf, picture, label, description = label) {
  const groups = new Map()
  items.forEach((item, i) => {
    const key = keyOf(item)
    groups.set(key, { item, i, count: (groups.get(key)?.count ?? 0) + 1 })
  })
  return [...groups.values()]
    .map(({ item, i, count }) => {
      const qty = count > 1 ? ' ×' + count : ''
      const title = description(item)
      return button(
        action + ':' + i,
        picture(item) +
          '<span class="chipName">' +
          label(item) +
          '</span>' +
          (qty ? `<b>${qty}</b>` : '') +
          icon('close'),
        'chip',
        `aria-label="Remove ${title}${count > 1 ? ', one of ' + count : ''}" title="${title}${qty}"`,
      )
    })
    .join('')
}
function inventory() {
  const active = state.waystones.active
  const track =
    active || state.inventory.includes('waystone')
      ? button(
          'waystones',
          medal('waystone') + ' Waystone mods · ' + active + '/8 ' + icon('edit'),
          'small tracker',
        )
      : ''
  return `<div class="row"><strong>Medallions <small>${state.inventory.length} / 6</small></strong>${button('medals', icon('medal') + ' Add Medallion...', 'small')}</div>
    <div class="chips">${chips(state.inventory, 'removeMed', (k) => k, medal, titleOf) || '<span>Add only the medallions you have in game.</span>'}</div>${track}`
}
function encounterButtons() {
  const boss = canUseConsole(state) ? architect(state.board) : -1
  if (!reachable(state.board).has(boss)) return ''
  return `<div class="triggers">${button('trigger:console', glyph('architect') + ' Architect defeated · ' + coord(boss), 'small')}</div>`
}

function currentRewards() {
  return planEncounter(state)
}

function rewardLabel(card, index) {
  const { cards } = state.encounter
  const matches = cards.filter((c) => c.id === card.id)
  const copy = matches.length > 1 ? ' #' + (matches.indexOf(cards[index]) + 1) : ''
  return rooms[card.id].name + copy
}

const savedUntil = (saved) => (saved === true ? 'Saved for later' : saved && `Saved until ${saved}% chest rarity`)

function rewardRow(m, n) {
  if (!m.optional) return placement(m, n, m.card, savedUntil(m.saved))
  return button(
    'toggleReward:' + m.index,
    `<span class="srOnly">Remove </span><b>${n + 1}</b>${glyph(m.card.id)}<span>${rewardLabel(m.card, m.index)}</span><strong>${coord(m.i)}</strong>${icon('close')}`,
    'move chosen',
  )
}

function optionalReward({ card, index, i, replaces }) {
  const label = rewardLabel(card, index)
  const detail = [
    card.id === 'uniques' && 'Only for a valuable unique',
    card.id === 'access' && 'Only if you plan to fight Atziri',
    card.id === 'reward' && lacksRarity(state.board) && `Not worth it below ${rarityLimit()}% chest rarity`,
    replaces && 'Replaces ' + rooms[replaces].name,
  ]
    .filter(Boolean)
    .join(' · ')
  return button(
    'toggleReward:' + index,
    `<span class="srOnly">Add </span>${icon('plus')}${glyph(card.id)}<span>${label}${detail ? '<small>' + detail + '</small>' : ''}</span><strong>${coord(i)}</strong>`,
    'move optionalReward',
  )
}

function rewardInstructions() {
  const { moves, board, optional } = plan
  const access = moves.some((m) => m.card.id === 'access')
  const remaining = state.encounter.tiles.length - moves.length
  const slots = remaining ? remaining + (remaining === 1 ? ' open slot' : ' open slots') : 'Swap'
  const placed = moves.length
    ? '<h3 class="order">Place in this order</h3>' + moves.map(rewardRow).join('')
    : '<p>Leave ' + (remaining === 1 ? 'this slot' : 'these slots') + ' empty.</p>'
  const warning = plan.noSafeSlot
    ? '<p class="warning">Skip Royal Access. None of these tiles are safe for it.</p>'
    : access && !reachable(board).has(atziriDoor)
      ? '<p>' + keepAccess('Don’t connect Royal Access until you can reach E1.') + '</p>'
      : ''
  const choices = optional.length
    ? `<h3 class="order">${hint(moves.length ? 'Skip the rest' : 'Skip these', 'Want one anyway? Tap it to add it. The tile suggestions update after each choice.')} · ${slots}</h3>` +
      optional.map(optionalReward).join('')
    : ''
  return placed + warning + choices
}

function specialPanel() {
  const e = state.encounter
  const header = `<div class="row"><h2>Xipocado’s Console</h2>${button('exitEvent', 'Cancel', 'small')}</div>`
  if (e.review) {
    const finish = endsTurnAtConsole(state)
    const confirm = finish ? 'Finish turn' : plan.moves.length ? 'Done in game' : 'Skip rewards'
    const warning =
      finish && (state.hand.length || state.redraw)
        ? '<p class="warning">Finishing this turn clears your current hand.</p>'
        : ''
    return (
      header +
      rewardInstructions() +
      warning +
      `<div class="cta pair">${button('reviseEvent', 'Edit tiles', 'secondary')}${button('applyEvent', confirm, 'primary')}</div>`
    )
  }
  const cards = e.cards
    .map((c, n) =>
      button(
        'dropEvent:' + n,
        glyph(c.id) + rooms[c.id].name + icon('close'),
        'chip',
        `aria-label="Remove ${rooms[c.id].name}"`,
      ),
    )
    .join('')
  const slots = e.tiles
    .map((i) => button('cell:' + i, coord(i) + icon('close'), 'chip', `aria-label="Unmark ${coord(i)}"`))
    .join('')
  const areas = { Present: 'Before Doryani', 'Below 75': 'Below 75', '75+': 'Level 75+' }
  const settings = `<div class="switch">${Object.entries(areas)
    .map(([area, label]) =>
      button('area:' + area, label, area === e.area ? 'active' : '', `aria-pressed="${area === e.area}"`),
    )
    .join('')}</div>
    ${e.area !== 'Present' ? button('biomes', (e.secrets ? '✓ ' : '+ ') + 'Secrets of the Ancients', 'small', `aria-pressed="${e.secrets}"`) : ''}`
  const area = state.run
    ? `<details class="areaOptions"><summary>${areas[e.area]}${e.secrets && e.area !== 'Present' ? ' · Secrets of the Ancients' : ''}</summary>${settings}</details>`
    : settings
  const choices = `${area}
    <div class="row"><strong>Offered cards <small>${e.cards.length}</small></strong>${button('capture', icon('camera') + ' Paste screenshot', 'small')}</div>
    ${picker(pool(state.board, e), 'special')}
    <div class="chips">${cards || 'Paste a screenshot with a card selected, or enter every card yourself.'}</div>`
  const needsTiles = e.cards.length > 0 && !e.tiles.length
  const marked = `<div class="row"><strong>${hint('Highlighted tiles', 'Mark each tile the console highlights. The same tiles work for every card.')} <small>${e.tiles.length}</small></strong>${needsTiles ? '' : button('markSlots', icon('edit') + ' Mark tiles', 'small')}</div>`
  return (
    header +
    choices +
    marked +
    `<div class="chips">${slots || 'Mark each highlighted tile once.'}</div>` +
    `<div class="cta">${
      needsTiles
        ? button('markSlots', icon('edit') + ' Mark the lit tiles', 'primary')
        : button('solveEvent', icon('spark') + ' Solve rewards', 'primary', e.cards.length && e.tiles.length ? '' : 'disabled')
    }</div>` +
    (state.run ? button('skipRewards', 'Skip rewards', 'small finish') : '')
  )
}

function updateEncounter(patch) {
  change({ encounter: { ...state.encounter, ...patch } })
}
function markTile(i) {
  const { tiles } = state.encounter
  if (!canMark(state.board, i)) return notify('Choose an empty highlighted tile.')
  updateEncounter({ tiles: tiles.includes(i) ? tiles.filter((j) => j !== i) : [...tiles, i] })
}

function eventAction(a, x, i) {
  const e = state.encounter
  const { cards } = e
  switch (a) {
    case 'area':
    case 'biomes': {
      const settings = a === 'area' ? { area: x } : { secrets: !e.secrets }
      const ids = pool(state.board, { ...e, ...settings })
      return updateEncounter({ ...settings, cards: cards.filter((c) => ids.includes(c.id)) })
    }
    case 'special':
      if (x === 'access' && cards.some((c) => c.id === x))
        return notify('Only one Royal Access Chamber fits.')
      if (cards.length >= 12) return notify('Remove a card before adding more.')
      if (pool(state.board, e).includes(x)) updateEncounter({ cards: [...cards, { id: x }] })
      return
    case 'dropEvent':
      return updateEncounter({ cards: cards.filter((_, n) => n !== i) })
    case 'markSlots':
      $('.map').scrollIntoView({ block: 'start' })
      return notify('Tap the tiles on the board that the game lights up.')
    case 'toggleReward': {
      const chosen = plan.moves.filter((m) => m.optional).map((m) => m.index)
      if (chosen.includes(i)) return updateEncounter({ picks: chosen.filter((n) => n !== i) })
      if (plan.optional.some((m) => m.index === i)) return updateEncounter({ picks: [...chosen, i] })
      return
    }
    case 'solveEvent':
    case 'reviseEvent':
      modal.close()
      updateEncounter({ review: a === 'solveEvent', picks: [] })
      return reveal(a === 'solveEvent' ? '.map' : '.controls')
    case 'applyEvent':
    case 'skipRewards':
      change(applyEncounter(state, a === 'skipRewards' ? state.board : plan.board))
      return reveal('.map')
    case 'exitEvent':
      return change({ encounter: null })
  }
}

const secondFree = 'Two bosses in one run cost no more rooms than one.'
function skipAtziri(board = state.board) {
  const both = architectToo(board)
  const detail =
    'Killing Atziri can cost you extra rooms. Royal Access usually disappears even if you skip the fight.' +
    (both ? ' If you do fight her, take the Architect too. ' + secondFree : '')
  return `<div class="rushNote"><strong>${hint(both ? 'Skip both bosses' : 'Skip Atziri', detail)}</strong></div>`
}
function secondBoss(atziri, skip) {
  const advice = atziri
    ? hint('Take Atziri too', secondFree)
    : skip
      ? hint('Leave the Architect alive', 'Your temple is built around the place where he stands. If you defeat him, he moves.')
      : hint('Take the Architect too', secondFree + ' His console has more rewards for your temple.')
  return `<div class="rushNote"><strong>${advice}</strong></div>`
}
function architectAdvice(board) {
  if (state.rush || beginRun(board, state).step !== 'architect') return ''
  const skip = skipFight(board, state, 'architect')
  if (doorsNeed(board))
    return `<div class="rushNote"><strong>${hint('The Architect’s door is locked', lockedDetail + ' Connect more in front of him to fight.')} · ${coord(architect(board))}</strong></div>`
  const detail = skip
    ? 'The fight costs about three times as many rooms as a normal run. Vaults cost nothing extra.'
    : layoutOf(state)
      ? 'His door opens once half of the rooms are done. He has to move for your layout. Expect extra room losses when the temple closes.'
      : 'His door opens once half of the rooms are done. Defeat him for new reward cards. Expect extra room losses when the temple closes.'
  const label = skip ? 'Skip the Architect' : 'Fight the Architect'
  const after = skip ? '' : '<span>Then select a card on his console and paste a screenshot.</span>'
  return `<div class="rushNote"><strong>${hint(label, detail)} · ${coord(architect(board))}</strong>${after}</div>`
}
function bossPanel() {
  const atziri = state.run.step === 'atziri'
  const boss = atziri ? 'Atziri' : 'Architect'
  const skip = skipFight(state.board, state, state.run.step)
  const second = atziri ? state.run.architectDefeated : state.run.atziri
  const defeated = atziri ? 'defeated' : 'trigger:console'
  const room = atziri ? state.board.findIndex((c) => c?.id === 'access') : architect(state.board)
  return `<div class="runBoss">${glyph(state.run.step)}<div><h2>${atziri ? 'Atziri' : 'The Architect'}</h2>
    <span>${atziri ? 'Ritual · ' + coord(room) + ' → Atziri · E1' : 'Chamber · ' + coord(room)}</span></div></div>
    ${visitRooms(state.board, visiting)}
    ${state.rush ? '' : preserve(state.board)}
    ${second ? secondBoss(atziri, skip) : state.rush ? rushNote(state.board) : atziri ? (skip ? skipAtziri() : '') : architectAdvice(state.board)}
    <div class="cta">${button(skip ? 'skipBoss' : defeated, icon('check') + (skip ? ' Skipped the fight' : ' ' + boss + ' defeated'), 'primary')}</div>
    ${button(skip ? defeated : 'skipBoss', skip ? boss + ' defeated' : 'Skipped the fight', 'small finish')}
    ${atziri && architectToo(state.board) ? button('trigger:console', glyph('architect') + ' Architect defeated · ' + coord(architect(state.board)), 'small') : ''}`
}
function tierChange(i, before, after) {
  return `<div class="lossRow">${glyph(after.id)}<span>${rooms[after.id].name} · ${coord(i)}</span><strong>${roman[before.t]} → ${roman[after.t]}</strong></div>`
}
function changeRow(i) {
  const before = adjustment.original[i]
  const after = adjustment.board[i]
  const c = before ?? after
  if (c.id === 'architect' && state.run.architectDefeated) return ''
  if (before?.id === after?.id && before.t !== after.t && !Object.hasOwn(state.run.edits, i))
    return tierChange(i, before, after)
  const status = !after
    ? 'Removed'
    : !before
      ? 'Added'
      : after.id === 'path'
        ? after.converted
          ? c.id === 'path'
            ? 'Rebuilt'
            : 'Converted'
          : 'Path'
        : name(after)
  return button(
    'restoreTile:' + i,
    `${glyph(c.id, c.mask)}<span>${rooms[c.id].name} · ${coord(i)}</span><strong>${status}</strong>${icon('undo')}<span class="srOnly">Undo change</span>`,
    'lossRow correction',
    `title="Undo change at ${coord(i)}"`,
  )
}
function updatePanel() {
  const { changes, needsArchitect, spies, board } = adjustment
  const rows = changes.map(changeRow).join('')
  const edited = Object.keys(state.run.edits).length > 0
  const survivingSpies = spies.length
    ? [...reachable(state.board)].filter((i) => board[i]?.id === 'spymaster')
    : []
  const boss = architect(state.board)
  const moved = architect(board)
  const prompt = {
    move: 'Paste your next screenshot, or tap the Architect’s current tile, even if he stayed put.',
    remove: 'Paste your next screenshot, or tap the rooms you lost. Tap a red × to restore one that survived.',
    path: 'Tap a tile and match its exits.',
    change: 'Tap a tile to change its room or tier.',
  }
  const alternateBoss =
    !state.consoleUsed && reachable(state.board).has(boss) && state.board.some((c) => c?.id === 'access')
  return `<h2>${state.run.atziri ? 'After Atziri' : 'Update your temple'}</h2>
    <p>${state.run.atziri && activeTool() === 'remove' ? 'Paste your next screenshot, or match your temple by hand. Check for lost rooms and new Paths.' : prompt[activeTool()]}</p>
    ${state.run.architectDefeated && !needsArchitect ? button('runTool:move', glyph('architect') + '<span>Architect</span><strong>' + (moved === boss ? 'Stayed at ' + coord(boss) : coord(boss) + ' → ' + coord(moved)) + '</strong>', 'use') : ''}
    ${rows ? `<h3 class="order">${edited ? 'Check changes' : 'Likely changes'}</h3>${rows}` : ''}
    ${survivingSpies.length ? `<h3 class="order">Check Spymaster tiers</h3><div class="chips">${survivingSpies.map((i) => button('editSpy:' + i, glyph('spymaster') + coord(i) + ' · ' + roman[board[i].t] + icon('edit'), 'chip')).join('')}</div>` : ''}
    ${alternateBoss ? button('trigger:console', glyph('architect') + ' Architect defeated · ' + coord(boss), 'small') : ''}
    <div class="cta">${needsArchitect && activeTool() !== 'move' ? button('runTool:move', glyph('architect') + ' Place Architect', 'primary') : button(changes.length ? 'saveRun' : 'unchanged', icon('check') + (changes.length ? ' Matches my temple' : ' Nothing changed'), 'primary', needsArchitect ? 'disabled' : '')}</div>
    ${!state.run.architectDefeated && changes.length && !edited ? button('unchanged', 'Nothing changed', 'small finish') : ''}`
}
function renderHand(hand) {
  const redrawing = state.redraw > state.hand.length
  const label = redrawing
    ? hint(
        'Room cards',
        'Choose Solve now if you drew fewer. If you drew more, select Cards to add the rest.',
      )
    : 'Room cards'
  const cards = chips(
    state.hand,
    'remove',
    name,
    (c) => glyph(c.id, c.mask),
    (c) => rooms[c.id].name,
    name,
  )
  const red = state.sacrifice
    ? button(
        'dropSacrifice',
        glyph('sacrificial') + '<span class="chipName">Sacrifice Room</span>' + icon('close'),
        'chip redCard',
        'aria-label="Remove Sacrifice Room" title="Sacrifice Room"',
      )
    : ''
  const held = state.hand.length + Number(state.sacrifice)
  update(
    hand,
    `<div class="row"><strong>${label} <small>${held}${redrawing ? ' / ' + state.redraw : ''}</small></strong>${held ? button('clear', 'Clear cards', 'small') : ''}</div>
    <div class="chips">${cards + red || (redrawing ? '<span>Solves after ' + state.redraw + (state.redraw === 1 ? ' card.' : ' cards.') + '</span>' : '<span>Paste a screenshot, or tap a card for each copy you drew.</span>')}</div>`,
  )
  for (const choice of document.querySelectorAll('.picker [data-act^="offer:"]')) {
    const id = choice.dataset.act.split(':')[1]
    const count = id === 'sacrificial' ? Number(state.sacrifice) : state.hand.filter((c) => c.id === id).length
    const badge = choice.querySelector('b')
    if (count === Number(badge?.textContent ?? 0)) continue
    if (count) {
      const amount = badge || document.createElement('b')
      amount.textContent = count
      if (!badge) choice.prepend(amount)
    } else badge.remove()
    choice.title = rooms[id].description + (count ? ' Right-click to remove one.' : '')
  }
  const solve = $('.controls [data-act="solve"]')
  if (solve)
    solve.disabled =
      !state.redraw &&
      !state.sacrifice &&
      !state.hand.length &&
      !state.inventory.length &&
      !(state.rush && bossRoute(state.board).ready)
}
function cardChoices() {
  const cards = ids.filter((id) => offered.includes(id))
  if (!state.board.some((c) => c?.id === 'sacrifice')) return cards
  const red = chamber(state.board) < 0 ? [] : ['sacrificial']
  return cards.flatMap((id) => (id === 'sacrifice' ? red : [id]))
}
function planning() {
  if (state.encounter || state.run) {
    const panel = state.encounter ? specialPanel() : adjustment ? updatePanel() : bossPanel()
    return (
      (adjustment && visiting ? shortRun(state.board, visiting) : '') +
      panel +
      (state.run ? wishList() + discardRows('discard') : '') +
      button('medals', icon('medal') + ' Medallions · ' + state.inventory.length + '/6', 'small tracker')
    )
  }
  const route = state.rush ? bossRoute(state.board) : null
  const redrawing = state.redraw > state.hand.length
  const label = redrawing ? ' Solve now' : state.rush ? ' Solve rush' : ' Solve turn'
  const solveButton =
    state.rush && !route.tiles.length
      ? button('edit', icon('edit') + ' Edit layout', 'primary')
      : button('solve', icon('spark') + label, 'primary')
  return `<h2>${redrawing ? 'Enter replacement cards' : 'Plan turn ' + state.turn}</h2>
    ${redrawing ? '' : rushDone() + planningHint()}
    ${encounterButtons()}
    <div id="hand"></div>
    ${redrawing ? '' : inventory()}
    ${picker(cardChoices(), 'offer')}
    <div class="cta pair">${redrawing ? button('medals', icon('medal') + ' Medallions', 'secondary') : ''}${solveButton}</div>`
}
function delta(before, after) {
  const rules = atlasRules(state)
  const old = displayedTotals(before, undefined, rules),
    now = displayedTotals(after, undefined, rules)
  return Object.keys(labels)
    .filter((k) => Math.abs((now[k] || 0) - (old[k] || 0)) > 0.049)
    .map(
      (k) =>
        `<div class="row"><span>${labels[k]}</span><b class="${(now[k] || 0) < (old[k] || 0) ? 'warning' : ''}">${percent((now[k] || 0) - (old[k] || 0))}</b></div>`,
    )
    .join('')
}
function outsideLayout(i, card) {
  const target = state.phase === 'review' && view === 'plan' ? layoutOf(state) : null
  return !!target && !isMatch(target[i], card)
}
function placement(m, n, card, note) {
  const exits = ['NE', 'SE', 'SW', 'NW'].filter((_, bit) => card.mask & (1 << bit))
  const extra = !m.side && outsideLayout(m.i, card)
  const hint = [
    card.source ? 'Use Uromoti first' : card.id === 'path' ? exits.join(' · ') : '',
    m.spare ? 'Only to sacrifice it' : extra ? (card.id === 'path' ? 'Temporary' : 'Spare room') : '',
    note,
  ]
    .filter(Boolean)
    .join(' · ')
  return button(
    m.spare ? 'cut' : 'inspect:' + m.i,
    `<b>${n + 1}</b>${glyph(card.id, card.mask)}<span>${rooms[card.id].name}${hint ? '<small>' + hint + '</small>' : ''}</span><strong>${coord(m.i)}</strong>`,
    'move',
  )
}

const canRefuse = () => (state.phase === 'review' && view === 'plan' && plan ? unsureMoves(state, plan) : [])
function refusals(uncertain) {
  const tiles = uncertain.map((i) => button('refused:' + i, coord(i), 'chip', `aria-label="${coord(i)} won’t fit in game"`))
  if (!tiles.length) return ''
  const detail =
    'When a run hits a road tile you still need, the game rebuilds it. It still connects, but takes no new Paths. Tap the spot that didn’t work for a new plan.'
  return `<div class="refusals">${hint('Won’t fit in game?', detail)}${tiles.join('')}</div>`
}

const cutAt = (i) => state.phase === 'review' && view === 'plan' && plan?.sacrifice?.i === i
function chamberUpgrade() {
  const altar = chamber(plan.board)
  const tier = plan.board[altar].t
  const paid = plan.spend.some(({ n, i }) => i === altar && state.inventory[n] === 'upgrade')
  const before = state.board[altar]?.t ?? 1
  return tier - Number(paid) > before ? tier - Number(paid) : null
}

function sacrificeRow() {
  if (plan.sacrifice) {
    const { i, card } = plan.sacrifice
    const action = 'Sacrifice this ' + rooms[card.id].name
    const tier = chamberUpgrade()
    const result = tier ? ' · Chamber ' + roman[tier - 1] + ' → ' + roman[tier] : ''
    return button(
      'cut',
      `${glyph('sacrificial')}<span>${action}<small>Sacrifice Room card${result}</small></span><strong>${coord(i)}</strong>`,
      'use sacrifice',
    )
  }
  if (!state.sacrifice && !holdsCard(state, plan.board)) return ''
  const [advice, detail] = plan.reroll
    ? ['Keep this card for now', 'Reroll first. Your next plan tells you what to do with it.']
    : [
        'Leave this card unused',
        'The solver found no useful sacrifice. Unused cards expire when you open the temple.',
      ]
  return `<div class="use sacrifice">${glyph('sacrificial')}<span>${hint(advice, detail)}<small>Sacrifice Room card</small></span></div>`
}
function showCut() {
  const { i, card } = plan.sacrifice
  const old = state.board.find((c) => c?.id === 'sacrifice')
  const t = chamberUpgrade()
  const before = plan.moves.filter((m) => !m.after).length
  const detail = [
    old ? '' : 'You get the red card as soon as you place the Sacrificial Chamber.',
    before ? `Use the red card after step ${before}.` : '',
    'This tile disappears' + (t ? ` and your Sacrificial Chamber goes to tier ${roman[t]}.` : '.'),
    'Select the red card and check that ' + coord(i) + ' lights up. Leave the Chamber itself in place.',
  ]
  dialog(
    coord(i) + ' · ' + rooms[card.id].name,
    `<div class="room-info">${glyph('sacrificial')}<p>${detail.filter(Boolean).join(' ')}</p></div>
    ${button('unoffered:' + i, 'Not offered in game', 'secondary')}${button('close', 'Done', 'primary')}`,
  )
}

function savedMedallions(items) {
  const reasons = {
    waystone: plan.reroll ? 'Wait for the new cards' : 'Use it when a modifier runs out',
    upgrade: state.rush
      ? 'No help in Rush'
      : plan.reroll
        ? 'Wait for the new cards'
        : 'No further bonus upgrade',
    lock: plan.reroll
      ? 'Wait for the new cards'
      : state.rush
        ? 'Save for the end of your road'
        : 'Save for a valuable room',
    reroll: state.skipReroll
      ? 'Skipped this draw'
      : plan.reroll
        ? 'Check the next draw'
        : !plan.skipped.length
          ? 'No cards left'
          : plan.route?.ready
            ? 'Boss route open'
            : 'Wait for a better reroll',
    add: plan.route ? 'No shorter route' : layoutOf(state) ? 'Save for your layout' : 'Save for your temple',
    extra: 'Save for an Architect fight',
    reward: 'Save for a restricted room',
  }
  return [...new Set(items)].map((k) => {
    const copies = items.filter((item) => item === k).length
    return `<strong>${titleOf(k)}${copies > 1 ? ' ×' + copies : ''}</strong> · ${reasons[k.split(':')[0]]}`
  })
}

function waystoneRow(added) {
  if (!added) return ''
  const { active } = state.waystones
  const use =
    medal('waystone') +
    `<span>Use Zantipi${added > 1 ? ' ×' + added : ''}</span><strong>${active} → ${active + added}</strong>`
  return `<div class="use waystone">${button('waystones', use)}${button('tooHard', 'Too hard?', 'small')}</div>`
}

const focusTurn = () => $('.use.spare, [data-act="confirm"]')?.focus({ preventScroll: true })

function roomActions(actions) {
  return actions
    .map(({ item, i }) => {
      const extra = item === 'extra'
      const action = extra ? 'Estazunti · Architect' : 'Hayoxi · ' + rooms[plan.board[i].id].name
      const hint = extra ? 'Use before opening the temple' : 'Reroll before opening the temple'
      return button(
        extra ? 'inspect:' + i : 'applyRoom:' + i,
        medal(item) + `<span>${action}<small>${hint}</small></span><strong>${coord(i)}</strong>`,
        extra ? 'use roomAction' : 'use roomAction reroll',
      )
    })
    .join('')
}

function wishList() {
  const chips = (advice?.wishes ?? []).map(({ item, reason, except }) => {
    const others = except?.map((id) => rooms[id].name).join(' or ')
    const label = item === 'add' ? 'Uromoti · any ' + (others ? 'but ' + others : 'room') : titleOf(item)
    return `<button type="button" class="instructionHint wish" aria-description="${reason}">${medal(item)}<span>${label}</span></button>`
  })
  if (!chips.length) return ''
  const title = hint('Look for', 'Best first. Medallions drop once you’ve defeated the Architect for the first time.')
  return `<h3 class="order">${title}</h3><div class="chips">${chips.join('')}</div>`
}

function discardRows(action) {
  const groups = new Map()
  for (const m of advice?.discards ?? []) groups.set(m.item, [...(groups.get(m.item) ?? []), m])
  return [...groups]
    .map(([item, copies]) => {
      const { n, reason } = copies.at(-1)
      const amount = copies.length > 1 ? ' ×' + copies.length : ''
      return button(
        action + ':' + n,
        medal(item) + `<span>Discard ${titleOf(item)}${amount}<small>${reason}</small></span>`,
        'use spare',
      )
    })
    .join('')
}

function turnDetails(saved) {
  const changes = delta(state.board, plan.board)
  const conversions = plan.board.flatMap((c, i) => {
    if (!c) return []
    const move = plan.moves.findLast((m) => m.i === i)
    const original = move ? plan.cards[move.index] : state.board[i]
    return c.id !== original.id || c.t !== original.t
      ? [`<div class="row"><span>${coord(i)}</span><b>${name(c)}</b></div>`]
      : []
  })
  const reason = plan.noPlacement
    ? 'No placement found. Check the Path exits.'
    : {
        reconnect: 'Reconnects isolated tiles.',
        bonus: 'Adds a bonus without a loop.',
        space: 'This Path opens space for another room.',
      }[plan.extension]
  const unused = plan.skipped.map((i) => name(state.hand[i]))
  const rows = [
    [plan.reroll ? 'Cards to reroll' : 'Unused cards', unused],
    ['Saved medallions', saved],
  ]
    .filter(([, items]) => items.length)
    .map(
      ([title, items]) =>
        `<h4>${title}</h4><ul>${items.map((item) => '<li>' + item + '</li>').join('')}</ul>`,
    )
    .join('')
  if (!reason && !rows && !changes && !conversions.length) return ''
  return `<details class="turn-details"><summary>Turn details</summary>
    ${reason ? '<p>' + reason + '</p>' : ''}
    ${changes ? '<h4>Estimated change</h4>' + changes : ''}
    ${conversions.length ? '<h4>Room changes</h4>' + conversions.join('') : ''}
    ${rows}</details>`
}

const vaultNames = { reward: 'Kishara’s Vault', gems: 'Vault of Reverence' }
const rarityLimit = () => vaultLimit({ ...atlasRules(state), layout: layoutOf(state) })
const lacksRarity = (board) => chestRarity(board, atlasRules(state)) < rarityLimit()

function whySaved(board, { id, wanted }) {
  if (id !== 'reward' || wanted || !lacksRarity(board)) return savedUntil(true) + '.'
  return `${savedUntil(rarityLimit())}. Your temple has ${chestRarity(board, atlasRules(state))}% now.`
}

function lootRow(board, indices, title, detail) {
  if (!indices.length) return ''
  const chips = indices
    .map((i) => {
      const { id, t } = board[i]
      const label = id === 'smithy' ? (t === 3 ? 'Infuser' : 'Infusers + boss') : (vaultNames[id] ?? rooms[id].name)
      return button('inspect:' + i, glyph(id) + label + ' · ' + coord(i), 'chip')
    })
    .join('')
  return `<h3 class="order">${hint(title, detail)}</h3><div class="chips">${chips}</div>`
}

function shortRun(board, { boss, rooms: list }) {
  if (!list.length)
    return boss || state.run
      ? ''
      : '<p class="skip"><strong>Nothing worth running</strong><br>Go in, leave and close the temple. Your next cards come either way.</p>'
  const chips = list.map(({ i, reason, small }, n) => {
    const step = state.run ? n + 1 + ' ' : ''
    const label = rooms[board[i].id].name + ' · ' + coord(i)
    return `<button type="button" class="instructionHint wish" aria-label="${step + label}" aria-description="${reason}">${step && `<b>${n + 1}</b>`}${glyph(board[i].id)}<span>${small ? coord(i) : label}</span></button>`
  })
  const door = boss === 'atziri' ? 'Royal Access opens' : 'His door opens'
  const title = boss
    ? hint(
        'Run these to reach ' + (boss === 'atziri' ? 'Atziri' : 'the Architect'),
        door + ' once you complete half of the temple’s rooms. These are enough.',
      )
    : hint(
        'Worth running',
        `In walking order. ${clearingFor(board).reason} Your next cards come either way.`,
      )
  return `<h3 class="order">${title}</h3><div class="chips">${chips.join('')}</div>`
}

const behindAccess = (board, { behind }) =>
  lootRow(board, behind, 'Loot behind Royal Access', 'Do it after the ritual, before you fight Atziri. These rooms usually disappear when you leave, even unopened.')

function visitRooms(board, short) {
  const { loot, beyond } = lootRooms(state, board)
  const labs = [...reachable(board)].filter((i) => sealedLab(board[i]))
  const crossing = labs.filter((i) => short?.rooms.some((room) => room.i === i))
  const warning = crossing.length
    ? 'The doors can lock on this route. Using or taking the Soul Core Infuser can turn the Lab into a Path.'
    : 'Skip the Lab. Its doors can lock, and using or taking the Soul Core Infuser can turn it into a Path.'
  const full = !short && !state.run?.atziri && !state.run?.architectDefeated && clearingFor(board)
  const detail = loot.some((i) => board[i].id === 'smithy')
    ? 'Take Vaal Infusers from forges to sell. Kill tier IV Smithy bosses for extras. Loot vaults before a temple boss.'
    : 'Loot these before the boss. Connected reward rooms usually disappear when you leave, even unopened.'
  return (
    (labs.length ? `<p class="skip"><strong>Alchemy Lab · ${(crossing.length ? crossing : labs).map(coord).join(' · ')}</strong><br>${warning}</p>` : '') +
    (full?.clear
      ? `<p class="skip"><strong>${labs.length ? 'Clear what you can reach without the Lab' : 'Clear every room'}</strong><br>${full.reason}</p>`
      : '') +
    (short ? shortRun(board, short) + behindAccess(board, short) : lootRow(board, loot, 'Loot this run', detail)) +
    lootRow(
      board,
      beyond,
      'Behind the Architect',
      'If the exit stays shut, you’ll have to kill the Architect to reach these rooms. That risks extra losses.',
    )
  )
}

function preserve(board, spare = []) {
  const active = reachable(board)
  const groups = new Map()
  for (const i of active) {
    const name = device(board[i])
    if (!name || sealedLab(board[i]) || board[i].locked || spare.some((m) => m.i === i)) continue
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(coord(i))
  }
  if (!groups.size) return ''
  const rows = [...groups]
    .map(([name, coords]) => {
      const action =
        name === 'central vault'
          ? hint(
              'Leave the central vault closed',
              'Loot the side chests. Opening the central vault costs you the room. You can still lose it at random.',
            )
          : hint(
              'Don’t use the ' + name,
              'Clear the room, but leave the device alone. Using it costs you the room. Random losses still apply.',
            )
      return `<div>${action}<strong>${coords.join(' · ')}</strong></div>`
    })
    .join('')
  return `<section class="preserve"><h3>Preserve these rooms</h3>${rows}</section>`
}

function afterView() {
  const { board, changes, spies, avoid, used, retention } = projection
  const restrictedLoss = changes.some((i) => restricted.includes(plan.board[i].id))
  const rows = changes
    .map((i) => {
      const c = plan.board[i]
      const effect =
        c.id === 'architect'
          ? 'Moves'
          : board[i]
            ? 'Becomes a Path'
            : spies.includes(i) || (retention && restricted.includes(c.id))
              ? 'At risk'
              : 'Lost'
      return `<div class="lossRow">${glyph(c.id)}<span>${rooms[c.id].name} · ${coord(i)}</span><strong>${effect}</strong></div>`
    })
    .join('')
  const tiers = board
    .map((c, i) => {
      const old = plan.board[i]
      return c && c.id === old?.id && c.t !== old.t ? tierChange(i, old, c) : ''
    })
    .join('')
  const warnings = [
    'Every run can remove other rooms at random. Boss kills increase losses.',
    spies.length
      ? 'You may lose one Spymaster to upgrade another. After the run, check ' +
        spies.map(coord).join(', ') +
        '.'
      : '',
    restrictedLoss && retention
      ? 'Royal Prerogative gives each restricted room a 15% chance to survive.'
      : '',
  ].filter(Boolean)
  const devices = avoid
    .filter((i) => !plan.board[i].locked)
    .map((i) =>
      button(
        'used:' + i,
        `${glyph(plan.board[i].id)}<span>${plan.board[i].id === 'vault' ? 'Central vault' : device(plan.board[i])} · ${coord(i)}</span><strong>${used.includes(i) ? 'Used' : 'Skipped'}</strong>`,
        'lossRow',
        `aria-pressed="${used.includes(i)}"`,
      ),
    )
    .join('')
  return `<h2>After run</h2><p>Check the result in game before your next turn.</p>
    ${rows || (!spies.length ? '<p>No forced room losses.</p>' : '')}${tiers}
    ${warnings.map((line) => '<p>' + line + '</p>').join('')}
    ${devices ? '<h3 class="order">Preview device use</h3>' + devices : ''}
    <div class="cta">${button('view:plan', icon('back') + ' This turn', 'primary')}</div>`
}

function rerollRow() {
  const icons = plan.skipped
    .map((i) => {
      const card = state.hand[i]
      return `<span role="img" title="${name(card)}" aria-label="${name(card)}">${glyph(card.id, card.mask)}</span>`
    })
    .join('')
  const count = plan.skipped.length
  return `<div class="use reroll">${medal('reroll')}<span>${hint('Reroll ' + count + (count === 1 ? ' card' : ' cards'), 'Place any numbered cards first. Then use Puhuarte to reroll the rest, including Paths.')} · Puhuarte</span><div class="rerollCards">${icons}</div></div>`
}

function review() {
  if (!plan)
    return `<h2>Turn ${state.turn} plan</h2><p role="status">Comparing placements and medallions…</p>${button('back', icon('back') + ' Cards', 'secondary')}`
  if (view === 'after') return afterView()
  if (state.rush && !plan.route.tiles.length)
    return rushNote(state.board) + button('edit', 'Edit layout', 'primary')
  if (state.rush && view === 'goal') return bossView()
  if (view === 'goal' && !goal) return '<p role="status">Finding a route from this turn’s placements…</p>'
  if (view === 'goal' && layoutOf(state))
    return `<h2>Your layout</h2><p>What you’re building toward.</p>${timeNote(plan.board)}${button('stats', icon('stats') + ' Projected modifiers', 'small')}
    <div class="cta pair">${button('editLayout', icon('edit') + ' Edit layout', 'secondary')}${button('view:plan', 'Back to this turn', 'primary')}</div>`
  if (view === 'goal')
    return `<h2>Future route</h2><p>Preview only. These moves depend on which rooms survive and which cards you draw.</p>${timeNote(plan.board, goal)}${button('stats', icon('stats') + ' Projected modifiers', 'small')}
  ${
    goal.steps
      .slice(0, 6)
      .map((m, i) => placement(m, i, m.card))
      .join('') || '<p>No more placements for this route.</p>'
  }
  ${
    goal.steps.length > 6
      ? `<details><summary>Show ${goal.steps.length - 6} later placements</summary>${goal.steps
          .slice(6)
          .map((m, i) => placement(m, i + 6, m.card))
          .join('')}</details>`
      : ''
  }${button('view:plan', 'Back to this turn', 'primary')}`
  if (view === 'current')
    return `<h2>Current layout</h2><p>Before this turn.</p>${timeNote(state.board)}${button('view:plan', 'Show this turn', 'primary')}`
  const uncertain = canRefuse()
  const hasMoves = plan.moves.length > 0 || !!plan.sacrifice
  const sideTitle = hint(
    'Place these to take the losses',
    'Loose ends go first when the temple closes. ' +
      (state.rush
        ? 'With rooms beside it, your road stays.'
        : 'With these around, the rooms you want stay longer.'),
  )
  const placements = (after) =>
    plan.moves.flatMap((m, i) => {
      if (!!m.after !== after) return []
      const prior = plan.moves[i - 1]
      const start = !prior || !!prior.after !== after || !!prior.side !== !!m.side
      const title = m.side ? sideTitle : after ? 'After the sacrifice' : 'Place in this order'
      const header = start && !m.spare ? `<h3 class="order">${title}</h3>` : ''
      const check = state.rush && uncertain.includes(m.i) ? 'Check for green first' : ''
      return [header + placement(m, i, plan.cards[m.index], check)]
    }).join('')
  const spend = plan.spend
    .filter(({ n }) => !state.inventory[n].startsWith('add:'))
    .map(({ n, i }) => {
      const item = state.inventory[n]
      if (item === 'upgrade') {
        const room = plan.board[i]
        const action = 'Upgrade ' + rooms[room.id].name
        return button(
          'inspect:' + i,
          `${medal(item)}<span>${action}</span> <span class="tiers">${upgradeTiers(room)}</span> <strong>${coord(i)}</strong> <span class="srOnly">with ${titleOf(item)}</span>`,
          'use upgrade',
          `title="Use ${titleOf(item)} at ${coord(i)}"`,
        )
      }
      return button(
        'inspect:' + i,
        `${medal(item)}<span>Protect · ${titleOf(item)}</span><strong>${coord(i)}</strong>`,
        'use',
      )
    })
    .join('')
  const { left, inventory: keep, added } = medallionUse(state, plan)
  const unsafe = royalAtRisk(plan.board)
  const reroll = plan.reroll
  if (unsafe && !reroll)
    return (
      rushNote(plan.board) +
      '<div class="cta pair">' +
      button('back', icon('back') + ' Cards', 'secondary') +
      button('edit', 'Edit layout', 'primary') +
      '</div>'
    )
  const shut = plan.route?.stage === 'atziri' && plan.route.ready && doorsNeed(plan.board) > 0
  const begun = state.turnStart !== null
  const skip = !hasMoves && !begun && !reroll && !shut && (state.hand.length || state.rush)
  const keepRooms = state.rush || reroll ? '' : preserve(plan.board, plan.moves.filter((m) => m.side))
  const visit = reroll ? '' : visitRooms(plan.board, advice.rooms && advice)
  const looking = wishList()
  const actions = roomMedallions(state, plan)
  const medals = waystoneRow(added) + roomActions(actions) + discardRows('spare')
  const spoken = new Set([...actions, ...advice.discards].map(({ n }) => n))
  const saved = left.filter(({ n }) => !spoken.has(n)).map(({ item }) => item)
  const boss = !!plan.route || (plan.board.some((c) => c?.id === 'access') && bossRoute(plan.board).ready)
  const architect = !boss && !reroll && architectAdvice(plan.board)
  const strategic =
    unsafe || (boss && !reroll)
      ? rushNote(plan.board)
      : reroll
        ? ''
        : architect
          ? architect + timeNote(plan.board)
          : chainHint(plan.board, keep) || recoveryHint()
  const over = begun && !hasMoves && !spend && !medals && !reroll && !skip && !shut
  return `<h2>Turn ${state.turn}</h2>${reroll ? '' : rushDone()}
    <div class="actions" aria-live="polite">${placements(false)}
    ${refusals(uncertain)}
    ${sacrificeRow()}
    ${placements(true)}
    ${spend}
    ${medals}
    ${over ? `<p class="skip"><strong>Run the temple</strong><br>Everything’s in place.${state.hand.length ? ' The cards you have left expire.' : ''}</p>` : ''}
    ${skip ? '<p class="skip"><strong>Skip this hand</strong><br>Hold Ctrl and click Run Temple in game. On controller, accept the prompt.</p>' : ''}
    ${visit}
    ${looking}
    ${keepRooms}
    ${!reroll && projection.spies.length ? button('view:after', icon('info') + ' Spymaster at risk · ' + projection.spies.map(coord).join(', '), 'small warning spyNotice') : ''}
    ${strategic}
    ${reroll ? rerollRow() : ''}
    ${!hasMoves && !spend && !medals && !reroll && !skip && !over && !keepRooms && !visit && !strategic ? '<p class="skip">No changes needed.</p>' : ''}
    </div>${turnDetails(savedMedallions(saved))}
    <div class="cta pair">${button('back', icon('back') + ' Cards', 'secondary')}${reroll ? button('reroll', 'Rerolled in game', 'primary reroll') : button('confirm', icon('check') + ' Done in game', 'primary')}</div>
    ${reroll && !unsafe ? button('skipReroll', 'Skip reroll', 'small finish') : ''}`
}
$('#nav').innerHTML =
  button(
    'capture',
    icon('camera') + '<span>Paste screenshot</span>',
    'navbtn',
    'aria-label="Paste screenshot" title="Paste screenshot"',
  ) +
  button(
    'build',
    icon('layout') + '<span>Build a Layout</span>',
    'navbtn',
    'aria-label="Build a Layout" title="Build a Layout"',
  ) +
  button('guide', icon('guide') + '<span>Quick guide</span>', 'navbtn', 'aria-label="Quick guide"') +
  tool('menu', 'menu', 'Temple menu') +
  button('leaveBuild', icon('back') + 'Back<span>to solver</span>', 'navbtn leave', 'aria-label="Back to solver"')
const frame = (board, summary) => `<div class="board-column"><section class="map panel" aria-label="${board}">
    <div class="maphead"></div>
    <div class="viewport"><div class="board">
      <div class="grid">
        <div class="axis cols" aria-hidden="true">${[...'ABCDEFGHI'].map((x) => '<span>' + x + '</span>').join('')}</div>
        <div class="axis rows" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => '<span>' + (i + 1) + '</span>').join('')}</div>
        <div class="chamber" role="img" aria-label="Atziri’s Chamber" title="Atziri’s Chamber">${glyph('atziri')}</div>
        <div class="foyer"><span>Entrance</span></div>
      </div>
    </div></div>
    <div class="mapfoot"></div>
  </section><section class="panel summary" aria-label="${summary}"></section></div><section class="panel controls"></section>`
app.innerHTML = frame('Temple board', 'Temple progress')
function render() {
  clearTimeout(previewTimer)
  if (running && running.snapshot !== state) cancelCalculation()
  const focus = document.activeElement
  const scroll = $('.controls .picker')?.scrollTop || 0
  adjustment = state.run?.step === 'update' && !state.encounter ? runLayout(state) : null
  advice = currentAdvice()
  visiting = roomsThisRun()
  const guided = state.encounter || state.run
  app.classList.toggle('guided', !!guided)
  app.classList.toggle('reviewing', state.phase === 'review')
  if (state.encounter?.review && !plan) plan = currentRewards()
  if (state.phase === 'review' && !plan && !needsLayout()) calculate('plan')
  if (
    state.phase === 'plan' &&
    state.rush &&
    !guided &&
    !plan &&
    (state.hand.length || state.inventory.some((k) => k.startsWith('add:')))
  ) {
    previewTimer = setTimeout(() => calculate('plan'), 150)
  }
  if (!state.rush && plan && view === 'goal' && !goal) calculate('goal')
  renderBoard()
  const box = $('.viewport')
  if (box.classList.contains('enlarged') !== enlarged) {
    box.classList.toggle('enlarged', enlarged)
    if (enlarged)
      box.scrollTo((box.scrollWidth - box.clientWidth) / 2, (box.scrollHeight - box.clientHeight) / 2)
  }
  update(
    $('.controls'),
    `${guided ? '' : steps()}<div class="content">${guided ? '' : modeSwitch()}${heardRow()}${(!guided && needsLayout() ? layoutPanel : { setup, plan: planning, review }[state.phase])()}</div>`,
  )
  const hand = $('#hand')
  if (hand) renderHand(hand)
  const note = $('#rushPreview')
  if (note) update(note, rushNote(state.board))
  refreshHint()
  const status = $('#save')
  status.classList.toggle('unsaved', storageError)
  status.textContent = storageError ? 'Could not save. Keep this tab open.' : 'Saved on this device'
  if (scroll && $('.controls .picker')) $('.controls .picker').scrollTop = scroll
  if (focus?.dataset.act && !focus.isConnected)
    document.querySelector(`[data-act="${focus.dataset.act}"]`)?.focus({ preventScroll: true })
}
let dialogOpener
modal.addEventListener('close', () => {
  if (modal.open || !dialogOpener) return
  if (document.activeElement !== document.body && !modal.contains(document.activeElement)) return
  document.querySelector(`[data-act="${dialogOpener}"]`)?.focus({ preventScroll: true })
})
function dialog(title, html) {
  const focus = document.activeElement
  if (!modal.open) dialogOpener = focus.dataset.act
  const selector = modal.contains(focus) && focus.dataset.act ? `[data-act="${focus.dataset.act}"]` : null
  const index = selector ? [...modal.querySelectorAll(selector)].indexOf(focus) : -1
  const scroll = modal.scrollTop
  modal.innerHTML = `<div class="row"><h2 id="dialogtitle">${title}</h2>${tool('close', 'close', 'Close')}</div>${html}<div role="alert" id="error"></div>`
  if (!modal.open) {
    modal.showModal()
    modal.scrollTop = 0
    return
  }
  const match = selector && modal.querySelectorAll(selector)[index]
  const next = match?.disabled ? match.closest('.medrow')?.querySelector('.addmed:enabled') : match
  const target = next || modal.querySelector('button')
  modal.scrollTop = next ? scroll : 0
  target.focus({ preventScroll: true })
}
const atConsole = () =>
  !!state.encounter ||
  (canUseConsole(state) &&
    (state.run?.step === 'architect' || (state.run?.step === 'atziri' && meetsArchitect(state.board))))
let heard = null
function heardRow() {
  if (heard?.state !== state) return ''
  return `<p class="heard" role="status">${icon('camera')}<span>${heard.note}</span>${heard.undo ? button('undo', 'Undo', 'small') : ''}</p>`
}
// A folder the screenshot hotkey saves to. While it is followed, each new picture there is read like a paste.
let following = null
function showFollowing() {
  const nav = document.querySelector('#nav [data-act="capture"]')
  nav.classList.toggle('following', !!following)
  nav.title = following ? 'Paste screenshot · Following a folder' : 'Paste screenshot'
}
async function followFolder() {
  if (following) {
    following.stop()
    following = null
    showFollowing()
    if (modal.querySelector('.capture')) capture()
    return notify('Stopped following the folder.')
  }
  let dir
  try {
    dir = await showDirectoryPicker({ id: 'temple-screenshots', mode: 'read' })
  } catch {
    return
  }
  try {
    const { follow } = await import('./follow-folder.mjs')
    const watch = await follow(dir, (file) => capture(file), {
      onStop() {
        following = null
        showFollowing()
        notify('Can’t read the folder any more. Choose it again to keep following.')
      },
    })
    following?.stop()
    following = { name: dir.name, ...watch }
  } catch {
    return notify('Couldn’t read that folder. Try another one.')
  }
  showFollowing()
  if (modal.querySelector('.capture')) modal.close()
  notify('Following your folder. New screenshots are read as they appear.')
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) following?.look()
})
let captureRequest = 0
async function capture(file) {
  if (app.hidden) return notify('Go back to the solver, then paste again.')
  const request = ++captureRequest
  try {
    const { openCapture } = await import('./capture.mjs')
    if (request !== captureRequest || app.hidden) return
    if (!file && modal.open && !modal.querySelector('.capture')) return
    openCapture({
      now: () => ({ state, plan }),
      file,
      atConsole: atConsole(),
      modal,
      dialog,
      titleOf,
      roman,
      notify,
      folder: typeof showDirectoryPicker === 'function' ? { name: following?.name, toggle: followFolder } : null,
      apply(next, { note, alert, plan: rest }) {
        brush = null
        enlarged = false
        const undo = next !== state
        if (undo) change(next, rest)
        heard = note ? { state, note, undo } : null
        render()
        reveal(next.phase === 'review' || next.encounter?.review ? '.map' : '.controls')
        if (alert) notify(alert)
      },
    })
  } catch {
    notify('Couldn’t open the screenshot tool. Reload and try again.')
  }
}
document.addEventListener('paste', (event) => {
  const field = (modal.open ? modal : app).querySelector('#layoutCode')
  if (event.target !== field && event.target.closest('input, textarea, [contenteditable]')) return
  const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
  if (file) return capture(file)
  if (!field || app.hidden) return
  event.preventDefault()
  readLayout(event.clipboardData?.getData('text') ?? '')
})
document.addEventListener('dragover', (event) => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
})
document.addEventListener('drop', (event) => {
  const [file] = event.dataTransfer?.files ?? []
  if (!file) return
  event.preventDefault()
  capture(file)
})
document.addEventListener('input', (event) => {
  if (event.target.id === 'layoutCode') readLayout(event.target.value)
})
async function pasteLayout() {
  const field = $('#layoutCode')
  const text = await navigator.clipboard.readText().catch(() => null)
  if (!field.isConnected) return
  if (text !== null) return readLayout(text)
  $('#layoutError').textContent = 'Paste the code into the box.'
  field.focus()
}
async function readLayout(text) {
  const field = $('#layoutCode')
  if (field.value !== text) field.value = text
  const shown = field.value
  let result = {}
  if (text.trim())
    try {
      const { decodeLayout } = await import('./blueprint.mjs')
      result = decodeLayout(text)
    } catch {
      result.error = 'Couldn’t check that code. Reload and try again.'
    }
  if (!field.isConnected || field.value !== shown) return
  if (result.cells) return followLayout(result.cells)
  $('#layoutError').textContent = result.error ?? ''
}
function followLayout(cells) {
  modal.close()
  const layout = encodeLayout(cells)
  if ((state.encounter || state.run) && strategy() !== 'custom') {
    change({ layout })
    return notify('Layout saved. Choose Custom after this run.')
  }
  change({ custom: true, layout, rush: false, smithies: false, skipReroll: false })
  const count = roomsIn(cells).length
  notify('Following your layout · ' + count + (count === 1 ? ' room' : ' rooms'))
}

const building = () => location.hash === '#build'
let builder
let returnTo = 0
async function openBuilder(code) {
  if (!building()) {
    returnTo = scrollY
    history.pushState({ build: true }, '', '#build')
  }
  await showBuilder()
  if (code) builder?.load(code)
}
function leaveBuilder() {
  if (history.state?.build) return history.back()
  history.replaceState(null, '', location.pathname + location.search)
  showBuilder()
}
async function showBuilder() {
  if (building() && !builder)
    try {
      const { createBuilder } = await import('./builder.mjs')
      builder ??= createBuilder({
        root: $('#builder'),
        modal,
        dialog,
        notify,
        update,
        percent,
        frame,
        palette: ids.filter((id) => id === 'architect' || offered.includes(id)),
        rules: () => atlasRules(state),
        use(cells) {
          returnTo = 0
          followLayout(cells)
          leaveBuilder()
        },
      })
    } catch {
      notify('Couldn’t open the builder. Reload and try again.')
      return leaveBuilder()
    }
  const open = building()
  app.hidden = open
  if ($('#builder').hidden !== open) return
  modal.close()
  $('#builder').hidden = !open
  document.body.classList.toggle('building', open)
  scrollTo(0, open ? 0 : returnTo)
  if (open) builder.show()
  if (navigator.userActivation?.hasBeenActive)
    $(open ? '#builder .picker .active' : '[data-act="build"]').focus({ preventScroll: true })
}
addEventListener('popstate', showBuilder)
function assign(i, c) {
  const current = preview()
  if (c?.id === 'access' || c?.id === 'sacrifice') {
    const old = current.findIndex((t) => t?.id === c.id)
    if (old !== -1 && old !== i) return notify(rooms[c.id].name + ' already at ' + coord(old))
  }
  if (i === 76 && !(c?.id === 'path' && c.mask & 4)) return notify('E9 needs a Path with a southwest exit.')
  if (c?.id === 'architect') brush = null
  modal.close()
  if (adjustment) {
    if (c?.id === 'architect') runTool = null
    if (c === adjustment.original[i]) return change({ run: restoreRunTile(state, i) })
    return change({ run: amendRun(state.run, current, i, c) })
  }
  change({ board: editTile(current, i, c, atlasRules(state).cap) })
}
function adjustTile(i) {
  const { board, original, changes } = adjustment
  editing = i
  switch (activeTool()) {
    case 'move':
      if (board[i]) return notify('Choose an empty tile.')
      return assign(i, tile('architect'))
    case 'path':
      return choosePath('oriented', board[i]?.id === 'path' ? board[i] : null)
    case 'change':
      return board[i] ? inspect(i) : act('replace')
    case 'remove':
      if (i === 76) return inspect(i)
      if (changes.includes(i) && !board[i]) return assign(i, original[i])
      if (board[i]) return assign(i, null)
      return
  }
}
function editablePath(i) {
  const card = (adjustment?.board ?? state.board)[i]
  return i !== 76 && !state.encounter && card?.id === 'path' ? card : null
}
function pathSource(i) {
  const card = editablePath(i)
  if (!card) return ''
  const converted = !!card.converted
  return `<p>When a run hits a road tile you still need, the game rebuilds it. It still connects, but takes no new Paths.</p>${button(
    'pathSource:' + i,
    'Rebuilt after a run<span></span>',
    'rushSwitch medProgress',
    `role="switch" aria-checked="${converted}"`,
  )}`
}

function choosePath(action, current) {
  const entrance = action === 'oriented' && editing === 76
  const connected = current ? linked(preview(), editing).map(coord).join(', ') : ''
  const options = paths
    .filter((m) => !entrance || m & 4)
    .map((m) => {
      const selected = m === current?.mask
      return button(
        action + ':' + m,
        glyph('path', m),
        selected ? 'active' : '',
        `aria-label="${pathName(m)}" title="${pathName(m)}" aria-pressed="${selected}"`,
      )
    })
    .join('')
  dialog(
    current ? coord(editing) + ' · Path' : 'Match the Path exits',
    `<p>${entrance ? 'Keep the southwest exit open for the entrance.' : 'Match the diagonal exits shown on your card.'}</p><div class="pathlist">${options}</div>${connected ? `<p>Connected to ${connected}.</p>` : ''}${current ? pathSource(editing) + editControls(current) : ''}`,
  )
}
function inspect(i) {
  const b = preview(),
    c = b[i]
  if (!c && cutAt(i)) return showCut()
  if (!c) {
    const next = state.encounter || state.run ? null : layoutOf(state)?.[i]
    notify(next ? coord(i) + ' · ' + rooms[next].name + ' in your layout' : 'Empty tile ' + coord(i))
    return
  }
  if (!locked() && c.id === 'path') return choosePath('oriented', c)
  const placed = plan?.moves?.some((m) => m.i === i) && outsideLayout(i, c)
  const reason = !placed
    ? ''
    : c.id === 'path'
      ? '<p>This Path isn’t part of your layout. It helps you reach new tiles or takes a loss for your rooms.</p>'
      : '<p>This room isn’t part of your layout. Spare rooms take some of the losses.</p>'
  const refusal = canRefuse().includes(i) ? button('refused:' + i, 'Won’t fit in game', 'secondary') : ''
  if (c.id === 'path' && !state.encounter && !state.run) {
    return dialog(
      coord(i) + ' · Path',
      `<div class="room-info">${glyph(c.id, c.mask)}<p>${pathName(c.mask)}</p></div>${reason}${pathSource(i)}${refusal}${button('close', 'Done', 'primary')}`,
    )
  }
  const r = rooms[c.id]
  const neighbors = linked(b, i).map(coord)
  let status = neighbors.length ? 'Links · ' + neighbors.join(', ') : ''
  if (restricted.includes(c.id)) {
    if (!reachable(b).has(i)) status = waits(c) ? 'Saved for Atziri.' : whySaved(b, c)
    else if (!c.locked)
      status = 'This room is connected. You can lose it when you leave, even if you skip it.'
  }
  const bonus = Object.entries(r.tiers[c.t - 1])
    .map(([k, v]) => `<div class="row"><span>${labels[k]}</span><strong>${percent(v)}</strong></div>`)
    .join('')
  dialog(
    coord(i) + ' · ' + name(c),
    `<div class="room-info">${glyph(c.id, c.mask)}<p>${r.description}</p></div>${reason}${bonus}${status ? '<p>' + status + '</p>' : ''}${c.locked ? '<p>Protected for the next destabilisation.</p>' : ''}${upgradePending(i) ? '<p>Use Quipolatl · ' + upgradeTiers(c) + '</p>' + spentUpgrade(i) : c.upgraded ? '<p>Upgraded with Quipolatl.</p>' : ''}${takeAlong(i)}${device(c) ? '<p class="warning">Using the ' + device(c) + ' can cost you this room.</p>' : ''}${refusal}${!locked() ? editControls(c) : state.phase === 'plan' && !state.encounter && canUseConsole(state) && c.id === 'architect' ? button('trigger:console', reachable(state.board).has(i) ? 'Architect defeated' : 'Connect the Architect first', 'primary', reachable(state.board).has(i) ? '' : 'disabled') : ''}`,
  )
}
function takeAlong(i) {
  const c = state.board[i]
  if (!state.rush || state.run || state.encounter || !canTakeAlong(c) || reachable(state.board).has(i)) return ''
  const key = state.board.findIndex((room) => room?.id === 'access')
  const waitsBehind = c.along && key >= 0 && !reachable(state.board).has(key) && !companions(state.board).along.includes(i)
  const detail = waitsBehind
    ? 'The fight waits for two rooms at most, and two others are closer. This one comes along if your cards reach it, too.'
    : c.id === 'Forest'
      ? 'It comes along to Atziri when that costs you no extra run. Switch this on to always wait for it.'
      : 'Switch this on to run it together with Atziri. The road stays away from it until you can reach both, which can take a run longer.'
  return `<p>${detail}</p>${button(
    'along:' + i,
    'Take it along to Atziri<span></span>',
    'rushSwitch medProgress',
    `role="switch" aria-checked="${!!c.along}"`,
  )}`
}
function spentUpgrade(i) {
  const saved = state.board[i]
  if (state.run || state.encounter || saved?.id !== preview()[i].id || saved.t <= minimum(saved.id)) return ''
  return button('spentUpgrade:' + i, 'Already used Quipolatl here', 'secondary')
}
function editControls(c) {
  if (editing === 76) return ''
  return `${tierRow(c, 'level')}
    ${c.t > minimum(c.id) && !c.locked ? button('markUpgrade', (c.upgraded ? '✓ ' : '') + 'Already used Quipolatl here', 'small', `aria-pressed="${!!c.upgraded}"`) : ''}
    ${c.id === 'path' ? '' : button('convert', glyph('path') + ' Turn into a Path', 'small convert')}
    <div class="pair">${button('delete', 'Remove', 'secondary')}${button('replace', 'Replace', 'primary')}</div>`
}
function showWaystones(fromPicker) {
  const options = (key, label, first, last) => {
    const values = Array.from({ length: last - first + 1 }, (_, i) => i + first)
    return `<label>${label}<select name="${key}">${values.map((n) => `<option value="${n}" ${state.waystones[key] === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`
  }
  dialog(
    'Zantipi',
    `<p>Each copy adds a random Waystone modifier: harder monsters, more loot. The solver uses every copy you find, up to your limit.</p>
    <form id="waystones">
      ${options('active', 'Active modifiers', 0, mostModifiers)}
      ${options('limit', 'Limit', 0, mostModifiers)}
      ${options('remaining', 'Runs until one expires', 1, 10)}
      <p>Too hard? Lower the limit, and the solver tells you to discard what’s above it. Zero means never. The Architect and Atziri aren’t affected.</p>
      <p>Modifiers reroll each opening. You lose one every 10 runs. Match the count in game if needed.</p>
      <button class="primary" type="submit">Save</button>
    </form>`,
  )
  const form = $('#waystones')
  form.onsubmit = (e) => {
    e.preventDefault()
    const values = Array.from(new FormData(form), ([key, n]) => [key, Number(n)])
    change({ waystones: waystoneSettings(Object.fromEntries(values)) }, plan)
    if (fromPicker) return showMedals()
    modal.close()
    if (state.phase === 'review') focusTurn()
  }
}

function showMedals() {
  const maxTier = roman[atlasRules(state).cap]
  const progress =
    !state.atlasReady && state.inventory.includes('upgrade')
      ? button(
          'medProgress',
          'Transcendent Progress · Tier IV<span></span>',
          'rushSwitch medProgress',
          `role="switch" aria-checked="${state.progress}"`,
        )
      : ''
  dialog(
    'Medallions · ' + state.inventory.length + ' / 6',
    `${bagNote()}${Object.entries(
      medallions,
    )
      .map(([k, [label, help]]) => {
        const n = state.inventory.filter((x) => x.split(':')[0] === k).length
        const description = k === 'upgrade' ? help + ' · Max ' + maxTier : help
        return `<div class="medrow">${button('med:' + k, medal(k) + `<span>${label}<small>${description}</small></span>`, 'addmed', state.inventory.length >= 6 ? 'disabled' : '')}${tool('subtract:' + k, 'minus', 'Remove ' + label, !n)}<b>${n}</b>${tool('med:' + k, 'plus', 'Add ' + label, state.inventory.length >= 6)}</div>${k === 'upgrade' ? progress : ''}`
      })
      .join(
        '',
      )}${button('waystones:picker', 'Waystone mods · ' + state.waystones.active + '/8 ' + icon('edit'), 'small')}${button('close', 'Done', 'primary')}`,
  )
}
function addMed(k) {
  if (state.inventory.length >= 6) return
  change({ inventory: [...state.inventory, k] })
  showMedals()
}
function handAdd(c) {
  modal.close()
  if (c.id === 'sacrifice' && state.hand.some((card) => card.id === c.id))
    return notify('Only one Sacrificial Chamber fits.')
  if (state.hand.length >= 12) return notify('Remove a card before adding more.')
  const hand = [...state.hand, c]
  if (hand.length === state.redraw && (!state.rush || bossRoute(state.board).tiles.length)) {
    enlarged = false
    change({ hand, typed: true, phase: 'review', redraw: 0 })
    return reveal('.map')
  }
  change({ hand, typed: true })
}
function updateModifiers() {
  const list = $('#modifierList')
  if (state.phase === 'review' && view !== 'current' && (!plan || (view === 'goal' && !state.rush && !goal)))
    return update(list, '<p>Calculating modifiers…</p>')
  const sums = displayedTotals(preview(), undefined, atlasRules(state))
  const rows = Object.entries(sums)
    .map(([k, v]) => `<div class="row"><span>${labels[k]}</span><strong>${percent(v)}</strong></div>`)
    .join('')
  update(list, rows || '<p>Connect a room to see its effects here.</p>')
}
function showStats() {
  dialog(
    'Modifiers',
    `<p>Only connected rooms count.</p>${state.atlasReady ? '<p>Includes your Atlas bonuses for variety and for rooms connected on all four sides.</p>' : ''}<div id="modifierList" aria-live="polite"></div><p>Monster rarity and chest rarity apply to separate loot. Neither predicts Atziri’s gem odds.</p>`,
  )
  updateModifiers()
}
const vaultChoices = [
  ['Offerings', 'Vaal Unique'],
  ['Designs', 'Medallion'],
  ['Wealth', 'Temple Currency'],
  ['Heirlooms', '20% extra Atziri Unique'],
]
function showAtlas(choice = 3) {
  const route = [
    [576, 781],
    [517, 680],
    [517, 587],
    [633, 477],
    [633, 379],
    [722, 378],
    [722, 270],
  ]
  const extra = [
    [518, 179],
    [632, 179],
    [414, 270],
    [518, 270],
    [632, 270],
    [414, 379],
    [518, 379],
    [809, 379],
    [307, 476],
    [405, 477],
    [518, 477],
    [751, 477],
    [841, 477],
    [246, 587],
    [354, 587],
    [688, 587],
    [784, 587],
    [903, 587],
    [195, 680],
    [304, 680],
    [413, 680],
    [635, 680],
    [832, 680],
    [957, 680],
    [137, 781],
    [278, 781],
    [435, 781],
    [717, 781],
    [891, 781],
    [1015, 781],
  ]
  const rings = (points) => points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="31"/>`).join('')
  dialog(
    'Temple Atlas',
    `
   <div class="atlas" role="img" aria-label="From the start go up left, up, up right, up, right and up to Atziri’s Assets. Select option ${choice}, ${vaultChoices[choice - 1][0]}.">
    <img src="./assets/atlas.png" width="1138" height="991" alt="">
    <svg viewBox="0 0 1138 991" aria-hidden="true">
     <g fill="none" stroke="#f7c782" stroke-width="4" opacity=".72">${rings(extra)}</g>
     ${route
       .slice(1)
       .map(([x, y], i) => {
         const [a, b] = route[i]
         const distance = Math.hypot(x - a, y - b)
         const dx = (x - a) / distance,
           dy = (y - b) / distance
         const radius = i === route.length - 2 ? 55 : 31
         return `<line x1="${a + dx * 31}" y1="${b + dy * 31}" x2="${x - dx * radius}" y2="${y - dy * radius}" stroke="#86e6ce" stroke-width="9"/>`
       })
       .join('')}
     <g fill="#86e6ce33" stroke="#97ffe0" stroke-width="7">${rings(route.slice(0, -1))}</g>
     <circle cx="722" cy="270" r="55" fill="#13281f" stroke="#98ffe1" stroke-width="9"/>
     <text x="722" y="299" font-size="84" font-weight="bold" fill="#c4ffec" text-anchor="middle">${choice}</text>
    </svg>
    <b>36 / 36</b>
   </div>
   <h3>Atziri’s Assets</h3>
   <div class="vault-options">${vaultChoices.map(([label, reward], i) => button('vaultChoice:' + (i + 1), `<b>${i + 1}</b><span>${label}<small>${reward}</small></span>`, choice === i + 1 ? 'active' : '', `aria-pressed="${choice === i + 1}"`)).join('')}</div>
   <p><strong>Pick 3 for currency.</strong> Pick 2 if you need medallions while building. This choice affects Atziri’s Vault only.</p>
   <details><summary>Six points to the keystone</summary>
   <ol><li>Reduced Destabilisation</li><li>Training and Preparation</li><li>Reduced Destabilisation</li><li>Bloodrite Vestments</li><li>Reduced Destabilisation</li><li>Atziri’s Assets</li></ol></details>
   <details><summary>Full allocation in game</summary><img class="atlas-frame" src="./assets/atlas-full.webp" alt="Temple Atlas at 36 out of 36 with the reduced destabilisation tooltip open"></details>
   ${button('guide', icon('back') + ' Quick guide', 'secondary')}`,
  )
}
function bagNote() {
  const full = state.inventory.length === 6
  const rows = state.run ? discardRows('discard') : ''
  if (!full && !rows) return '<p>Add only the medallions you have in game.</p>'
  if (!state.run) return '<p>Your bag is full. Your turn shows what to use and what to discard.</p>'
  if (!rows) return '<p>Your bag is full, and everything in it is worth keeping.</p>'
  return `<p>${full ? 'Your bag is full. Discard these to pick up something better.' : 'These aren’t worth a slot.'}</p>${rows}`
}

function medallionGuide() {
  const tips = {
    add: 'Fills a gap in your temple. Spare ones go beside it and take the losses.',
    reroll: 'Place numbered rooms first. Reroll all orange cards, including Paths. Enter the new draw.',
    upgrade: 'Use one per blue tile. Tier IV needs Transcendent Progress. It doesn’t help in Rush.',
    lock: 'Protects a room or Path from its next destabilisation. Pick one without Quipolatl. Only the Architect and Atziri drop it.',
    extra: 'Goes on the Architect before you open the temple. Mark all highlighted slots after the fight.',
    reward: 'Rerolls a placed reward before you open the temple. Keep Royal Access.',
    waystone:
      'Use every copy, up to eight modifiers. If it gets too hard, tap <strong>Too hard?</strong> on your turn. You lose one modifier every 10 openings.',
  }
  return `<details class="medGuide"><summary>Which medallions should I keep?</summary>
    <p>Your turn decides. Use what it names, discard what it names and keep the rest. You can only hold six, so the weakest ones go before they block a better drop.</p>
    ${Object.entries(tips)
      .map(([key, tip]) => `<div>${medal(key)}<span><strong>${titleOf(key)}</strong> ${tip}</span></div>`)
      .join('')}
    <p>Use room medallions before opening. <strong>Done in game</strong> takes everything off your list that the turn used or discarded. Check Turn details for saved copies.</p>
  </details>`
}

function showSettings() {
  const atlas = state.atlasReady
    ? 'All 36 Temple Atlas points are marked in Quick guide.'
    : 'Aim for <strong>all 36 Temple Atlas points</strong> as you build. Take reduced destabilisation first to keep more rooms.'
  const snake = button(
    'snake',
    glyph('armoury') + ' Snake strategy<span></span>',
    'rushSwitch snakeSwitch',
    `role="switch" aria-checked="${state.snake}" aria-describedby="snakeDetail"`,
  )
  dialog(
    'Settings',
    `<p>${atlas}</p>
    ${snake}
    <p id="snakeDetail">${state.snake
      ? 'Full Temple builds one long chain. Turn Snake off for a wider temple with only a few Paths.'
      : 'Full Temple picks rooms for loot wherever they fit.'}</p>
    <div class="pair">${button('guide', 'Quick guide', 'secondary')}${button('close', 'Done', 'primary')}</div>`,
  )
}

function showGuide() {
  dialog(
    'Quick guide',
    `
 <h3>Just paste screenshots</h3>
 <p>Paste a screenshot of your Temple Console whenever something changed. The solver works out what you did and shows what’s next. Your cards, the turn you’re placing, the Architect’s console and your next hand all work. You don’t need to press anything in between.</p>
 <h3>Temple Atlas progress</h3>
 ${button('ready', state.atlasReady ? '✓ All points earned · Undo' : 'I have all 36 points', 'secondary', `aria-pressed="${state.atlasReady}"`)}
 ${
   state.atlasReady
     ? ''
     : `<details class="partial"><summary>Still earning points?</summary><p>Mark the passives you have in game.</p>
 ${button('progress', (state.progress ? '✓ ' : '') + 'Transcendent Progress · Tier IV', 'small', `aria-pressed="${state.progress}"`)}
 ${button('prerogative', (state.prerogative ? '✓ ' : '') + 'Royal Prerogative · 15% survival', 'small', `aria-pressed="${state.prerogative}"`)}</details>`
 }
 <details class="medGuide"><summary>Where does the loot come from?</summary>
 <p><strong>Full Temple.</strong> Clear packs and rares for currency, gold and valuable gear. Check Armouries, Smithies and connected vaults. Garrisons add packs. Legion Barracks add rares. Commanders make rares tougher and increase their drops.</p>
 <p><strong>Smithies.</strong> Take Vaal Infusers from tier III and IV forges and sell them on the Currency Exchange. Kill tier IV Smithy bosses for extra Infusers. You can take the Infuser without bringing an item to craft on.</p>
 <p>Connect Golem Works to Smithies. Power them with a Generator through Paths. Quipolatl raises a Smithy to tier III or IV. Spare cards go around the forges to take the losses.</p>
 <p><strong>Optional crafting.</strong> You can leave the Infuser and use the Masterwork Forge on matching gear at 20% quality. It can raise quality further or corrupt the item.</p>
 <p><strong>Atziri Rush.</strong> Take the fastest route to Atziri’s Vault. Pick up nearby rewards along the way.</p>
 <p><strong>Rarity.</strong> Alchemy Labs and Treasure Vaults boost monster item rarity. Smithies raise chest rarity. Sacrificial Chambers add rare chests. Tier IV Alchemy bosses drop extra Soul Cores, but the encounter can cost the Lab.</p>
 <p><strong>Restricted vaults.</strong> Kishara’s Vault holds currency. Its chests get better with chest rarity, so with the Snake the solver saves it until your temple has 100%. In Custom it waits for most of what your layout can reach. The Vault of Reverence holds a random Lineage gem. Once connected, these vaults usually disappear on exit. No extra losses elsewhere are confirmed for opening them.</p>
 <p><strong>Room bonuses.</strong> Golem Works boosts military rooms and Smithies. Spymasters boost both labs, Generators, Flesh Surgeons and Transcendent Barracks. Thaumaturges boost Treasure Vaults, Corruption Chambers and Sacrificial Chambers.</p>
 <p><strong>Repeated rooms.</strong> Different tiers still count as the same room. Your best three copies count in full, the fourth counts half, the fifth a quarter and so on.</p>
 <p><strong>Room loss.</strong> Each run removes about a tenth of your tiles, loose ones first. Side rooms protect the rest. Boss kills take more. An ordinary Treasure Vault has one tier. Leave its central vault closed for a chance to keep the rarity bonus.</p>
 <p><strong>Architect.</strong> Defeat him for new offers or when he blocks your way. Every kill costs you more rooms, so leave him alive once your chain grows.</p>
 </details>
 <details class="medGuide"><summary>Build a Snake in Full Temple</summary>
 <p>The Snake is one long chain of rooms from the entrance to the Architect. It’s on by default and you can turn it off in Settings.</p>
 <p><strong>New temple.</strong> Follow the numbers. There’s no fixed layout. Every room boosts the one before it, so the solver picks the room from your hand that adds the most. Spare rooms and Paths go beside the Snake and take the losses.</p>
 <p><strong>More rare monsters.</strong> When the plan pairs a Spymaster with a Garrison, place both this turn. The Garrison becomes Legion Barracks. An exposed Spymaster can disappear when you close the temple.</p>
 <p><strong>Estimated turns.</strong> The range covers the chain to the Architect. It excludes side rooms. Check <strong>Current</strong> before placing your cards and <strong>This turn</strong> for the estimate after those placements.</p>
 <p><strong>Existing chain.</strong> Keep it. The solver finds the longest chain on your board and goes on from there.</p>
 <p><strong>Lost a room in the middle?</strong> The game usually leaves a Path there. With the right cards, the solver builds a second way around it. The old Path is loose then and goes with one of the next runs. If the game highlights that Path, you can clear it with a red <strong>Sacrifice Room</strong> card.</p>
 <p><strong>Protect the chain.</strong> Once it reaches the Architect, leave him alive and skip Atziri. Keep Alchemy Labs on the chain at tier II or lower. At tier III or IV the doors can lock, and using or taking the Soul Core Infuser can turn the Lab into a Path.</p>
 </details>
 <details class="medGuide"><summary>Follow your own layout</summary>
 <p>Select <strong>Build a Layout</strong> at the top. Pick a room and tap a green tile. Only legal tiles light up. Copy the code to keep it or share it.</p>
 <p>Choose <strong>Custom</strong> and paste the code. Your layout shows faintly on the board. The solver places the rooms it needs, uses spare Paths to reach the next ones and adds spare rooms around it to absorb losses.</p>
 <p>The Architect is optional. Mark a tile if you want him to end up there. The solver keeps it and the tiles around it open until he lands.</p>
 </details>
 ${medallionGuide()}
 <details class="medGuide"><summary>Too many Paths?</summary>
 <p>Use Paths to bridge gaps and feed Generators. They count for medallion drops but take space from bonus rooms.</p>
 <p>When a run hits a road tile you still need, the game rebuilds it as a simple Path. It still connects, but new Paths and Generators don’t fit beside it. If the game refuses a spot, tap it next to <strong>Won’t fit in game?</strong> for a new plan. A screenshot with a Path card selected marks the rebuilt tiles for you.</p>
 <p>Keep a strong farm and let normal runs open space. Placing a room cannot force a specific Path to disappear. A red <strong>Sacrifice Room</strong> card can. You get one when you place a Sacrificial Chamber, and your turn shows when to use it. If a step says <strong>Only to sacrifice it</strong>, place that tile and use the red card before you continue.</p>
 <p>You don’t need to clear them. Every strategy builds around Paths, and a crowded temple does as well as a fresh one. Don’t fight bosses just to make space, because that costs you more rooms than it frees.</p>
 <p>The solver may still add Paths. Look for <strong>Place these to take the losses</strong>. Those Paths and rooms are loose ends, so the temple drops them first and the rooms you want stay longer.</p>
 <p>If you’d rather have only a few Paths in Full Temple, turn Snake off in Settings. You earn about a quarter less that way.</p>
 <p><strong>Start over</strong> only resets this planner.</p>
 </details>
 <h3>Atziri Rush</h3>
 <p>Farm Atziri for Atziri’s Communion and Zerphi’s Infamy at level 75+. No confirmed room bonus improves either drop rate.</p>
 <ol><li>Mark the Architect where he appears in game. Lock the layout, enter your cards and follow the numbers.</li><li>Select <strong>Architect defeated</strong>. Paste a screenshot of his console with a card selected, or enter every card and lit tile yourself. Select <strong>Solve rewards</strong>. When the temple closes, tap the Architect’s new tile.</li><li><strong>Keep Royal Access disconnected until you can also reach E1.</strong> Opening early risks losing the chamber.</li><li>Once both connect to the entrance, along with at least one ordinary room, complete the Royal Access ritual. Defeat Atziri and use her Medallion at the vault.</li></ol>
 <p>Got a <strong>Forest</strong> card? Once it’s connected, your whole temple counts as a Forest area. The solver keeps it close to your road and connects it for the Atziri fight. Tap any reward room and switch on <strong>Take it along to Atziri</strong> to always wait for it.</p>
 <p>If you can reach both bosses, fight both in the same run. The second one costs no extra rooms. If your kills are fast, consider Jado’s Untold Histories for Lineage drops. Pinnacle bosses take 35% less damage. Its effect on the vault is unconfirmed.</p>
 <h3>1. Earn all 36 Temple points</h3>
 <p>Clear Lira Vaal maps northeast of the Atlas start. Use Atziri Rush for your first kills. Defeat the Architect to unlock medallions, then open Royal Access and defeat Atziri in your own temple. Switch back to Full Temple to build while you earn the remaining points.</p>
 ${button('atlas', 'Atziri’s Assets · 3 Wealth ' + icon('guide'), 'secondary atlas-link')}
 <p>Take the small reduced destabilisation nodes first. Prioritize Stolen Authority for medallions, Power Relays for room bonuses and Riches of the Empire for Temple Currency.</p>
 <p>While collecting room medallions, consider saving The Lost Architect for last. It adds Zantipi to the drop pool.</p>
 <h3>2. Charge the console</h3>
 <p>Fill your slots with Temple Tablets. Prioritize <strong>5–10% chance to gain an additional Crystal from Vaal Beacons</strong>. Clear every Beacon.</p>
 <p>Six crystals open one run. Bank up to 60 for ten runs. Farm higher tiers once you can clear them quickly.</p>
 <h3>3. Build for loot</h3>
 <p>Match rooms, tiers, the Architect and Path exits from E9. Lock the layout. Enter every card and only the medallions you have. Place the cards in order, then select <strong>Done in game</strong>. Unused cards expire.</p>
 <p>Follow <strong>Worth running</strong> for a short run. The solver weighs loot bonuses and medallion chances against walking time and recent growth. When the extra stops look worthwhile, it suggests <strong>Clear every room</strong>. Your next cards come either way.</p>
 <h3>4. Keep the valuable rooms</h3>
 <p>After the Architect fight, paste a screenshot of his console with a card selected, or enter the rewards and lit tiles yourself. Royal Access requires level 75+ and a temple without that chamber. Enable Secrets of the Ancients for biome cards.</p>
 <p>Leave spare tiles empty. Tap an optional reward to add it. Take the Ancient Reliquary Vault only if you want the unique on its card.</p>
 <p>Leave rewards off the route to save them. Once the entrance reaches a restricted room, visit it that run. Skipping its reward won’t protect it.</p>
 <p>Use one Quipolatl per blue tile before entering. Turn on <strong>Transcendent Progress</strong> if you’ve unlocked tier IV. If the game refuses an upgrade, tap it here and select <strong>Already used Quipolatl here</strong>.</p>
 <p>Check <strong>After run</strong> for likely losses. Using a listed device can cost you the room. A vulnerable Spymaster can die to upgrade another.</p>
 <p>Leave expendable side branches. Boss kills increase losses. A room can become a Path even in the middle of a chain.</p>
 <p>Tap lost rooms or tap a red × to restore one. Tiers and bonuses update automatically. Use <strong>Path</strong> for new exits or <strong>Edit</strong> to correct a tier.</p>
 <p>The row below your bonuses shows how your temple grows.</p>
 ${button('close', 'Got it', 'primary')}`,
  )
}
function commitTurn(reroll) {
  if (!reroll && royalAtRisk(plan.board)) return notify('Connect E1 before running the temple.')
  const next = finishTurn(state, plan)
  if (!next) return
  change(next)
  reveal(adjustment ? '.map' : '.controls')
}
function setSnake(snake) {
  state = { ...state, snake }
  if (strategy() === 'farm') {
    state.skipReroll = false
    plan = goal = projection = null
    view = 'plan'
  }
  if (!storageError) save()
  render()
}
function act(action) {
  const [a, x, result] = action.split(':'),
    i = Number(x)
  switch (a) {
    case 'keepArchitect':
      if (state.board[i]?.id !== 'architect') return
      modal.close()
      return change({ board: editTile(state.board, i, state.board[i], atlasRules(state).cap) })
    case 'farm':
    case 'smithies':
    case 'rush':
    case 'custom':
      if (!state.encounter && !state.run && a !== strategy())
        change({
          rush: a === 'rush',
          smithies: a === 'smithies',
          custom: a === 'custom',
          rushed: false,
          skipReroll: false,
        })
      return
    case 'rushAgain':
      return change({ rushed: false })
    case 'build':
      return openBuilder()
    case 'editLayout':
      return openBuilder(state.layout)
    case 'leaveBuild':
      return leaveBuilder()
    case 'layout':
      return dialog('Change layout', layoutForm())
    case 'pasteLayout':
      return pasteLayout()
    case 'zoom':
      enlarged = !enlarged
      return render()
    case 'undo':
      return historyStep(undo, redo)
    case 'redo':
      return historyStep(redo, undo)
    case 'capture':
      return capture()
    case 'menu':
      return dialog(
        'Temple menu',
        `<div class="menulist">${button('guide', icon('guide') + ' Quick guide')}${button('settings', icon('edit') + ' Settings')}${button('demo', icon('example') + ' Try example')}${button('reset', icon('reset') + ' Start over')}</div>`,
      )
    case 'dismissUpdate':
      $('#updateBanner').hidden = true
      $('#snakeBanner').hidden = state.bannerDismissed
      try {
        localStorage.setItem(updateKey, '1')
      } catch {
        notify('Could not save this dismissal. The update may appear again.')
      }
      return
    case 'dismissBanner':
      state.bannerDismissed = true
      $('#snakeBanner').hidden = true
      if (!storageError) save()
      return
    case 'bannerSettings':
    case 'settings':
      return showSettings()
    case 'snake':
      setSnake(!state.snake)
      return showSettings()
    case 'snakeOn':
      return setSnake(true)
    case 'close':
      return modal.close()
    case 'atlas':
      return showAtlas()
    case 'vaultChoice': {
      const scroll = modal.scrollTop
      showAtlas(i)
      modal.scrollTop = scroll
      modal.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
      return
    }
    case 'medProgress': {
      const scroll = modal.scrollTop
      change({ progress: !state.progress })
      showMedals()
      modal.scrollTop = scroll
      modal.querySelector('[data-act="medProgress"]').focus({ preventScroll: true })
      return
    }
    case 'progress':
    case 'prerogative': {
      const scroll = modal.scrollTop
      change({ [a]: !state[a] })
      showGuide()
      modal.querySelector('.partial').open = true
      modal.scrollTop = scroll
      modal.querySelector(`[data-act="${a}"]`).focus({ preventScroll: true })
      return
    }
    case 'ready':
      modal.close()
      return change({ atlasReady: !state.atlasReady })
    case 'guide':
      return showGuide()
    case 'demo':
    case 'reset':
      return dialog(
        a === 'demo' ? 'Try a sample turn?' : 'Start over?',
        `<p>${a === 'demo' ? 'Load a sample layout with six cards and two medallions. Lock it to try the solver.' : 'Clear the layout, cards and medallions.'} This only changes your saved board here. You can undo it until you close or reload this tab.</p><div class="pair">${button('close', 'Cancel', 'secondary')}${button('load:' + a, a === 'demo' ? 'Load example' : 'Start over', 'primary')}</div>`,
      )
    case 'load':
      modal.close()
      brush = null
      enlarged = false
      change({
        ...(x === 'demo' ? demo() : initial()),
        waystones: waystoneSettings({ limit: state.waystones.limit }),
        snake: state.snake,
        bannerDismissed: state.bannerDismissed,
        atlasReady: state.atlasReady,
        progress: state.progress,
        prerogative: state.prerogative,
        rush: state.rush,
        smithies: state.smithies,
        custom: state.custom && !(x === 'demo' && !state.layout),
        layout: state.layout,
        farm: defaultFarm,
      })
      return reveal('.map')
    case 'stats':
      return showStats()
    case 'gaps':
      return dialog(
        'Disconnected rooms',
        '<p>These rooms don’t connect to the entrance at E9, so they give no bonuses. If they connect in game, check the rooms and Path exits here.</p><p>' +
          disconnected(preview()).map(coord).join(', ') +
          '</p>',
      )
    case 'defeated':
    case 'skipBoss':
      change({ run: leaveBoss(state, a === 'defeated') })
      return reveal(state.run.step === 'update' ? '.map' : '.controls')
    case 'runTool':
      runTool = x
      render()
      return reveal('.map')
    case 'editSpy':
      editing = i
      return dialog(name(preview()[i]) + ' · ' + coord(i), tierRow(preview()[i], 'level'))
    case 'restoreTile':
      return assign(i, adjustment.original[i])
    case 'saveRun':
    case 'unchanged':
      if (adjustment.needsArchitect) return
      const { original, board: updated, changes } = adjustment
      const completed = completeRun(state, a === 'unchanged' && changes.length ? original : updated)
      change(completed)
      return reveal('.controls')
    case 'edit':
      change({ phase: 'setup', encounter: null })
      return reveal('.map')
    case 'lock':
      if (state.rush && bossRoute(state.board).stage === 'missing') {
        brush = tile('architect')
        render()
        notify('Mark the Architect shown in your temple.')
        return reveal('.map')
      }
      if (state.board[76]?.id !== 'path' || !(state.board[76].mask & 4))
        return notify('Place a Path with a southwest exit at E9 first.')
      brush = null
      change({ ...finishRun(state), phase: 'plan', sacrifice: state.sacrifice && chamber(state.board) >= 0 })
      return reveal('.controls')
    case 'erase':
      brush = brush?.id === 'erase' ? null : { id: 'erase' }
      return render()
    case 'palette':
      return dialog('Pick a brush', picker(ids, 'brush', brush?.id))
    case 'brush':
      if (x === 'path') return choosePath('pathBrush')
      modal.close()
      brush = brush?.id === x ? null : tile(x, minimum(x))
      return render()
    case 'pathBrush':
      modal.close()
      brush = tile('path', 1, i)
      return render()
    case 'tier':
      brush = { ...brush, t: i }
      return render()
    case 'toCards':
      return $('.controls').scrollIntoView({ block: 'start' })
    case 'trigger':
      if (!canUseConsole(state) || state.phase !== 'plan' || architect(state.board) < 0) return
      if (!reachable(state.board).has(architect(state.board)))
        return notify('Connect the Architect to the entrance first.')
      modal.close()
      change({ encounter: newEncounter(x, state.atlasReady) })
      return reveal('.controls')
    case 'cell':
      if (state.encounter && !state.encounter.review) return markTile(i)
      if (adjustment) return adjustTile(i)
      editing = i
      if (locked()) return inspect(i)
      if (brush?.id === 'erase') return assign(i, null)
      if (state.board[i]) return inspect(i)
      if (brush) return assign(i, brush)
      return act('replace')
    case 'inspect':
      return inspect(i)
    case 'markUpgrade':
      return assign(editing, { ...preview()[editing], upgraded: !preview()[editing].upgraded })
    case 'spentUpgrade': {
      const board = state.board.slice()
      board[i] = { ...board[i], upgraded: true }
      modal.close()
      return change({ board })
    }
    case 'along': {
      const { along, ...room } = state.board[i]
      modal.close()
      return change({ board: state.board.with(i, along ? room : { ...room, along: true }), begun: null })
    }
    case 'pathSource': {
      const c = editablePath(i)
      if (!c) return
      const next = c.converted ? clearRebuilt(c) : rebuild(c)
      if (adjustment) return assign(i, next)
      modal.close()
      return change({ board: editTile(state.board, i, next, atlasRules(state).cap) })
    }
    case 'refused': {
      const next = canRefuse().includes(i) && refuse(state, plan, i)
      if (!next) return
      const tiles = (changed) => state.board.flatMap((c, j) => (changed(c, next.board[j]) ? [coord(j)] : []))
      const kept = tiles((before, after) => !before && after)
      const rebuilt = tiles((before, after) => after?.converted && !before.converted)
      settled = performance.now() + 400
      modal.close()
      change(next)
      return notify(
        `${kept.length ? 'Kept ' + kept.join(', ') + '. ' : ''}${rebuilt.join(' and ')} ${rebuilt.length > 1 ? 'take' : 'takes'} no new Paths.`,
      )
    }
    case 'level':
      return assign(editing, { ...preview()[editing], t: i })
    case 'delete':
      return assign(editing, null)
    case 'convert':
      return choosePath('oriented')
    case 'replace':
      return dialog('Choose a room · ' + coord(editing), picker(ids, 'choose'))
    case 'choose':
      if (x === 'path') return choosePath('oriented')
      temp = tile(x, minimum(x))
      if (rooms[x].max === 1) return assign(editing, temp)
      return dialog(
        rooms[x].name,
        `<p>${rooms[x].description}</p>${tierRow(temp, 'chooseTier')}${button('place', 'Place at ' + coord(editing), 'primary')}`,
      )
    case 'chooseTier':
      temp = { ...temp, t: i }
      for (const choice of modal.querySelectorAll('.tier button')) {
        const active = choice.dataset.act === action
        choice.classList.toggle('active', active)
        choice.setAttribute('aria-pressed', active)
      }
      return
    case 'place':
      return assign(editing, temp)
    case 'oriented': {
      if (editing === 76 && !(i & 4)) {
        $('#error').textContent = 'Choose a Path with a southwest exit for E9.'
        return
      }
      const path = editablePath(editing)
      return assign(editing, path ? matchExits(adjustment ? state.board : [], path, editing, i) : tile('path', 1, i))
    }
    case 'cut':
      return plan?.sacrifice && showCut()
    case 'dropSacrifice':
      return change({ sacrifice: false, unoffered: [] })
    case 'unoffered': {
      const next = plan?.sacrifice?.i === i && notOffered(state, plan)
      if (!next) return
      settled = performance.now() + 400
      modal.close()
      refocus = true
      change(next)
      return notify(coord(i) + ' stays.')
    }
    case 'offer':
      if (x === 'sacrificial') return change({ sacrifice: true })
      return x === 'path' ? choosePath('pathOffer') : handAdd(tile(x))
    case 'pathOffer':
      return handAdd(tile('path', 1, i))
    case 'remove':
      return change({ hand: state.hand.filter((_, n) => n !== i), typed: true })
    case 'clear':
      return change({ hand: [], typed: true, sacrifice: false, unoffered: [] })
    case 'medals':
      return showMedals()
    case 'spare': {
      const copies = advice?.discards.filter((m) => m.item === state.inventory[i])
      if (!copies?.length) return
      const { item, reason } = copies.at(-1)
      const limited = item === 'waystone' && state.waystones.limit < mostModifiers
      const [amount, them] = copies.length > 1 ? [' ×' + copies.length, 'them'] : ['', 'it']
      return dialog(
        'Discard ' + titleOf(item) + amount,
        `<p>${reason}. Discard ${them} in game before you open the temple. <strong>Done in game</strong> takes ${them} off your list here.</p>
        <div class="pair">${limited ? button('waystones', 'Change limit', 'secondary') : button('keepMed:' + i, 'Keep it', 'secondary')}${button('close', 'OK', 'primary')}</div>`,
      )
    }
    case 'keepMed': {
      const copies = advice?.discards.filter((m) => m.item === state.inventory[i])
      if (!copies?.length) return
      modal.close()
      change({ kept: [...state.kept, ...copies.map(({ item }) => item)] }, plan)
      return focusTurn()
    }
    case 'discard': {
      const copies = advice?.discards.filter((m) => m.item === state.inventory[i]).map(({ n }) => n)
      if (!copies?.length) return
      change({ inventory: state.inventory.filter((_, n) => !copies.includes(n)) })
      if (modal.open) showMedals()
      return
    }
    case 'applyRoom':
      return dialog(
        'Which reward did you roll at ' + coord(i) + '?',
        picker(
          restricted.filter((id) => id !== 'access'),
          'rewardResult:' + i,
        ),
      )
    case 'rewardResult': {
      const changeSet = recordRoomMedallion(state, plan, i, result)
      if (!changeSet) return
      modal.close()
      return change(changeSet.patch, changeSet.plan)
    }
    case 'waystones':
      return showWaystones(x === 'picker')
    case 'tooHard': {
      const { active } = state.waystones
      change({ waystones: { ...state.waystones, limit: active } }, plan)
      focusTurn()
      const held = state.inventory.filter((item) => item === 'waystone').length
      const thrown = advice.discards.filter(({ item }) => item === 'waystone').length
      const limit = active ? `No more than ${active} from now on. ` : 'No more modifiers from now on. '
      if (thrown === held) return notify(limit + (held > 1 ? 'Discard your Zantipi.' : 'Discard this Zantipi.'))
      return notify(limit + 'Keep one, a modifier runs out soon.' + (thrown ? ' Discard the rest.' : ''))
    }
    case 'med':
      if (x === 'add') return dialog('Which room is on Uromoti?', picker(medallionRooms, 'added'))
      return addMed(x)
    case 'added':
      return addMed('add:' + x)
    case 'removeMed':
      return change({ inventory: state.inventory.filter((_, n) => n !== i) })
    case 'subtract': {
      if (x === 'add' && new Set(state.inventory.filter((k) => k.startsWith('add:'))).size > 1)
        return dialog(
          'Remove Uromoti',
          state.inventory
            .map((k, n) =>
              k.startsWith('add:')
                ? button('dropRoom:' + n, glyph(k.slice(4)) + rooms[k.slice(4)].name, 'use')
                : '',
            )
            .join(''),
        )
      const n = state.inventory.findLastIndex((k) => k.split(':')[0] === x)
      act('removeMed:' + n)
      return showMedals()
    }
    case 'dropRoom':
      act('removeMed:' + i)
      return showMedals()
    case 'solve':
      enlarged = false
      change({ phase: 'review', redraw: 0 }, plan, running)
      return reveal('.map')
    case 'used': {
      const { used } = projection
      cancelCalculation()
      goal = null
      projection = predict(used.includes(i) ? used.filter((j) => j !== i) : [...used, i])
      return render()
    }
    case 'view':
      view = x
      render()
      return reveal('.map')
    case 'back':
      change({ phase: 'plan', redraw: 0 })
      return reveal('.controls')
    case 'skipReroll':
      if (!plan?.reroll) return
      return change({ skipReroll: true })
    case 'exposedRun':
      return dialog(
        'Did you already run this temple?',
        `<p>This clears unconfirmed cards and keeps your medallions. Next, mark what changed on your board.</p>
        <div class="pair">${button('close', 'Cancel', 'secondary')}${button('recordExposed', 'Yes, I ran it', 'primary')}</div>`,
      )
    case 'recordExposed': {
      const next = recordExposedRun(state)
      if (!next) return
      modal.close()
      change(next)
      return reveal(adjustment ? '.map' : '.controls')
    }
    case 'confirm':
    case 'reroll':
      return commitTurn(a === 'reroll')
    default:
      if (state.encounter) return eventAction(a, x, i)
  }
}
$('.grid').addEventListener('contextmenu', (e) => {
  const cell = e.target.closest('.cell')
  if (!cell || e.pointerType === 'touch' || locked() || modal.open) return
  const i = Number(cell.dataset.act.split(':')[1])
  const room = preview()[i]
  if (!room || i === 76) return
  e.preventDefault()
  editing = i
  dialog(
    'Remove this tile?',
    `<div class="room-info">${glyph(room.id, room.mask)}<p>${rooms[room.id].name} · ${coord(i)}</p></div>
    <div class="pair">${button('close', 'Cancel', 'secondary')}${button('delete', 'Remove', 'primary')}</div>`,
  )
})
$('.controls').addEventListener('contextmenu', (e) => {
  if (state.phase !== 'plan' || e.pointerType === 'touch') return
  if (state.encounter) {
    const option = e.target.closest('[data-act^="special:"]')
    if (!option) return
    e.preventDefault()
    const i = state.encounter.cards.findLastIndex((c) => c.id === option.dataset.act.split(':')[1])
    if (i >= 0) act('dropEvent:' + i)
    return
  }
  if (state.run) return
  const card = e.target.closest('[data-act^="offer:"], [data-act^="remove:"], [data-act="dropSacrifice"]')
  if (!card) return
  e.preventDefault()
  const [action, value] = card.dataset.act.split(':')
  if (action === 'dropSacrifice' || value === 'sacrificial') return state.sacrifice && act('dropSacrifice')
  const i = action === 'remove' ? Number(value) : state.hand.findLastIndex((c) => c.id === value)
  if (i >= 0) act('remove:' + i)
})
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (el && !el.disabled && e.timeStamp > settled) act(el.dataset.act)
  if (e.target === modal) {
    const r = modal.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close()
  }
})
document.addEventListener('keydown', (e) => {
  if (modal.open) return
  if (e.key === 'Escape' && !app.hidden) {
    brush = null
    render()
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.closest('input')) {
    e.preventDefault()
    if (app.hidden) builder?.step(e.shiftKey)
    else act(e.shiftKey ? 'redo' : 'undo')
  }
  const focused = e.target.closest('.cell')
  if (!focused || !e.key.startsWith('Arrow')) return
  const tiles = focused.parentNode.getElementsByClassName('cell')
  const i = [...tiles].indexOf(focused)
  if ((e.key === 'ArrowLeft' && i % 9 === 0) || (e.key === 'ArrowRight' && i % 9 === 8)) return
  const next = i + ({ ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0)
  e.preventDefault()
  const destination = tiles[next]
  if (destination) {
    focused.tabIndex = -1
    destination.tabIndex = 0
    destination.focus()
  }
})
function checkArchitect() {
  const chambers = state.board.flatMap((c, i) => (c?.id === 'architect' ? [i] : []))
  if (chambers.length < 2) return
  dialog(
    'Where is the Architect?',
    '<p>Your save has extra chambers. Keep the one shown in game.</p>' +
      chambers
        .map((i) => button('keepArchitect:' + i, glyph('architect') + ' Keep ' + coord(i), 'use'))
        .join(''),
  )
}
try {
  $('#updateBanner').hidden = localStorage.getItem(updateKey) === '1'
} catch {
  $('#updateBanner').hidden = false
}
$('#snakeBanner').hidden = !$('#updateBanner').hidden || state.bannerDismissed
app.hidden = building()
const release = 'temple-solver-release'
const minute = 60000
let checkedAt = 0
async function loadNewVersion() {
  const busy = () => modal.open || app.hidden || storageError || running
  if (busy() || Date.now() - checkedAt < 5 * minute) return
  checkedAt = Date.now()
  const answer = await fetch('./', { method: 'HEAD', cache: 'no-store' }).catch(() => null)
  const online = Date.parse(answer?.headers.get('last-modified') ?? '')
  if (!(online > Date.parse(document.lastModified)) || Date.now() - online < 11 * minute) return
  try {
    if (busy() || document.hasFocus() || sessionStorage.getItem(release) === String(online)) return
    sessionStorage.setItem(release, online)
    location.reload()
  } catch {
    checkedAt = Infinity
  }
}
const checkSoon = () => setTimeout(loadNewVersion, 1000)
addEventListener('blur', checkSoon)
document.addEventListener('visibilitychange', () => document.hidden && checkSoon())
render()
checkArchitect()
showBuilder()
