import test from 'node:test'
import assert from 'node:assert/strict'
import { adj, coord, reachable, start, tile } from './engine.mjs'
import { findSnake } from './snake.mjs'
import { initial, planTurn } from './state.mjs'

function temple(mirror) {
  const board = start()
  const rooms = `H4:architect B5:thaumaturge A6:sacrifice B6:generator:3 C6:garrison E6:vault F6:smithy:2
    A7:thaumaturge B7:path C7:path D7:smithy:2 E7:path F7:golem B8:garrison C8:path:1:11 D8:path
    E8:path F8:path:1:10 D9:path F9:golem G9:smithy:2`
  for (const entry of rooms.split(/\s+/)) {
    const [cell, id, tier = 1, mask = 15] = entry.split(':')
    const x = 'ABCDEFGHI'.indexOf(cell[0])
    board[9 * (cell[1] - 1) + (mirror ? 8 - x : x)] = tile(id, +tier, +mask)
  }
  return board
}

test('the Future route extends the two standing rooms and keeps the other side of the temple', () => {
  for (const mirror of [false, true]) {
    const board = temple(mirror)
    const state = { ...initial(), board, atlasReady: true, inventory: [] }
    const { arms, boss } = findSnake(board)
    const arm = arms.find(({ tiles }) => adj[boss].includes(tiles.at(-1)))
    assert.deepEqual(arm.tiles.slice(0, 3).map(coord), mirror ? ['D9', 'C9', 'B9'] : ['F9', 'G9', 'H9'])
    assert.ok(arm.tiles.length >= 29)
    for (const [k, i] of arm.tiles.entries()) {
      assert.equal(adj[i].includes(boss), k === arm.tiles.length - 1)
      if (k > 1) assert.ok(!arm.tiles.slice(0, k - 1).some((j) => adj[i].includes(j)))
    }
    const future = planTurn({ ...state, hand: null })
    for (const [i, room] of board.entries()) if (room) assert.equal(future.board[i]?.id, room.id, coord(i))
    assert.ok(reachable(future.board).has(boss))
    assert.equal(future.steps[0].i, arm.tiles[2])
    const turn = planTurn({ ...state, hand: [tile('armoury')] })
    assert.equal(turn.moves[0].i, future.steps[0].i)
  }
})

test('a distant vault leaves the opening move alone while the next tile is free', () => {
  const board = start().with(32, tile('architect')).with(2, tile('vault'))
  const turn = planTurn({ ...initial(), atlasReady: true, board, hand: [tile('armoury')] })
  assert.equal(coord(turn.moves[0].i), 'F9')
})
