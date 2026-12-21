const drawings = {
  undo: 'M8 4 3 9l5 5M3 9h10a7 7 0 0 1 0 14h-3',
  redo: 'm16 4 5 5-5 5m5-5H11a7 7 0 0 0 0 14h3',
  reset: 'M3 4v6h6M4 9a9 9 0 1 1 0 7',
  guide: 'M12 6Q6 3 2 5v15q4-2 10 1 6-3 10-1V5q-4-2-10 1v15',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'm5 5 14 14M5 19 19 5',
  check: 'm4 12 5 5 11-11',
  next: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  edit: 'm4 15-1 6 6-1L21 8l-5-5Zm9-9 5 5',
  erase: 'm3 13 10-10 8 8-10 10H9Zm5-5 8 8m-6 5h11',
  stats: 'M4 20V9m8 11V3m8 17v-7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  medal: 'm6 2 6 8 6-8M4 2l5 8m11-8-5 8m3 5a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-6-2v4m-2-2h4',
  down: 'm6 9 6 6 6-6',
  spark: 'm12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  example: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5',
  info: 'M12 11v6m0-10v.4M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
}
export function icon(k) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${drawings[k]}"/></svg>`
}
const motifs = {
  garrison: ['e2ad6d', 'M6 5h5v5h4V5h4v5h4V5h5v10l-3 3 2 11H7l2-11-3-3Zm1 10h20M14 29v-7q3-5 6 0v7'],
  armoury: ['86b9d2', 'm17 3 12 5-2 13-10 10L7 21 5 8Zm0 4v19m-8-15 8-4 8 4-2 8-6 7-6-7Z'],
  commander: ['ed8374', 'M5 6 12 12 17 4l5 8 7-6-3 12-2 9-7 4-7-4-2-9Zm4 10h16M11 20l4 2m8-2-4 2m-2-4v9'],
  spymaster: ['9ece9e', 'M9 26 5 21l4-11 8-7 8 7 4 11-4 5-8 5Zm-1-9 9-5 9 5-3 7-6 4-6-4Zm4 1 3 2m7-2-3 2'],
  smithy: ['e89a68', 'M3 10h28l-4 7-6 1-2 5 7 4v2H8v-2l7-4-2-5H8Zm4 4h19M17 2v5m-6-3 2 3m10-3-2 3'],
  alchemy: ['75c9ac', 'M12 4h10m-8 0v9L5 26l2 4h20l2-4-9-13V4M10 20l6-1 8 2m-10 4h1m5-2h1'],
  legion: ['ecc57a', 'M8 30V4m1 2h18l-4 8 4 8H9m9-13 3 5-3 5-4-5Z'],
  transcendent: ['8ac7f0', 'M8 30V4m1 2h18l-4 8 4 8H9m2-8 6-5 5 5-5 5Z'],
  synth: ['77c7cd', 'M7 4c0 14 20 12 20 26M27 4c0 14-20 12-20 26M8 7h18M12 12h10m-10 10h10M8 27h18'],
  surgeon: ['dd869c', 'M17 3C13 12 7 15 7 21a10 10 0 0 0 20 0c0-6-6-9-10-18Zm0 12v11m-5-6h10'],
  golem: ['b998df', 'M8 7 17 3l9 4 4 11-5 9-8 4-8-4-5-9Zm1 5 5 3 3-4 3 4 5-3m-14 6 3 1m9-1-3 1m-7 6h8'],
  thaumaturge: [
    'b79be9',
    'm17 3 5 7 8 1-4 8 2 8-11-2-11 2 2-8-4-8 8-1ZM7 17q10-11 20 0-10 11-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  ],
  corruption: ['e47880', 'M17 2 28 13l-3 10-8 9-8-9-3-10Zm0 6-5 8 5 10 5-10ZM6 13l6 3m10 0 6-3'],
  sacrifice: ['ef8b81', 'M6 12h22Q27 22 17 22T6 12Zm11 10v6m-7 1h14M17 3l-2 4 2 2 2-2Z'],
  generator: ['f1c66d', 'M19 2 6 19h10l-2 13 14-19H17Zm-7 3-8 7m18 17 8-8'],
  vault: ['e7c078', 'M4 14q0-8 8-8h10q8 0 8 8v13H4Zm0 2h26M9 7v20M25 7v20m-10-13h4v6h-4Z'],
  architect: ['e1ab79', 'm17 3 13 24H4Zm0 7 6 13H11ZM3 30h28M3 10l5 4m23-4-5 4'],
  access: ['daa2a5', 'M4 29h26M8 28V14q9-17 18 0v14m-13 0V15q4-8 8 0v13M17 2v4'],
  reward: ['badf9b', 'M4 13h26v6H4Zm3 6h20v10H7Zm10-6v16m0-16Q0 8 9 5q6-2 8 8 2-10 8-8 9 3-8 8'],
  sacrificial: ['eb9696', 'm8 7 20 20m-20 0L28 7M5 12l7-7m10 0 7 7M17 2v5'],
}
export function glyph(id, mask = 15) {
  if (id === 'path') {
    const d = ['M17 17V2', 'M17 17h15', 'M17 17v15', 'M17 17H2'].filter((_, i) => mask & (1 << i)).join('')
    return `<svg class="glyph" aria-hidden="true" viewBox="0 0 34 34"><path d="${d}" stroke="#bfb5a1" stroke-width="7"/><path d="${d}" stroke="#4b453a" stroke-width="3"/><path fill="#ead5a6" d="m17 11 6 6-6 6-6-6Z"/></svg>`
  }
  const [h, d] = motifs[id]
  return `<svg class="glyph" aria-hidden="true" viewBox="0 0 34 34" style="color:#${h}"><path d="${d}" stroke="currentColor" fill="currentColor" fill-opacity=".16" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd"/></svg>`
}
