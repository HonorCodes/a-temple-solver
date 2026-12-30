import { adj } from './connections.mjs'

const routes = {
  A1: 'F9 G9 H9 I9 I8 I7 I6 I5 H5 G5 F5 E5 D5 C5 C4 C3 D3 E3 F3 G3 H3 I3 I2 I1 H1 G1 F1 E1 D1 C1 B1',
  A2: 'F9 G9 H9 I9 I8 I7 I6 I5 H5 G5 F5 E5 D5 C5 C4 C3 D3 E3 F3 G3 H3 I3 I2 I1 H1 G1 F1 E1 D1 C1 B1 A1',
  A3: 'F9 G9 H9 I9 I8 I7 I6 I5 H5 G5 F5 E5 D5 C5 C4 C3 D3 E3 F3 G3 H3 I3 I2 I1 H1 G1 F1 E1 D1 C1 B1 A1 A2',
  A4: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 D1 C1 C2 C3 D3 E3 F3 G3 G4 G5 F5 E5 D5 C5 B5 A5',
  B1: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 D1 D2 D3 E3 F3 G3 G4 G5 F5 E5 D5 C5 B5 B4 B3 B2',
  B2: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 D1 D2 D3 E3 F3 G3 G4 G5 F5 E5 D5 C5 C4 B4 B3',
  B3: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 D1 D2 D3 E3 F3 G3 G4 G5 F5 E5 D5 D6 C6 B6 B5 B4',
  B4: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 D1 C1 C2 C3 D3 E3 F3 G3 G4 G5 F5 E5 D5 C5 B5',
  C1: 'F9 G9 H9 I9 I8 I7 I6 I5 H5 G5 F5 E5 D5 C5 B5 B4 B3 C3 D3 E3 F3 G3 H3 I3 I2 I1 H1 G1 F1 E1 D1',
  C2: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 E2 E3 F3 G3 G4 G5 F5 E5 D5 D6 C6 B6 B5 B4 C4 C3',
  C3: 'D9 C9 B9 A9 A8 A7 A6 A5 A4 A3 A2 A1 B1 C1 D1 E1 F1 G1 H1 I1 I2 I3 I4 H4 G4 G3 F3 E3 E4 E5 D5 C5 C4',
  C4: 'D9 C9 B9 A9 A8 A7 A6 A5 A4 A3 A2 A1 B1 C1 D1 E1 F1 G1 H1 I1 I2 I3 H3 H4 H5 G5 F5 F4 F3 E3 D3 C3',
  D1: 'F9 G9 H9 I9 I8 I7 I6 I5 H5 G5 F5 E5 D5 C5 B5 B4 B3 C3 D3 E3 F3 G3 H3 I3 I2 I1 H1 G1 F1 E1',
  D2: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 F2 F3 G3 G4 G5 F5 E5 E4 D4 C4 B4 B3 B2 C2',
  D3: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 D1 C1 B1 B2 B3 B4 B5 C5 D5 E5 F5 G5 G4 G3 F3 E3',
  D4: 'D9 C9 B9 A9 A8 A7 A6 A5 A4 A3 A2 A1 B1 C1 D1 E1 F1 G1 H1 I1 I2 I3 I4 I5 H5 G5 G4 G3 F3 E3 D3',
  E2: 'D9 C9 B9 A9 A8 A7 A6 A5 A4 A3 A2 A1 B1 C1 C2 C3 C4 C5 D5 E5 F5 F6 G6 H6 H5 H4 G4 G3 F3 E3',
  E3: 'D9 C9 B9 A9 A8 A7 A6 A5 A4 A3 A2 A1 B1 C1 D1 E1 F1 G1 H1 H2 H3 H4 H5 G5 F5 E5 D5 C5 C4 C3 D3',
  E4: 'F9 G9 H9 I9 I8 I7 I6 I5 I4 I3 I2 I1 H1 G1 F1 E1 D1 C1 B1 A1 A2 A3 A4 A5 A6 B6 C6 C5 C4 C3 D3 E3',
}

const tileAt = (cell) => 'ABCDEFGHI'.indexOf(cell[0]) + 9 * (cell[1] - 1)
const mirrored = (i) => i + 8 - 2 * (i % 9)
const byArchitect = new Map()
for (const [cell, tiles] of Object.entries(routes)) {
  const route = tiles.split(' ').map(tileAt)
  for (const [boss, way] of [
    [tileAt(cell), route],
    [mirrored(tileAt(cell)), route.map(mirrored)],
  ])
    byArchitect.set(boss, [...(byArchitect.get(boss) ?? []), way])
}

export const routesTo = (boss) => byArchitect.get(boss) ?? []

const searchBudget = 650
const byHeading = adj.map((near, i) =>
  Object.fromEntries(
    near.map((previous) => [
      previous,
      near
        .filter((j) => j !== previous)
        .sort(
          (a, b) => adj[a].length - adj[b].length || Number(b - i === i - previous) - Number(a - i === i - previous),
        ),
    ]),
  ),
)

export function freeRoute(board, boss, taken, reserved, arm) {
  const tip = arm.tiles.at(-1) ?? arm.from
  const blocked = new Uint8Array(81)
  for (const i of taken) if (i !== tip) for (const j of adj[i]) blocked[j]++
  const way = []
  let best = []
  let budget
  function visit(i, previous) {
    if (blocked[i] || board[i] || reserved.has(i) || taken.has(i)) return
    way.push(i)
    if (adj[i].includes(boss)) {
      if (way.length > best.length) best = way.slice()
    } else if (--budget > 0) {
      for (const j of adj[previous]) blocked[j]++
      const choices = byHeading[i][previous]
      for (const j of choices) if (budget > 0) visit(j, i)
      for (const j of adj[previous]) blocked[j]--
    }
    way.pop()
  }
  for (const i of adj[tip]) {
    budget = searchBudget
    visit(i, tip)
  }
  return best
}
