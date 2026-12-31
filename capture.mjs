import { rooms, medallionRooms, offered } from './rooms.mjs'
import { medallions } from './state.mjs'
import { coord, minimum, paths, pathName, tile } from './engine.mjs'
import { icon, glyph, medal } from './icons.mjs'
import { storedTile } from './capture-state.mjs'
import { printOf, understand } from './capture-story.mjs'

const action = (value, label, cls = '', attr = '') =>
  `<button type="button" class="${cls}" data-shot="${value}" ${attr}>${label}</button>`
const tooMany = 15
const formats = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/bmp']
const accepted = formats.join(',')
const problems = {
  picture: 'This file doesn’t open as a picture. Save it as a PNG or JPEG.',
  icons: 'The room icons didn’t load. Check your connection and try again.',
  hidden: 'Your browser scrambles pictures to stop tracking. Allow canvas for this page or use another browser.',
  small: 'This picture is too small to read. Use the original, not a preview.',
  unclear: 'Many tiles are hard to read. Use the original screenshot and turn HDR off.',
  cropped: 'Your card list is cut off. Show the whole Temple Console and paste again.',
  odd: 'This doesn’t fit your temple. Check that the whole console is in the picture, then paste again.',
}
let dispose

export function openCapture({ now, file, atConsole, modal, dialog, titleOf, roman, apply, notify, folder }) {
  dispose?.()
  const session = new AbortController()
  const { signal } = session
  let worker,
    result,
    print,
    source,
    current,
    reading = 0
  dispose = () => {
    session.abort()
    worker?.terminate()
    if (source) URL.revokeObjectURL(source)
    dispose = null
  }
  modal.addEventListener(
    'close',
    () => {
      if (modal.open) return
      if (current) notify('This screenshot wasn’t used. Paste it again to continue.')
      dispose?.()
    },
    { signal },
  )
  function show(title, html) {
    dialog(title, '<div class="capture">' + html + '</div>')
    modal.scrollTop = 0
    modal.querySelector('#shotType, [data-shot]')?.focus({ preventScroll: true })
    const followed = modal.querySelector('.capture-follow strong')
    if (followed) followed.textContent = folder.name
  }
  function start(message = '') {
    current = null
    show(
      'Paste screenshot',
      `
      <div class="capture-drop">
        ${icon('camera')}
        <strong>Paste or drop a screenshot of ${atConsole ? 'the Architect’s console' : 'the Temple Console'}</strong>
        <span>${atConsole ? 'Select a card in game first so the tiles light up.' : 'Keep the entrance or Atziri in view. Select a Path card in game if you have one.'}</span>
      </div>
      ${message ? '<p role="alert" class="warning">' + message + '</p>' : ''}
      <div class="capture-actions">
        ${navigator.clipboard?.read ? action('clipboard', icon('clipboard') + ' Use clipboard', 'secondary') : ''}
        ${action('upload', icon('upload') + ' Upload screenshot', 'primary')}
      </div>
      <input type="file" hidden accept="${accepted}">
      <p class="capture-note">Processed on this device. Images aren’t saved.</p>
      ${
        !folder
          ? ''
          : folder.name
            ? `<p class="capture-follow" role="status">${icon('folder')}<span>Following <strong></strong>. New screenshots are read as they appear.</span>${action('follow', 'Stop', 'small')}</p>`
            : `<p class="capture-follow">${icon('folder')}<span>Using a screenshot hotkey? Pick the folder it saves to and skip the paste.</span>${action('follow', 'Follow a folder', 'small')}</p>`
      }`,
    )
  }
  async function clipboard() {
    const attempt = ++reading
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const type = item.types.find((t) => formats.includes(t))
        if (!type) continue
        const blob = await item.getType(type)
        if (!signal.aborted && attempt === reading) read(blob)
        return
      }
      if (!signal.aborted && attempt === reading) start('Copy a screenshot first, or choose a file.')
    } catch {
      if (!signal.aborted && attempt === reading)
        start('Clipboard unavailable. Paste with Ctrl+V or choose a file.')
    }
  }
  function read(blob) {
    reading++
    if (!formats.includes(blob.type)) return start(problems.picture)
    if (blob.size > 150 * 1024 * 1024)
      return start('This file is over 150 MB. Crop it to the game or save it as a JPEG.')
    show(
      'Reading screenshot',
      '<div class="capture-reading" role="status">Looking for tiles, cards and medallions…</div>',
    )
    const failed = (problem) => {
      worker?.terminate()
      start(problems[problem] ?? 'Couldn’t read this picture. Reload the page and try again.')
    }
    try {
      worker = new Worker(new URL('./capture-worker.mjs', import.meta.url), { type: 'module' })
      worker.onerror = failed
      worker.onmessage = ({ data }) => {
        worker.terminate()
        if (data.error) return failed(data.error)
        source = URL.createObjectURL(blob)
        received(data)
      }
      worker.postMessage(blob)
    } catch {
      failed()
    }
  }
  function received(data) {
    result = data
    if (!data.rewards) {
      if (!data.board && !data.hand && !data.inventory) return start(boardProblem(data))
      if (data.hand?.partial) return start(problems.cropped)
      if (data.uncertain.length > tooMany) return start(data.width < 700 ? problems.small : problems.unclear)
    }
    if (data.inventory?.partial) result.inventory = null
    print = printOf(picture())
    finish()
  }
  const picture = () => ({ ...result, hand: result.hand?.items ?? null, inventory: result.inventory?.items ?? null, print })
  function finish() {
    const { state, plan } = now()
    const story = understand(state, plan, picture())
    if (story?.ask) return edit(...story.ask[0], story.ask.length)
    if (!story) return start(result.rewards ? consoleProblem(result) : result.board ? problems.odd : problems.cropped)
    current = null
    modal.close()
    apply(story.next, {
      note: story.note,
      plan: story.plan,
      alert: story.next.encounter ? rewardNote(result, story.next) : '',
    })
  }
  function boardProblem({ width }) {
    return width < 700 ? problems.small : 'No temple found. Show the whole board with Atziri or the entrance in view.'
  }
  function consoleProblem(data) {
    if (!data.board) return boardProblem(data)
    if (now().state.consoleUsed) return 'You already used this console. Paste again once the run is over.'
    return 'The Architect isn’t connected on your board. Check your layout, then paste again.'
  }
  function rewardNote({ rewards, hidden, uncertain }, { encounter }) {
    const unread = rewards?.items.flatMap((c, i) => (c ? [] : [i + 1])) ?? []
    if (!encounter.cards.length) return 'No offered cards found. Tap the ones you see.'
    if (!encounter.tiles.length)
      return 'No lit tiles found. Select a card in game and paste again, or mark them yourself.'
    if (rewards?.partial) return 'The card list is cut off. Check for missing cards.'
    if (unread.length) return 'Couldn’t read card ' + unread.join(' and ') + '. Tap it in the list.'
    if (hidden.length || uncertain.length) return 'Part of the board is covered. Check for lit tiles there.'
    return ''
  }
  function position(key, i) {
    if (key !== 'board') return result[key].positions?.[i]
    const { x, y, dx, dy } = result.geometry
    return {
      x: x + ((i % 9) - Math.floor(i / 9)) * dx,
      y: y + ((i % 9) + Math.floor(i / 9)) * dy,
      size: dx * 2,
    }
  }
  function edit(key, i, left) {
    const card = key === 'board' ? result.board[i] : result[key].items[i]
    const { state } = now()
    const label = key === 'board' ? coord(i) : key === 'hand' ? 'card ' + (i + 1) : 'medallion ' + (i + 1)
    const ids =
      key === 'board'
        ? i === 76
          ? ['path']
          : Object.keys(rooms).filter((k) => k !== 'sacrificial')
        : [...offered, 'sacrificial']
    const choices =
      key === 'inventory'
        ? [...Object.keys(medallions).filter((k) => k !== 'add'), ...medallionRooms.map((id) => 'add:' + id)]
        : ids
    const id = key === 'inventory' ? card : card?.id
    current = { key, i }
    const option = (id, label) => `<option value="${id}">${label}</option>`
    const options = choices.map((k) => option(k, key === 'inventory' ? titleOf(k) : rooms[k].name))
    show(
      'What’s at ' + label + '?',
      `
      <p>This spot is hard to read.${left > 1 ? ' ' + left + ' left.' : ''}</p>
      <div class="capture-edit">
        <canvas width="140" height="140" aria-label="Original slot"></canvas>
        <label>${key === 'inventory' ? 'Medallion' : 'Room'}<select id="shotType">${option('', 'Choose…')}${options.join('')}</select></label>
      </div>
      <div id="shotDetail"></div>
      <div class="capture-actions">
        ${key === 'board' ? action('clear', 'Empty tile', 'secondary') : ''}
        ${action('save', 'Done', 'primary')}
      </div>
      ${key === 'board' && state.phase !== 'setup' ? action('keep', 'Same as before', 'small') : ''}`,
    )
    const pos = position(key, i)
    const canvas = modal.querySelector('canvas')
    if (pos) {
      const img = new Image()
      img.onload = () => {
        const scale = img.naturalWidth / result.width
        const size = (pos.size || result.geometry?.dx * 2 || 72) * scale
        canvas
          .getContext('2d')
          .drawImage(img, pos.x * scale - size / 2, pos.y * scale - size / 2, size, size, 0, 0, 140, 140)
      }
      img.src = source
    } else canvas.hidden = true
    modal.querySelector('#shotType').value = id || ''
    details(card)
  }
  const wasRebuilt = (card, i) => !!storedTile(now().state, i, card).converted
  const picked = () => Number(modal.querySelector('#shotDetail .active')?.dataset.shot.split(':')[1]) || 0
  function checkPath() {
    const { i } = current
    const mask = picked()
    const source = modal.querySelector('#shotSource')
    modal.querySelector('[data-shot="save"]').disabled = !mask
    if (!source || source.dataset.chosen) return
    const card = { ...tile('path', 1, mask || 15), converted: result.board[i]?.converted }
    source.value = wasRebuilt(card, i) ? 'converted' : 'original'
  }
  function details(card) {
    const { key, i } = current
    const id = modal.querySelector('#shotType').value
    const detail = modal.querySelector('#shotDetail')
    modal.querySelector('[data-shot="save"]').disabled = !id
    if (!id || key === 'inventory') detail.innerHTML = ''
    else if (id === 'path') {
      const masks = paths.filter((m) => key !== 'board' || i !== 76 || m & 4)
      detail.innerHTML =
        '<div class="pathlist">' +
        masks
          .map((m) =>
            action(
              'mask:' + m,
              glyph('path', m),
              card?.mask === m ? 'active' : '',
              `title="${pathName(m)}" aria-label="${pathName(m)}" aria-pressed="${card?.mask === m}"`,
            ),
          )
          .join('') +
        '</div>'
      if (key === 'board' && i !== 76) {
        const row = document.createElement('div')
        row.className = 'capture-edit'
        const label = document.createElement('label')
        label.textContent = 'Path type'
        const source = document.createElement('select')
        source.id = 'shotSource'
        source.add(new Option('Path card', 'original'))
        source.add(new Option('Rebuilt after a run', 'converted'))
        label.append(source)
        row.append(label)
        detail.append(row)
      }
      checkPath()
    } else if (key === 'board' && rooms[id].max > 1) {
      const levels = [1, 2, 3, 4].filter((t) => t >= minimum(id) && t <= rooms[id].max)
      detail.innerHTML =
        '<div class="tier"><span>Tier</span>' +
        levels
          .map((t) =>
            action('tier:' + t, roman[t], card?.t === t ? 'active' : '', `aria-pressed="${card?.t === t}"`),
          )
          .join('') +
        '</div>'
      modal.querySelector('[data-shot="save"]').disabled = !levels.includes(card?.t)
    } else detail.innerHTML = ''
  }
  function finishEdit(mode) {
    const { key, i } = current
    const id = modal.querySelector('#shotType').value
    const value = picked()
    const t = id === 'path' ? 1 : value || 1
    const item = mode === 'clear' ? null : key === 'inventory' ? id : tile(id, t, id === 'path' ? value : 15)
    if (key === 'board') {
      if (item?.id === 'path' && i !== 76) {
        const { converted, proven } = result.board[i] ?? {}
        const rebuilt = modal.querySelector('#shotSource').value === 'converted'
        if (typeof converted === 'boolean' || rebuilt !== wasRebuilt(item, i)) item.converted = rebuilt
        if (!rebuilt && proven) item.proven = true
      }
      if (mode === 'keep') delete result.board[i]
      else result.board[i] = item
      result.uncertain = result.uncertain.filter((j) => j !== i)
    } else result[key].items[i] = item
    finish()
  }
  modal.addEventListener(
    'change',
    (event) => {
      const input = event.target
      if (input.type === 'file' && input.files[0]) read(input.files[0])
      else if (input.id === 'shotType') details()
      else if (input.id === 'shotSource') input.dataset.chosen = true
    },
    { signal },
  )
  modal.addEventListener(
    'click',
    (event) => {
      const hit = event.target.closest('[data-shot]')
      if (!hit || hit.disabled) return
      const [cmd] = hit.dataset.shot.split(':')
      switch (cmd) {
        case 'upload':
          return modal.querySelector('input[type=file]').click()
        case 'clipboard':
          return clipboard()
        case 'follow':
          return folder.toggle()
        case 'mask':
        case 'tier':
          for (const choice of hit.parentNode.querySelectorAll('button')) {
            choice.classList.toggle('active', choice === hit)
            choice.setAttribute('aria-pressed', String(choice === hit))
          }
          if (cmd === 'mask') checkPath()
          else modal.querySelector('[data-shot="save"]').disabled = false
          return
        case 'save':
        case 'keep':
        case 'clear':
          return finishEdit(cmd)
      }
    },
    { signal },
  )
  if (file) read(file)
  else start()
}
