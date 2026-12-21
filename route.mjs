import { future } from './engine.mjs'
self.onmessage = ({ data }) => self.postMessage(future(data))
