// Follows a folder of screenshots, so a hotkey screenshot tool can feed the solver with no paste. It uses the
// File System Access API (Chrome, Edge and other Chromium browsers), read only: nothing is written or uploaded.
const pictures = /\.(png|jpe?g|webp|avif|bmp)$/i
const recheck = 200

export const canFollow = () => typeof globalThis.showDirectoryPicker === 'function'

// One look at the folder. `seen` maps each handled file name to the time that copy was saved. Returns the
// newest picture that is new or was saved again, or null. A file the tool is still writing (empty, or saved
// less than `settle` ms ago) waits for the next look. Large folders only check names they haven't seen.
export async function newest(dir, seen, { now = Date.now, settle = 400 } = {}) {
  const entries = []
  for await (const [name, entry] of dir.entries()) if (entry.kind === 'file' && pictures.test(name)) entries.push([name, entry])
  let best = null
  for (const [name, entry] of entries) {
    if (seen.has(name) && entries.length > recheck) continue
    const file = await entry.getFile()
    if (seen.get(name) >= file.lastModified) continue
    if (!file.size || now() - file.lastModified < settle) continue
    seen.set(name, file.lastModified)
    if (!best || file.lastModified > best.lastModified) best = file
  }
  return best
}

// Calls `onFile` with each new screenshot. Pictures already in the folder are not read. Returns `stop` and
// `look`, which checks right away (for when the page becomes visible again). `onStop` is called if the folder
// can no longer be read.
export async function follow(dir, onFile, { every = 1500, onStop = () => {}, wait = setTimeout, ...options } = {}) {
  const seen = new Map()
  await newest(dir, seen, { ...options, settle: -Infinity })
  let on = true
  let busy = false
  async function look() {
    if (!on || busy) return
    busy = true
    try {
      const file = await newest(dir, seen, options)
      if (on && file) onFile(file)
    } catch (error) {
      if (on) onStop(error)
      on = false
    }
    busy = false
  }
  const tick = async () => {
    await look()
    if (on) wait(tick, every)
  }
  wait(tick, every)
  return { look, stop: () => void (on = false) }
}
