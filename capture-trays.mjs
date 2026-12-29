import { medallionRooms, offered, restricted } from './rooms.mjs'
import { tile } from './engine.mjs'

const directions = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
]

function diamond({ w, h, g }, x, y, radius) {
  let count = 0
  let edge = 0
  let inside = 0
  for (const [sx, sy] of directions) {
    for (let i = 1; i < 8; i++) {
      const u = (sx * i) / 8
      const v = (sy * (8 - i) * 0.84) / 8
      const col = Math.round(x + u * radius)
      const row = Math.round(y + v * radius)
      if (col < 0 || col >= w || row < 0 || row >= h) continue
      count++
      edge += Math.min(66, g[row * w + col])
      inside += g[Math.round(y + v * radius * 0.84) * w + Math.round(x + u * radius * 0.84)]
    }
  }
  return count >= 14 ? (edge - inside) / count : 0
}

function cardFrame(image, dx, row, left, right) {
  let best = null
  const step = Math.max(1, Math.round(dx / 43))
  for (let y = Math.round(row - dx * 0.12); y <= row + dx * 0.12; y += step) {
    if (y < 0 || y >= image.h) continue
    for (let x = Math.ceil(left); x <= right; x += step) {
      for (let ratio = 1.06; ratio <= 1.16; ratio += 0.025) {
        const score = diamond(image, x, y, dx * ratio)
        if (score > (best?.score ?? 21)) best = { x, y, score, size: 2.2 * dx }
      }
    }
  }
  return best
}

