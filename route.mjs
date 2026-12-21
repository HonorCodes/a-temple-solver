import { future, solve } from './engine.mjs'
self.onmessage = ({ data }) =>
  self.postMessage(
    data.hand ? solve(data.board, data.hand, data.inventory, data.strategy, data.farm) : future(data.board),
  )
