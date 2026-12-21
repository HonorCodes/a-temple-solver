import { rooms } from './rooms.mjs'
import { icon, glyph, medal } from './icons.mjs'
import { initial, restore, editTile, minimum, offered, medallions, demo } from './state.mjs'
import {
  coord,
  tile,
  paths,
  pathName,
  direction,
  linked,
  reachable,
  solve,
  future,
  totals,
  labels,
} from './engine.mjs'

const $ = (s) => document.querySelector(s)
const app = $('#app'),
  modal = $('#modal')
const storageKey = 'temple-solver-v1'
const undo = [],
  redo = []
const mobile = () => matchMedia('(max-width:800px)').matches
function reveal(selector) {
  if (mobile()) $(selector).scrollIntoView({ block: 'start' })
}
const roman = ['', 'I', 'II', 'III', 'IV']
let state = initial(),
  brush = null,
  view = 'plan',
  plan = null,
  goal = null,
  timer,
  editing = null,
  temp = null
let enlarged = false
let running = null
function calculate(kind) {
  if (running?.snapshot === state && running.kind === kind) return
  running?.worker?.terminate()
  const job = { snapshot: state, kind }
  running = job
  const data = kind === 'plan' ? state : { board: plan.board }
  function finish(result) {
    job.worker?.terminate()
    if (running !== job) return
    running = null
    if (state !== job.snapshot) return
    if (kind === 'plan') plan = result
    else goal = result
    render()
  }
  function local() {
    if (running === job && state === job.snapshot)
      finish(
        kind === 'plan' ? solve(data.board, data.hand, data.inventory, data.strategy) : future(data.board),
      )
  }
  try {
    job.worker = new Worker(new URL('./route.mjs', import.meta.url), { type: 'module' })
    job.worker.onmessage = ({ data }) => finish(data)
    job.worker.onerror = local
    job.worker.postMessage(data)
  } catch {
    setTimeout(local, 0)
  }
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
  timer = setTimeout(() => ($('#notice').textContent = ''), 3400)
}
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
    storageError = false
  } catch {
    storageError = true
  }
}
function change(patch) {
  undo.push(state)
  if (undo.length > 80) undo.shift()
  redo.length = 0
  state = { ...state, ...patch }
  view = 'plan'
  plan = goal = null
  save()
  render()
}
function historyStep(from, to) {
  if (!from.length) return
  to.push(state)
  state = from.pop()
  brush = plan = goal = null
  view = 'plan'
  save()
  render()
}
const button = (action, text, cls = '', attr = '') =>
  `<button type="button" data-act="${action}" class="${cls}" ${attr}>${text}</button>`
const tool = (a, k, label, disabled = false) =>
  button(a, icon(k), 'tool', `title="${label}" aria-label="${label}" ${disabled ? 'disabled' : ''}`)
const name = (c) =>
  rooms[c.id].name +
  (c.id === 'path' ? ' · ' + pathName(c.mask) : rooms[c.id].max > 1 ? ' ' + roman[c.t] : '')
const titleOf = (k) =>
  medallions[k.split(':')[0]][0] + (k.startsWith('add:') ? ' · ' + rooms[k.slice(4)].name : '')