function cardColumn(image) {
  const { w, h } = image
  const candidates = []
  for (let dx = Math.max(17, h / 26); dx < Math.min(w / 2, h / 3.6, 130); dx *= 1.05) {
    const step = Math.max(1, Math.round(dx / 24))
    for (let y = Math.ceil(dx); y < h - dx; y += step) {
      for (let x = Math.ceil(dx * 1.05); x < Math.min(w - dx, dx * 1.6); x += step) {
        const score = diamond(image, x, y, dx * 1.09)
        if (score > 24) candidates.push({ x, y, dx, score })
        if (candidates.length > 2000) return
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score)
  for (const a of candidates.slice(0, 40)) {
    const b = candidates.find(
      (b) =>
        Math.abs(a.x - b.x) < a.dx * 0.1 &&
        Math.abs(a.dx - b.dx) < a.dx * 0.1 &&
        Math.abs(Math.abs(a.y - b.y) - a.dx * 2.07) < a.dx * 0.18,
    )
    if (b) return { dx: Math.abs(a.y - b.y) / 2.07, center: Math.round((a.y + b.y) / 2), x: a.x }
  }
}

function cardFrames(image, geometry) {
  const column = geometry ? { dx: geometry.dx, center: geometry.y + 8 * geometry.dy } : cardColumn(image)
  if (!column) return []
  const { dx, center } = column
  const left = geometry ? 0 : Math.max(0, column.x - dx * 0.16)
  const right = geometry ? geometry.x - 9.75 * dx : column.x + dx * 0.16
  if (left > right) return []
  const centers = []
  for (const i of [-1, 0, 1]) {
    const frame = cardFrame(image, dx, center + i * 1.035 * dx, left, right)
    if (frame) centers.push({ ...frame, i })
  }
  if (!centers.length) return []
  const anchor = centers.reduce((a, b) => (a.score > b.score ? a : b))
  const minX = Math.max(0, anchor.x - dx * 0.13)
  const maxX = Math.min(image.w - 1, anchor.x + dx * 0.13)
  const rows = []
  for (let i = -11; i <= 11; i++) {
    if ((i - anchor.i) % 2) continue
    const frame = i === anchor.i ? anchor : cardFrame(image, dx, center + i * 1.035 * dx, minX, maxX)
    if (frame) rows.push({ ...frame, i })
  }
  return rows
}

function addCovered(slots, center, height) {
  const last = Math.max(...slots.map(({ i }) => Math.abs(i)))
  const missing = Array.from({ length: last + 1 }, (_, n) => 2 * n - last).filter((i) => slots.every((p) => p.i !== i))
  if (missing.length !== 1) return slots
  const [i] = missing
  const { x, size } = slots[0]
  const y = Math.round(center + (i * 1.035 * size) / 2.2)
  if (y < size / 2 || y > height - size / 2) return slots
  return [...slots, { x, y, size, i, covered: true }].sort((a, b) => a.i - b.i)
}

function pathMask({ w, h, g }, { x, y, size }) {
  if (Math.min(x, w - x, y, h - y) < size * 0.27) return null
  let mask = 0
  const radius = size / 4.4
  for (const [bit, [sx, sy]] of directions.entries()) {
    function sample(along, offset) {
      const u = x + (sx * (along + offset) * radius) / 20
      const v = y + (sy * (along - offset) * radius * 0.84) / 20
      return g[Math.round(u) + Math.round(v) * w]
    }
    let peak = 0
    let base = Infinity
    for (let j = 4; j <= 13; j++) {
      let sum = 0
      for (let i = -3; i <= 3; i++) sum += sample(j, i)
      peak = Math.max(peak, sum / 7)
      base = Math.min(base, sum / 7)
    }
    if (peak - base >= 17) continue
    if (peak - base > 10) return null
    for (const side of [-1, 1]) {
      let edge = 0
      for (let i = 6; i <= 11; i++) {
        let line = 0
        for (let j = 6; j <= 12; j++) line += sample(j, i * side)
        edge = Math.max(edge, line / 7)
      }
      if (edge < peak + 8) return null
    }
    mask |= 1 << bit
  }
  return mask & (mask - 1) ? mask : null
}

function slotEdges({ w, g }, x, top, dx) {
  let hits = 0
  for (const sign of [-1, 1]) {
    for (let i = 1; i < 9; i++) {
      const row = (top + Math.round(i * dx * 0.19)) * w
      let edge = 0
      for (let p = Math.floor(dx * 0.83); p <= Math.ceil(dx * 0.98); p++) {
        const col = x + p * sign
        if (col >= 0 && col < w) edge = Math.max(edge, g[row + col])
      }
      const inner = x + Math.round(0.73 * dx) * sign
      if (inner < 0 || inner >= w) continue
      const inside = g[row + inner]
      if (edge > 9 && edge > inside + 3.5) hits++
    }
  }
  return hits
}

function medallionFrames(image, geometry, recognize) {
  const { w, h, g } = image
  const left = geometry
    ? Math.max(0, Math.round(geometry.x + 9 * geometry.dx))
    : Math.max(0, w - Math.min(h, 640))
  const center = geometry ? geometry.y + geometry.dy * 8 : 0
  const d = geometry ? Math.max(2, Math.round(geometry.dx * 0.08)) : 4
  const min = geometry ? Math.max(d, Math.floor(center - geometry.dx)) : d
  const max = geometry ? Math.min(h, center + 6 * geometry.dx) : h
  const rows = []
  for (let j = min; j < max; j++) {
    let start = left
    let gap = 0
    for (let i = left; i <= w; i++) {
      const k = i + w * j
      if (i < w && g[k] - g[k - w * d] > 3.5) {
        gap = 0
        continue
      }
      if (++gap < 2 && i < w) continue
      const width = i - start - 1
      const x = Math.round((start + i - 2) / 2)
      start = i + 1
      const dx = geometry?.dx ?? width / 1.82
      if (dx < 16 || dx > 130 || width < dx * 1.58 || width > dx * 1.99 || j + 1.7 * dx >= h) continue
      if (x < dx * 0.94 || x >= w - dx * 0.94 || slotEdges(image, x, j, dx) < 10) continue
      const y = Math.round(j + 0.73 * dx)
      if (geometry) {
        const line = ((y - center) / dx - 0.54) / 1.035
        if (line < -0.12 || line > 4.12 || Math.abs(line - Math.round(line)) > 0.12) continue
      }
      if (
        !rows.some(
          (p) => Math.abs(p.size - dx * 1.82) < dx * 0.12 && Math.abs(p.y - y) < dx && Math.abs(p.x - x) < dx,
        )
      ) {
        rows.push({ x, y, size: dx * 1.82 })
        if (rows.length > 48) return []
      }
    }
  }
  const aligned = geometry
    ? medalLattice(image, geometry, rows, recognize)
    : rows.filter((p) =>
        rows.some((q) => {
          if (Math.abs(p.size - q.size) > p.size * 0.08) return false
          const gap = Math.abs(p.y - q.y)
          return Math.abs(p.x - q.x) < 0.08 * p.size && Math.abs(gap - p.size * 1.14) < p.size * 0.1
        }),
      )
  if (aligned.length > 6 || aligned.some((row) => Math.abs(row.x - aligned[0].x) > row.size * 2.4)) return []
  return aligned.sort((a, b) => (Math.abs(a.y - b.y) < a.size / 2 ? a.x - b.x : a.y - b.y))
}

function medalLattice(image, { dx, dy, y }, frames, recognize) {
  if (!frames.length) return []
  const center = y + 8 * dy
  const stride = 2.07 * dx
  const line = (p) => Math.round(((p.y - center) / dx - 0.54) / 1.035)
  const rowSets = [0, 1].map((parity) => frames.filter((p) => line(p) % 2 === parity))
  const firstRow = rowSets[0].length >= rowSets[1].length ? 0 : 1
  const slots = rowSets[firstRow]
  const columns = firstRow === 0 ? 2 : 3
  const first = Math.min(...slots.map((p) => p.x))
  const last = Math.max(...slots.map((p) => p.x))
  if (slots.length > 6 || last - first > (columns - 0.8) * stride) return []
  for (let col = 1 - columns; col < columns && slots.length < 6; col++) {
    const x = Math.round(last + col * stride)
    if (x < dx * 0.3 || x >= image.w - dx * 0.3 || x - first > (columns - 0.8) * stride) continue
    for (let row = firstRow; row <= 4; row += 2) {
      const cy = Math.round(center + 0.54 * dx + (row * stride) / 2)
      if (cy < dx * 0.3 || cy >= image.h - dx * 0.3) continue
      if (slots.some((p) => Math.abs(x - p.x) < dx && Math.abs(cy - p.y) < dx)) continue
      const slot = { x, y: cy, size: 1.82 * dx }
      const top = Math.round(cy - 0.73 * dx)
      if (recognize(slot) || (slotEdges(image, x, top, dx) >= 11 && diamond(image, x, cy, 0.78 * dx) > 10))
        slots.push(slot)
    }
  }
  return slots
}

function brightCenter({ g, w, h }, x, y, dx) {
  const radius = Math.max(2, Math.round(dx * 0.19))
  let sum = 0
  for (let i = -radius; i <= radius; i++) {
    for (let j = -radius; j <= radius; j++) sum += g[(y + i) * w + x + j]
  }
  const mean = sum / (2 * radius + 1) ** 2
  let lighter = 0
  let total = 0
  const bound = Math.ceil(dx * 0.87)
  for (let i = -bound; i <= bound; i++) {
    for (let j = -bound; j <= bound; j++) {
      const d = Math.abs(i) / 0.84 + Math.abs(j)
      if (d < 0.5 * dx || d > 0.87 * dx) continue
      if (x + j < 0 || x + j >= w || y + i < 0 || y + i >= h) continue
      lighter += g[(y + i) * w + x + j] > mean
      total++
    }
  }
  return lighter < total * 0.205
}

const bagLines = [[2], [1, 3], [0, 2, 4]]

function incompleteBag(image, geometry, positions) {
  if (!geometry || !positions.length) return true
  if (positions.length === 6) return false
  const { dx, dy, y } = geometry
  const center = y + 8 * dy
  if (center < 1.4 * dx || center + 5.8 * dx >= image.h) return true
  const end = Math.max(...positions.map((p) => p.x))
  const margin = image.w - end
  if (margin < dx * 3.1 && Math.abs(margin - dx * 1.15) > dx * 0.23) return true
  const head = Math.min(...positions.map((p) => p.y)) - 0.54 * dx
  const backdrop = []
  for (let i = Math.max(0, Math.round(head - 2 * dx)); i < head - 1.4 * dx; i++) {
    for (let j = Math.round(end + 0.76 * dx); j < Math.min(image.w, end + 1.07 * dx); j++)
      backdrop.push(image.g[i * image.w + j])
  }
  backdrop.sort((a, b) => a - b)
  const threshold = backdrop[Math.floor(backdrop.length * 0.6)] + 4
  let bright = 0
  let samples = 0
  for (let i = Math.round(head - 1.1 * dx); i < head - 0.5 * dx; i++) {
    for (let j = Math.round(end + 0.76 * dx); j < Math.min(image.w, end + 1.07 * dx); j++) {
      bright += image.g[i * image.w + j] > threshold
      samples++
    }
  }
  if (bright < samples * 0.5) return true
  const rows = bagLines[Math.min(3, positions.length) - 1]
  const slots = [0, 1].flatMap((column) => rows.map((row) => ({ column, row }))).slice(0, positions.length)
  return !slots.every(({ column, row }) =>
    positions.some(
      (p) =>
        Math.abs((end - p.x) / (2.07 * dx) - column) < 0.1 &&
        Math.abs(((p.y - center) / dx - 0.54) / 1.035 - row) < 0.2,
    ),
  )
}

function screenEdges({ w, h }, { x, y, dx }, cards, medals) {
  const slack = 0.3 * dx
  const top = y - 3.16 * dx
  if (top < -slack || top + 20.77 * dx > h + slack) return null
  let half = w / 2
  if (cards.length) half = x - cards[0].x + 5.45 * dx
  else if (medals.length) half = Math.max(...medals.map((p) => p.x)) + 1.16 * dx - x
  const [left, right] = [x - half, x + half]
  return half < 16 * dx || left < -slack || right > w + slack ? null : { left, right }
}

function isPlain({ w, h, pixels }, [left, right], [top, bottom], step) {
  let marks = 0
  let samples = 0
  for (let row = Math.max(0, Math.round(top)); row < Math.min(h, bottom); row += step) {
    for (let col = Math.max(0, Math.round(left)); col < Math.min(w, right); col += step) {
      const k = 4 * (row * w + col)
      if (pixels[k] > 45 && pixels[k] > pixels[k + 2] - 10) marks++
      samples++
    }
  }
  return marks < samples * 0.004
}

function emptyTrays(image, geometry, cards, medals) {
  const edges = geometry && screenEdges(image, geometry, cards, medals)
  if (!edges) return {}
  const { y, dx, dy } = geometry
  const center = y + 8 * dy
  const step = Math.max(1, Math.round(dx / 26))
  const without = (columns, rows) =>
    isPlain(image, columns, rows.map((row) => center + row * dx), step) ? { items: [], partial: false, positions: [] } : null
  return {
    cards: !cards.length && without([edges.left, edges.left + 6.7 * dx], [-7.5, 5]),
    medals: !medals.length && without([edges.right - 4.4 * dx, edges.right], [-1.1, 5]),
  }
}

function tray(items, positions, partial) {
  if (!items.some(Boolean)) return null
  return { items, partial, positions: positions.map(({ x, y, size }) => ({ x, y, size })) }
}

export function readTrays(image, geometry, templates, bestMatch) {
  const rooms = templates.filter((t) => t.kind === 'room').map((t) => ({ ...t, pts: t.smoothed ?? t.pts }))
  const medals = templates.filter((t) => t.kind === 'medal')
  const uromoti = rooms.filter((t) => medallionRooms.includes(t.id))
  const ids = new Map(templates.map((t) => [t.name, t.id]))
  function roomIcon(x, y, dx, types = rooms) {
    const sizes = [0.74, 0.8, 0.86, 0.92, 0.98].map((r) => r * dx)
    const [name, score, , , , , next] = bestMatch(image, types, x, y, sizes, Math.ceil(dx * 0.1))
    return [ids.get(name), score, score - next]
  }
  const frames = cardFrames(image, geometry)
  const cardSlots = geometry && frames.length ? addCovered(frames, geometry.y + 8 * geometry.dy, image.h) : frames
  const partialHand =
    !geometry ||
    !cardSlots.length ||
    cardSlots.some((p, i) => p.i !== 1 - cardSlots.length + 2 * i) ||
    (cardSlots.length < 6 && Math.max(cardSlots[0].y, image.h - cardSlots.at(-1).y) < geometry.dx * 2.1)
  const cards =
    cardSlots.length > 12
      ? []
      : cardSlots.map((position) => {
          if (position.covered) return null
          const { x, y, size } = position
          const [id, score, lead] = roomIcon(x, y, size / 2.2)
          if (score > 0.6) return restricted.includes(id) && lead < 0.05 ? null : tile(id)
          if (score > 0.54) return null
          const mask = pathMask(image, position)
          return mask ? tile('path', 1, mask) : null
        })
  const known = cards.filter(Boolean)
  const rewards = known.filter((c) => restricted.includes(c.id)).length > known.length / 2
  const allowed = rewards ? restricted : [...offered, 'sacrificial']
  const column = tray(
    cards.map((c) => (allowed.includes(c?.id) ? c : null)),
    cardSlots,
    partialHand,
  )
  function readMedallion({ x, y, size }) {
    const dx = size / 1.82
    const sizes = [1.74, 1.8, 1.86, 1.92, 1.98].map((r) => r * dx)
    const [name, score] = bestMatch(image, medals, x, y + 0.17 * dx, sizes, Math.ceil(dx * 0.1))
    if (score < 0.52) return null
    const medal = ids.get(name)
    if (medal === 'add' || medal === 'lock' || medal === 'upgrade') {
      const [id, strength, lead] = roomIcon(x, y, dx, uromoti)
      if (medal === 'add' || !brightCenter(image, x, y, dx))
        return strength > 0.58 && !(lead < 0.04) ? 'add:' + id : null
      if (strength > 0.72 && lead > 0.08) return 'add:' + id
    }
    return score > 0.61 ? medal : null
  }
  const slots = medallionFrames(image, geometry, readMedallion)
  const inventory = slots.map(readMedallion)
  const empty = emptyTrays(image, geometry, cardSlots, slots)
  return {
    hand: rewards ? null : column || empty.cards || null,
    rewards: rewards ? column : null,
    inventory: tray(inventory, slots, incompleteBag(image, geometry, slots)) || empty.medals || null,
  }
}
