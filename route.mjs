import { future, solve } from './engine.mjs'
self.onmessage = ({ data }) =>
  self.postMessage(data.hand ? solve(data.board, data.hand, data.inventory) : future(data.board))
