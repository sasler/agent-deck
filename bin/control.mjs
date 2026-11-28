// agent-deck atomic watch control-file updater: merges roots, threads and
// directory-scoped claim windows under an O_EXCL lock, prunes expired claims,
// caps every list, and writes via temp file + rename so watch.mjs never reads
// a partial file.
//
//   node control.mjs <controlFile> <patchJson>
import fs from 'node:fs'
import path from 'node:path'

const MAX_ITEMS = 50
const STALE_LOCK_MS = 15_000
const LOCK_WAIT_MS = 1_500
const SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4))

const sleepMs = ms => {
  try {
    Atomics.wait(SLEEP_BUF, 0, 0, ms)
  } catch {}
}

const norm = p => {
  let s = String(p ?? '')
    .trim()
    .replace(/^file:\/\/\/?/i, '')
    .replace(/\\/g, '/')
  if (!s) return ''
  const uncExt = /^\/\/[?.]\/unc\/([^/]+)\/([^/]+)(\/.*)?$/i.exec(s)
  if (uncExt) s = `//${uncExt[1]}/${uncExt[2]}${uncExt[3] ?? ''}`
  else s = s.replace(/^\/\/[?.]\/([a-zA-Z]:(?:\/|$).*)$/, '$1')
  s = s.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:')
  if (s.startsWith('//')) s = '//' + s.slice(2).replace(/\/+/g, '/')
  else s = s.replace(/\/+/g, '/')
  if (s.length > 1) s = s.replace(/\/+$/, '')
  return s.toLowerCase()
}

const cleanDirs = list => [...new Set((Array.isArray(list) ? list : []).map(norm).filter(Boolean))]

const cleanClaims = (list, now) => {
  const out = []
  for (const w of Array.isArray(list) ? list : []) {
    if (!w || typeof w !== 'object') continue
    const from = Number(w.from)
    const to = Number(w.to)
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < now - 60_000) continue
    const dirs = cleanDirs(w.dirs)
    if (!dirs.length) continue
    out.push({ from, to, dirs })
  }
  return out.slice(-MAX_ITEMS)
}

const withLock = (file, fn) => {
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  const lockFile = `${file}.lock`
  const deadline = Date.now() + LOCK_WAIT_MS
  let fd
  while (true) {
    try {
      fd = fs.openSync(lockFile, 'wx')
      fs.writeSync(fd, `${process.pid} ${Date.now()}\n`)
      fs.closeSync(fd)
      fd = undefined
      break
    } catch (err) {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd)
        } catch {}
        fd = undefined
      }
      if (err?.code !== 'EEXIST') throw err
      try {
        const stat = fs.statSync(lockFile)
        if (Date.now() - stat.mtimeMs > STALE_LOCK_MS) {
          fs.rmSync(lockFile, { force: true })
          continue
        }
      } catch {}
      if (Date.now() >= deadline) throw new Error('control lock busy')
      sleepMs(15)
    }
  }
  try {
    return fn()
  } finally {
    try {
      fs.rmSync(lockFile, { force: true })
    } catch {}
  }
}

const [file, patchArg] = process.argv.slice(2)
if (!file || !patchArg) {
  process.stderr.write('usage: node control.mjs <controlFile> <patchJson>\n')
  process.exit(2)
}

try {
  const patch = JSON.parse(patchArg)
  const now = typeof patch?.now === 'number' && Number.isFinite(patch.now) ? patch.now : Date.now()
  const updated = withLock(file, () => {
    let cur = { roots: [], threads: [], claims: [] }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (parsed && typeof parsed === 'object') cur = parsed
    } catch {}
    const roots = cleanDirs([...(Array.isArray(cur.roots) ? cur.roots : []), ...(Array.isArray(patch.roots) ? patch.roots : [])]).slice(-MAX_ITEMS)
    const threads = [
      ...new Set(
        [...(Array.isArray(cur.threads) ? cur.threads : []), ...(Array.isArray(patch.threads) ? patch.threads : [])]
          .filter(x => typeof x === 'string' && x.trim())
          .map(x => x.trim()),
      ),
    ].slice(-MAX_ITEMS)
    const claims = cleanClaims([...(Array.isArray(cur.claims) ? cur.claims : []), ...(Array.isArray(patch.claims) ? patch.claims : [])], now)
    const next = { roots, threads, claims }
    const tmp = `${file}.${process.pid}.${Date.now()}.${Math.floor(Math.random() * 1e6)}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(next))
    try {
      fs.renameSync(tmp, file)
    } catch (err) {
      try {
        fs.rmSync(tmp, { force: true })
      } catch {}
      throw err
    }
    return next
  })
  process.stdout.write(`${JSON.stringify({ ok: true, control: updated })}\n`)
  process.exit(0)
} catch (err) {
  process.stderr.write(`${String(err?.message ?? err)}\n`)
  process.exit(1)
}