const percent = (n) => (n > 0 ? '+' : '') + Number(n.toFixed(1)) + '%'
const count = (b) => b.filter(Boolean).length
const locked = () => state.phase !== 'setup'
function preview() {
  if (!plan || state.phase !== 'review' || view === 'current') return state.board
  return view === 'goal' && goal ? goal.board : plan.board
}
let previousCells = []
let previousBoard, previousMarks
const noMoves = []
const markup = new WeakMap()
function update(element, html) {
  if (markup.get(element) === html) return
  element.innerHTML = html
  markup.set(element, html)
}
function renderBoard() {
  const b = preview(),
    active = reachable(b)
  const marks =
    plan && state.phase === 'review' && view !== 'current'
      ? view === 'goal'
        ? goal?.steps || noMoves
        : plan.moves
      : noMoves
  const cells =
    b === previousBoard && marks === previousMarks
      ? previousCells
      : b.map((c, i) => {
          const order = marks.findIndex((m) => m.i === i)
          const classes = [
            'cell',
            c ? 'filled' : '',
            c?.id === 'path' ? 'road' : '',
            order >= 0 ? 'proposed' : '',
            c && c.id !== 'architect' && !active.has(i) ? 'isolated' : '',
            c?.locked ? 'protected' : '',
          ].join(' ')
          const title =
            (order >= 0 ? 'Step ' + (order + 1) + ' · ' : '') +
            coord(i) +
            ' · ' +
            (c ? name(c) : 'Empty') +
            (c?.locked ? ' · Protected' : '') +
            (c && c.id !== 'architect' && !active.has(i) ? ' · Disconnected' : '')
          const neighbors = c ? linked(b, i) : []
          const exits = c?.id === 'path' ? neighbors.reduce((mask, j) => mask | direction(i, j), c.mask) : 0
          const connectors = c
            ? neighbors
                .filter((j) => j > i)
                .map((j) => `<i class="link ${j === i + 1 ? 'east' : 'south'}"></i>`)
                .join('')
            : ''
          const inner = c
            ? glyph(c.id, exits) +
              (rooms[c.id].max > 1 ? `<small aria-hidden="true">${roman[c.t]}</small>` : '') +
              (c.locked ? icon('lock') : '')
            : ''
          return button(
            'cell:' + i,
            connectors + inner + (order >= 0 ? `<b data-order="${order + 1}" aria-hidden="true"></b>` : ''),
            classes,
            `aria-label="${title}" title="${title}" tabindex="${i === 76 ? 0 : -1}"`,
          )
        })
  const gaps = b.filter((c, i) => c && c.id !== 'architect' && !active.has(i)).length
  update(
    $('.maphead'),
    `<div class="maptop"><h2>${locked() ? icon('lock') : ''}${state.phase === 'review' ? { plan: 'This turn', current: 'Current layout', goal: 'Future route' }[view] : 'Your temple'}</h2><div class="tools">${tool('undo', 'undo', 'Undo', !undo.length)}${tool('redo', 'redo', 'Redo', !redo.length)}<span></span>${locked() ? button('edit', icon('edit') + ' Edit', 'small') : tool('reset', 'reset', 'Reset temple')}</div></div>
    ${
      state.phase === 'review'
        ? `<div class="switch">${[
            ['current', 'Current'],
            ['plan', 'This turn'],
            ['goal', 'Future route'],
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
    `${button('zoom', icon(enlarged ? 'minus' : 'plus') + (enlarged ? 'Fit board' : 'Zoom in'), 'small', `aria-pressed="${enlarged}"`)}${gaps ? button('gaps', icon('info') + gaps + ' disconnected', 'warning small') : `<span>${count(b)} / 81 tiles</span>`}${button('stats', icon('stats') + ' Modifiers', 'small')}`,
  )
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
      const qty = action === 'offer' ? state.hand.filter((c) => c.id === id).length : 0
      return button(
        action + ':' + id,
        glyph(id) + (qty ? `<b>${qty}</b>` : '') + '<span>' + rooms[id].name + '</span>',
        current === id ? 'active' : '',
        `title="${rooms[id].description}" ${action === 'brush' ? 'aria-pressed="' + (current === id) + '"' : ''}`,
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
  'access',
  'vault',
  'reward',
  'sacrificial',
]
function setup() {
  const afterRun = state.turn > 1
  const moving = brush?.id === 'architect'
  let hint = 'Tap a tile to choose its room and tier. To place several of the same room, pick a brush first.'
  if (afterRun) hint = 'Erase lost tiles. Tap a room to change its tier, replace it or turn it into a Path.'
  if (moving) hint = 'Tap an empty tile for the Architect. The old chamber will clear automatically.'
  const architect = state.board.some((c) => c?.id === 'architect') ? 'Move Architect' : 'Place Architect'
  const action = afterRun
    ? button(
        'brush:architect',
        glyph('architect') + (moving ? ' Cancel move' : ' ' + architect),
        'small example',
        `aria-pressed="${moving}"`,
      )
    : button('demo', icon('example') + ' Try example', 'small example')
  return `<h2>${afterRun ? 'Update your temple' : 'Match your temple'}</h2>
  <p>${hint}</p>
  ${action}
  <div class="bar"><strong class="desktop">${brush ? (brush.id === 'erase' ? 'Eraser' : rooms[brush.id].name) : 'Room brushes'}</strong>
    ${button('palette', brush && brush.id !== 'erase' ? glyph(brush.id, brush.mask) + rooms[brush.id].name : icon('plus') + ' Pick brush', 'mobile small')}
    ${brush && brush.id !== 'erase' ? tierRow(brush, 'tier') : ''}
    ${button('erase', icon('erase') + ' Erase', 'small ' + (brush?.id === 'erase' ? 'active' : ''))}</div>
  <div class="desktop">${picker(ids, 'brush', brush?.id)}</div>
  <div class="cta">${button('lock', icon('lock') + ' Lock layout', 'primary')}</div>`
}
function inventory() {
  return `<div class="row"><strong>Medallions <small>${state.inventory.length} / 6</small></strong>${button('medals', icon('medal') + ' Manage', 'small')}</div>
    <div class="chips">${state.inventory.map((k, i) => button('removeMed:' + i, medal(k) + titleOf(k) + icon('close'), 'chip', `aria-label="Remove ${titleOf(k)}"`)).join('') || '<span>Add any medallions you have.</span>'}</div>`
}
function strategySwitch() {
  return `<div class="switch strategy" role="group" aria-label="Placement strategy">
    ${['efficient', 'optimal'].map((id) => button('strategy:' + id, id === 'efficient' ? 'Efficient' : 'Optimal', state.strategy === id ? 'active' : '', `aria-pressed="${state.strategy === id}"`)).join('')}
  </div>`
}
function planning() {
  return `<h2>Plan turn ${state.turn}</h2>
    ${state.turn > 1 ? button('edit', icon('edit') + ' Update after run', 'small update') : ''}
    ${strategySwitch()}
    <p class="strategy-help">${state.strategy === 'efficient' ? 'Try one useful placement when the whole hand would be skipped.' : 'Skip the hand if no move improves the route score.'}</p>
    <div class="row"><strong>Room cards <small>${state.hand.length}</small></strong>${state.hand.length ? button('clear', 'Clear cards', 'small') : ''}</div>
    <div class="chips">${state.hand.map((c, i) => button('remove:' + i, glyph(c.id, c.mask) + (c.id === 'path' ? 'Path' : rooms[c.id].name) + icon('close'), 'chip', `aria-label="Remove ${name(c)}" title="${name(c)}"`)).join('') || '<span>Tap a card for each copy you drew.</span>'}</div>
    ${inventory()}
    ${picker(
      ids.filter((id) => offered.includes(id)),
      'offer',
    )}
    <div class="cta">${button('solve', icon('spark') + ' Solve turn', 'primary', state.hand.length || state.inventory.length ? '' : 'disabled')}</div>`
}
function delta(before, after) {
  const old = totals(before),
    now = totals(after)
  return Object.keys(labels)
    .filter((k) => Math.abs((now[k] || 0) - (old[k] || 0)) > 0.049)
    .map(
      (k) =>
        `<div class="row"><span>${labels[k]}</span><b class="${(now[k] || 0) < (old[k] || 0) ? 'warning' : ''}">${percent((now[k] || 0) - (old[k] || 0))}</b></div>`,
    )
    .join('')
}
function explain(m, n, card, b) {
  const c = b[m.i]
  const change = card.source
    ? 'Use Uromoti to add this card first.'
    : c.id !== card.id
      ? 'Becomes ' + name(c)
      : c.t > card.t
        ? 'Reaches tier ' + roman[c.t]
        : rooms[c.id].description
  return button(
    'inspect:' + m.i,
    `<b>${n + 1}</b>${glyph(card.id, card.mask)}<span>${card.id === 'path' ? name(card) : rooms[card.id].name}<small>${change}</small></span><strong>${coord(m.i)}</strong>`,
    'move',
  )
}
function review() {
  if (!plan)
    return `<h2>Turn ${state.turn} plan</h2>${strategySwitch()}<p role="status">Comparing placements and medallions…</p>`
  if (view === 'goal' && !goal) return '<p role="status">Finding a route from this turn’s placements…</p>'
  if (view === 'goal')
    return `<h2>Future route</h2><p>Look for these cards over the next few turns. This example assumes the board survives unchanged. Only this turn’s moves will be saved.</p>${button('stats', icon('stats') + ' Projected modifiers', 'small')}
  ${
    goal.steps
      .slice(0, 6)
      .map((m, i) => explain(m, i, m.card, goal.board))
      .join('') || '<p>No further extension found.</p>'
  }
  ${
    goal.steps.length > 6
      ? `<details><summary>Show ${goal.steps.length - 6} later placements</summary>${goal.steps
          .slice(6)
          .map((m, i) => explain(m, i + 6, m.card, goal.board))
          .join('')}</details>`
      : ''
  }${button('view:plan', 'Back to this turn', 'primary')}`
  if (view === 'current')
    return `<h2>Current layout</h2><p>Your saved temple before this turn. Switch views to compare your plan.</p>${button('view:plan', 'Show this turn', 'primary')}`
  const moves = plan.moves.map((m, i) => explain(m, i, plan.cards[m.index], plan.board)).join('')
  const spend = plan.spend
    .filter(({ n }) => !state.inventory[n].startsWith('add:'))
    .map(
      ({ n, i }) =>
        `<p class="use">${medal(state.inventory[n])} Use ${titleOf(state.inventory[n])} at <strong>${coord(i)}</strong></p>`,
    )
    .join('')
  const keep = state.inventory.filter((_, n) => !plan.spend.some((s) => s.n === n))
  const reroll =
    keep.includes('reroll') && plan.skipped.some((i) => !['access', 'reward'].includes(state.hand[i].id))
  const changes = delta(state.board, plan.board)
  const conversions = state.board.flatMap((c, i) =>
    c && (c.id !== plan.board[i].id || c.t !== plan.board[i].t)
      ? [coord(i) + ' becomes ' + name(plan.board[i])]
      : [],
  )
  const saved = keep.filter((k) => !['reward', 'crystals', 'waystone', 'extra'].includes(k))
  if (reroll) saved.splice(saved.indexOf('reroll'), 1)
  let advice = 'Place the cards in order. Check the result in game before confirming.'
  if (plan.extension) {
    advice = {
      reconnect: 'This move reconnects isolated tiles to the entrance.',
      bonus: 'This room adds a bonus without making a loop.',
      space: 'This Path opens space for another room next turn.',
    }[plan.extension]
  } else if (!moves && state.hand.length) {
    advice =
      state.strategy === 'optimal'
        ? 'No placement improved the route score. Try Efficient to look for a single useful move.'
        : 'Leave the board as it is. No useful placement found.'
    if (plan.noPlacement) advice = 'No placement found. Check the board and the exits on your Path cards.'
    if (!reroll)
      advice += ' To run without placing a card, hold Ctrl and click Run Temple, or confirm on controller.'
  } else if (!moves) advice = 'No room cards selected. Check your medallions before confirming.'
  return `<h2>Turn ${state.turn} plan</h2>${strategySwitch()}<p aria-live="polite">${advice}</p>
  ${moves}${spend}
  ${conversions.length ? `<p><strong>Room changes</strong> · ${conversions.join(' · ')}</p>` : ''}
  ${plan.skipped.length ? `<p><strong>Skip</strong> · ${plan.skipped.map((i) => name(state.hand[i])).join(' · ')}</p>` : ''}
  ${reroll ? `<p>${moves ? 'Place the numbered cards first. ' : ''}Use Puhuarte to reroll the remaining cards, then enter the new choices.</p>${button('reroll', 'Record reroll', 'small')}` : ''}
  ${keep.includes('crystals') ? '<p><strong>Xopec</strong> · Use below 60 crystal capacity.</p>' : ''}
  ${keep.includes('waystone') ? '<p><strong>Zantipi</strong> · Use if you can handle another random Waystone modifier.</p>' : ''}
  ${keep.includes('extra') ? '<p><strong>Estazunti</strong> · Save for an extra restricted card after defeating the Architect.</p>' : ''}
  ${keep.includes('reward') ? '<p><strong>Hayoxi</strong> · Save for an unwanted restricted reward.</p>' : ''}
  ${keep.some((k) => ['reward', 'crystals', 'waystone', 'extra'].includes(k)) ? '<p>Remove any of these you spend in Manage after the turn.</p>' : ''}
  ${saved.length ? `<p><strong>Keep</strong> · ${saved.map(titleOf).join(', ')}</p>` : ''}
  ${changes ? `<div class="delta"><strong>Estimated change</strong>${changes}</div>` : ''}
  <div class="cta pair">${button('back', icon('back') + ' Cards', 'secondary')}${button('confirm', icon('check') + ' Confirm turn', 'primary')}</div>`
}
$('#nav').innerHTML =
  button('guide', icon('guide') + '<span>Quick guide</span>', 'navbtn', 'aria-label="Quick guide"') +
  tool('menu', 'menu', 'Temple menu')
app.innerHTML = `<section class="map panel" aria-label="Temple board">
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
  </section><section class="panel controls"></section>`
function render() {
  const focus = document.activeElement
  const scroll = $('.controls .picker')?.scrollTop || 0
  if (state.phase === 'review' && !plan) calculate('plan')
  if (plan && view === 'goal' && !goal) calculate('goal')
  renderBoard()
  const box = $('.viewport')
  if (box.classList.contains('enlarged') !== enlarged) {
    box.classList.toggle('enlarged', enlarged)
    if (enlarged)
      box.scrollTo((box.scrollWidth - box.clientWidth) / 2, (box.scrollHeight - box.clientHeight) / 2)
  }
  update(
    $('.controls'),
    `${steps()}<div class="content">${{ setup, plan: planning, review }[state.phase]()}</div>`,
  )
  const status = $('#save')
  status.classList.toggle('unsaved', storageError)
  status.textContent = storageError ? 'Could not save. Keep this tab open.' : 'Saved on this device'
  if (scroll && $('.controls .picker')) $('.controls .picker').scrollTop = scroll
  if (focus?.dataset.act && !focus.isConnected)
    document.querySelector(`[data-act="${focus.dataset.act}"]`)?.focus({ preventScroll: true })
}
function dialog(title, html) {
  modal.innerHTML = `<div class="row"><h2 id="dialogtitle">${title}</h2>${tool('close', 'close', 'Close')}</div>${html}<div role="alert" id="error"></div>`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function assign(i, c) {
  if (i === 76 && !(c?.id === 'path' && c.mask & 4)) return notify('E9 needs a Path with a southwest exit.')
  const board = editTile(state.board, i, c)
  if (c?.id === 'architect') brush = null
  modal.close()
  change({ board })
}
function choosePath(action, current) {
  const entrance = action === 'oriented' && editing === 76
  const connected = current ? linked(state.board, editing).map(coord).join(', ') : ''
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
    `<p>${entrance ? 'Keep the southwest exit open for the entrance.' : 'Match the diagonal exits shown on your card.'}</p><div class="pathlist">${options}</div>${connected ? `<p>Connected to ${connected}.</p>` : ''}${current ? editControls(current) : ''}`,
  )
}
function inspect(i) {
  const b = preview(),
    c = b[i]
  if (!c) {
    notify('Empty tile ' + coord(i))
    return
  }
  if (!locked() && c.id === 'path') return choosePath('oriented', c)
  const r = rooms[c.id]
  const bonus = Object.entries(r.tiers[c.t - 1])
    .map(([k, v]) => `<div class="row"><span>${labels[k]}</span><strong>${percent(v)}</strong></div>`)
    .join('')
  dialog(
    coord(i) + ' · ' + name(c),
    `<div class="room-info">${glyph(c.id, c.mask)}<p>${r.description}</p></div>${bonus}<p>Connected to ${linked(b, i).map(coord).join(', ') || 'no adjacent rooms'}.</p>${c.locked ? '<p>Protected for the next destabilisation.</p>' : ''}${!locked() ? editControls(c) : ''}`,
  )
}
function editControls(c) {
  if (editing === 76) return ''
  return `${tierRow(c, 'level')}
    ${c.id === 'path' ? '' : button('convert', glyph('path') + ' Turn into a Path', 'small convert')}
    <div class="pair">${button('delete', 'Remove', 'secondary')}${button('replace', 'Replace', 'primary')}</div>`
}
function showMedals() {
  dialog(
    'Medallions · ' + state.inventory.length + ' / 6',
    `<p>Tap to add a drop. Remove spent medallions with the minus button.</p>${Object.entries(medallions)
      .map(([k, [label, help]]) => {
        const n = state.inventory.filter((x) => x.split(':')[0] === k).length
        return `<div class="medrow">${button('med:' + k, medal(k) + `<span>${label}<small>${help}</small></span>`, 'addmed', state.inventory.length >= 6 ? 'disabled' : '')}${tool('subtract:' + k, 'minus', 'Remove ' + label, !n)}<b>${n}</b>${tool('med:' + k, 'plus', 'Add ' + label, state.inventory.length >= 6)}</div>`
      })
      .join('')}${button('close', 'Done', 'primary')}`,
  )
}
function addMed(k) {
  if (state.inventory.length >= 6) return
  change({ inventory: [...state.inventory, k] })
  showMedals()
}
function handAdd(c) {
  modal.close()
  if (state.hand.length >= 12) return notify('Remove a card before adding more.')
  change({ hand: [...state.hand, c] })
}
function showStats() {
  const sums = totals(preview())
  const rows = Object.entries(sums)
    .map(([k, v]) => `<div class="row"><span>${labels[k]}</span><strong>${percent(v)}</strong></div>`)
    .join('')
  dialog(
    'Temple modifiers',
    `<p>Estimated bonuses from rooms connected to E9. Repeated bonuses diminish after three copies. The game applies its own rounding.</p>${rows || '<p>Connect a room to see its effects here.</p>'}<p>These bonuses do not predict currency drops.</p>`,
  )
}
function showGuide() {
  dialog(
    'Quick guide',
    `<h3>1. Match your temple</h3><p>Start at E9, just up and right from the entrance. Tap a tile to set its room and tier. Include the Architect. Tap a Path to match its exits. Zoom in for a closer look.</p>
  <h3>2. Enter your cards</h3><p>Lock the layout to prevent accidental edits. Add each card you drew, including duplicates. Open Manage under Medallions to add your drops.</p>
  <h3>3. Solve the turn</h3><p>Follow the numbers on the board. You can leave cards unused. They expire when you run the temple. Check the moves in game before you confirm. Future route shows what you could build over later turns.</p>
  <h3>4. Update after a run</h3><p>The grid stays 9 × 9. Select Update after run to erase lost tiles, change tiers or move the Architect. If a room became a Path, tap it and match the exits. Check accessible reward rooms after each run.</p>
  <h3>How the solver ranks moves</h3><p>Both modes compare a limited set of moves. Optimal can skip a whole hand. Efficient then looks for one move that adds a bonus, opens space or reconnects tiles. The solver favors long routes, rare monsters, pack count, effectiveness and item rarity. It cannot predict drops, assassinations or destabilisation.</p>
  ${button('close', 'Got it', 'primary')}`,
  )
}
function commitTurn(reroll) {
  const inventory = state.inventory.filter((_, i) => !plan.spend.some((s) => s.n === i))
  if (reroll) inventory.splice(inventory.indexOf('reroll'), 1)
  const hand = reroll
    ? plan.skipped.map((i) => state.hand[i]).filter((c) => ['access', 'reward'].includes(c.id))
    : []
  const board = plan.board.map((c) => (c && !reroll ? tile(c.id, c.t, c.mask) : c))
  change({ board, inventory, hand, turn: state.turn + Number(!reroll), phase: 'plan' })
  reveal(reroll ? '.controls' : '.map')
  notify(reroll ? 'Enter your new cards.' : 'Turn saved. Update the board after your run.')
}
function act(action) {
  const [a, x] = action.split(':'),
    i = Number(x)
  switch (a) {
    case 'zoom':
      enlarged = !enlarged
      return render()
    case 'undo':
      return historyStep(undo, redo)
    case 'redo':
      return historyStep(redo, undo)
    case 'menu':
      return dialog(
        'Temple menu',
        `<div class="menulist">${button('guide', icon('guide') + ' Quick guide')}${button('demo', icon('example') + ' Try example')}${button('reset', icon('reset') + ' New temple')}</div>`,
      )
    case 'close':
      return modal.close()
    case 'guide':
      return showGuide()
    case 'demo':
    case 'reset':
      return dialog(
        a === 'demo' ? 'Try a sample turn?' : 'Start a new temple?',
        `<p>${a === 'demo' ? 'Load a sample layout with six cards and two medallions. Lock it to try the solver.' : 'Clear the layout, cards and medallions.'} This replaces your current save. Undo brings it back until you reload.</p><div class="pair">${button('close', 'Cancel', 'secondary')}${button('load:' + a, a === 'demo' ? 'Load example' : 'New temple', 'primary')}</div>`,
      )
    case 'load':
      modal.close()
      brush = null
      enlarged = false
      change({ ...(x === 'demo' ? demo() : initial()), strategy: state.strategy })
      return reveal('.map')
    case 'stats':
      return showStats()
    case 'gaps':
      return dialog(
        'Disconnected rooms',
        '<p>These tiles have no route from E9. Check the room types and add missing Paths. The solver counts only connected rooms.</p><p>' +
          preview()
            .map((c, j) => (c && c.id !== 'architect' && !reachable(preview()).has(j) ? coord(j) : ''))
            .filter(Boolean)
            .join(', ') +
          '</p>',
      )
    case 'edit':
      change({ phase: 'setup' })
      return reveal('.map')
    case 'lock':
      if (state.board[76]?.id !== 'path' || !(state.board[76].mask & 4))
        return notify('Place a Path with a southwest exit at E9 first.')
      brush = null
      change({ phase: 'plan' })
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
    case 'cell':
      editing = i
      if (locked()) return inspect(i)
      if (brush?.id === 'erase') return assign(i, null)
      if (state.board[i]) return inspect(i)
      if (brush) return assign(i, brush)
      return act('replace')
    case 'inspect':
      return inspect(i)
    case 'level':
      return assign(editing, { ...state.board[editing], t: i })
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
      modal.querySelector('.tier').outerHTML = tierRow(temp, 'chooseTier')
      return
    case 'place':
      return assign(editing, temp)
    case 'oriented':
      if (editing === 76 && !(i & 4)) {
        $('#error').textContent = 'Choose a Path with a southwest exit for E9.'
        return
      }
      return assign(editing, tile('path', 1, i))
    case 'offer':
      return x === 'path' ? choosePath('pathOffer') : handAdd(tile(x))
    case 'pathOffer':
      return handAdd(tile('path', 1, i))
    case 'remove':
      return change({ hand: state.hand.filter((_, n) => n !== i) })
    case 'clear':
      return change({ hand: [] })
    case 'medals':
      return showMedals()
    case 'med':
      if (x === 'add')
        return dialog(
          'Which room is on Uromoti?',
          picker(
            offered.filter((k) => k !== 'path'),
            'added',
          ),
        )
      return addMed(x)
    case 'added':
      return addMed('add:' + x)
    case 'removeMed':
      return change({ inventory: state.inventory.filter((_, n) => n !== i) })
    case 'subtract': {
      const n = state.inventory.findLastIndex((k) => k.split(':')[0] === x)
      act('removeMed:' + n)
      return showMedals()
    }
    case 'strategy':
      if (x === state.strategy) return
      return change({ strategy: x })
    case 'solve':
      enlarged = false
      change({ phase: 'review' })
      return reveal('.map')
    case 'view':
      view = x
      render()
      return reveal('.map')
    case 'back':
      change({ phase: 'plan' })
      return reveal('.controls')
    case 'confirm':
    case 'reroll':
      return commitTurn(a === 'reroll')
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (el && !el.disabled) act(el.dataset.act)
  if (e.target === modal) {
    const r = modal.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close()
  }
})
document.addEventListener('keydown', (e) => {
  if (modal.open) return
  if (e.key === 'Escape') {
    brush = null
    render()
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    act(e.shiftKey ? 'redo' : 'undo')
  }
  const focused = e.target.closest('.cell')
  if (!focused || !e.key.startsWith('Arrow')) return
  const i = Number(focused.dataset.act.split(':')[1])
  if ((e.key === 'ArrowLeft' && i % 9 === 0) || (e.key === 'ArrowRight' && i % 9 === 8)) return
  const next = i + ({ ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0)
  e.preventDefault()
  const destination = document.querySelector(`[data-act="cell:${next}"]`)
  if (destination) {
    focused.tabIndex = -1
    destination.tabIndex = 0
    destination.focus()
  }
})
render()
