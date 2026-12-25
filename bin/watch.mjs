// agent-deck watcher: tails Codex rollout files and agent-deck run folders,
// printing one compact JSON event per line for the hooks module to read.
//
//   node watch.mjs <codexSessionsDir> <runsDir> <projectCwdOrScopeJson> <sinceMs> [offsetsJson] [controlFile]
//
// Rollouts whose cwd is inside any known root, contains a known Claude session id
// segment, matches the legacy scratchpad slug, belongs to a managed run or explicit
// imported thread id, or whose exec activity time falls inside a directory-scoped
// claim window in the control file are tailed from the start (or a saved byte
// offset); others only from their last 256 KB, and only their rate limits (plus one
// 'foreign' notice if active after `since`) are reported. A run another session started
// with the codex tool is never ours, even in our folder: its own session shows it.
import fs from 'node:fs'
import path from 'node:path'

import { limitsOf, newestLimits } from './codex-limits.mjs'

const [, , sessionsDir, runsDir, projectArg, sinceArg, offsetsArg, controlArg] = process.argv
const since = Number(sinceArg) || Date.now() - 30 * 60_000
const initialOffsets = (() => {
  if (!offsetsArg) return {}
  try {
    const o = JSON.parse(offsetsArg)
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
    const clean = {}
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) clean[k] = Math.floor(v)
    }
    return clean
  } catch {
    return {}
  }
})()
const TICK_MS = 1000
const MAX_CHUNK = 8 * 1024 * 1024
const THREAD_MISS_RETRY_MS = 30_000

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

const isInside = (cwdNorm, rootNorm) => !!rootNorm && (cwdNorm === rootNorm || cwdNorm.startsWith(rootNorm + '/'))

const scope = (() => {
  const raw = String(projectArg ?? '').trim()
  if (raw.startsWith('{')) {
    try {
      const s = JSON.parse(raw)
      const roots = Array.isArray(s.roots) ? [...new Set(s.roots.map(norm).filter(Boolean))] : []
      const ids = Array.isArray(s.ids) ? [...new Set(s.ids.map(x => String(x ?? '').trim().toLowerCase()).filter(Boolean))] : []
      const control = typeof controlArg === 'string' && controlArg ? controlArg : typeof s.control === 'string' ? s.control : ''
      return { roots, ids, control }
    } catch {}
  }
  const single = norm(raw)
  return { roots: single ? [single] : [], ids: [], control: typeof controlArg === 'string' ? controlArg : '' }
})()

const slugs = scope.roots.map(r => r.replace(/[^a-z0-9]/g, '-')).filter(Boolean)

let controlStamp = ''
let extraRoots = []
const extraThreads = new Set()
const managedThreads = new Set()
/** Threads of runs that other sessions started with the codex tool. */
const othersThreads = new Set()
/** @type {{ from: number, to: number, dirs: string[] }[]} */
let claims = []

const reloadControl = () => {
  if (!scope.control) return
  let stat
  try {
    stat = fs.statSync(scope.control)
  } catch {
    return
  }
  const stamp = `${stat.mtimeMs}:${stat.size}`
  if (stamp === controlStamp) return
  let data
  try {
    data = JSON.parse(fs.readFileSync(scope.control, 'utf8'))
  } catch {
    // Do not advance controlStamp on a transient/partial read so the next tick retries.
    return
  }
  if (!data || typeof data !== 'object') return
  controlStamp = stamp
  extraRoots = Array.isArray(data.roots) ? [...new Set(data.roots.map(norm).filter(Boolean))] : []
  extraThreads.clear()
  if (Array.isArray(data.threads)) {
    for (const id of data.threads) {
      if (typeof id === 'string' && id.trim()) extraThreads.add(id.trim())
    }
  }
  claims = Array.isArray(data.claims)
    ? data.claims
        .filter(w => w && typeof w.from === 'number' && typeof w.to === 'number' && Number.isFinite(w.from) && Number.isFinite(w.to))
        .map(w => ({
          from: w.from,
          to: w.to,
          dirs: Array.isArray(w.dirs) ? [...new Set(w.dirs.map(norm).filter(Boolean))] : [],
        }))
        .filter(w => w.dirs.length > 0)
    : []
}

/** Another session's run, unless this session runs the same thread too or asked to show it. */
const isOthers = thread => othersThreads.has(thread) && !managedThreads.has(thread) && !extraThreads.has(thread)

/** The run folder's own record of the session that started it: '' when it has none, undefined when it can't be read yet. */
const runSession = id => {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(runsDir, id, 'meta.json'), 'utf8')).sessionId ?? '').toLowerCase()
  } catch (err) {
    return err?.code === 'ENOENT' ? '' : undefined
  }
}

const isOurs = (cwd, activityTs = 0, isExec = false, thread = '') => {
  if (thread && (managedThreads.has(thread) || extraThreads.has(thread))) return true
  if (isOthers(thread)) return false
  const c = norm(cwd)
  if (!c) return false
  for (const r of scope.roots) {
    if (isInside(c, r)) return true
  }
  for (const r of extraRoots) {
    if (isInside(c, r)) return true
  }
  if (scope.ids.length) {
    const segs = c.split('/')
    for (const id of scope.ids) {
      if (segs.includes(id)) return true
    }
  }
  for (const slug of slugs) {
    if (c.includes(`/claude/${slug}/`)) return true
  }
  if (isExec && activityTs > 0) {
    for (const w of claims) {
      if (activityTs >= w.from && activityTs <= w.to && w.dirs.some(d => isInside(c, d))) return true
    }
  }
  return false
}

const emit = obj => process.stdout.write(JSON.stringify(obj) + '\n')
const base = p => String(p ?? '').replace(/^file:\/\/\/?/i, '').split(/[\\/]/).pop()
const clip = (s, n = 4000) => (s.length > n ? s.slice(0, n) + '…' : s)

/** @type {Map<string, {offset: number, matched: boolean, thread: string, partial: Buffer, skipFirst: boolean, cwd: string, metaTs: number, activityTs: number, isExec: boolean, foreignEmitted: boolean}>} */
const files = new Map()
const runs = new Map() // run id -> thread id once known
/** run id -> { at, wait }: when a run folder without a thread.started line was last read, and how long to wait before the next read. */
const runMisses = new Map()

const dayDirs = () => {
  const out = []
  for (const back of [0, 1]) {
    const d = new Date(Date.now() - back * 86_400_000)
    const p = path.join(
      sessionsDir,
      String(d.getFullYear()),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    )
    out.push(p)
  }
  return out
}

const readHead = (file, bytes = 65536) => {
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(bytes)
    const n = fs.readSync(fd, buf, 0, bytes, 0)
    return buf.subarray(0, n).toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
}

const readRangeBuf = (file, start, length) => {
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(length)
    const n = fs.readSync(fd, buf, 0, length, start)
    return buf.subarray(0, n)
  } finally {
    fs.closeSync(fd)
  }
}

/** Reads the newest valid JSON line timestamp from the tail of `file`, or 0 when unavailable. */
const readLastTimestamp = (file, size) => {
  if (!size || size <= 0) return 0
  const start = Math.max(0, size - 16_384)
  try {
    const text = readRangeBuf(file, start, size - start).toString('utf8')
    const lines = text.split('\n')
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim()
      if (!line.startsWith('{') || !line.includes('"timestamp"')) continue
      try {
        const o = JSON.parse(line)
        const ts = Date.parse(o.timestamp ?? o.payload?.timestamp)
        if (Number.isFinite(ts) && ts > 0) return ts
      } catch {}
    }
  } catch {}
  return 0
}

/** threadId (lowercase) -> rollout file, from one walk of `sessionsDir` (see `rebuildThreadIndex`). */
const threadIndex = new Map()
/** rollout file -> thread id read from its first line, for names that carry no id. A rollout's first line never changes. */
const headIds = new Map()
let threadIndexAt = 0
const ROLLOUT_ID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i

/**
 * Walks `sessionsDir` once and maps every rollout to its thread id. Ids come from the file name
 * (`rollout-<time>-<id>.jsonl`); only a file whose name has no id is opened, and only once.
 */
const rebuildThreadIndex = () => {
  threadIndexAt = Date.now()
  threadIndex.clear()
  const list = dir => {
    try {
      return fs.readdirSync(dir)
    } catch {
      return []
    }
  }
  for (const year of list(sessionsDir)) {
    if (!/^\d{4}$/.test(year)) continue
    const yDir = path.join(sessionsDir, year)
    for (const month of list(yDir)) {
      if (!/^\d{2}$/.test(month)) continue
      const mDir = path.join(yDir, month)
      for (const day of list(mDir)) {
        if (!/^\d{2}$/.test(day)) continue
        const dDir = path.join(mDir, day)
        for (const name of list(dDir)) {
          if (!name.endsWith('.jsonl')) continue
          const file = path.join(dDir, name)
          let id = ROLLOUT_ID.exec(name)?.[1]
          if (!id) {
            id = headIds.get(file)
            if (id === undefined) {
              try {
                const meta = JSON.parse(readHead(file).split('\n')[0])
                id = meta?.type === 'session_meta' && typeof meta.payload?.id === 'string' ? meta.payload.id : ''
                headIds.set(file, id)
              } catch {
                continue // first line not complete yet; look again next rebuild
              }
            }
          }
          if (id) threadIndex.set(id.toLowerCase(), file)
        }
      }
    }
  }
}

/**
 * Finds a rollout file anywhere under `sessionsDir` by thread id. Files already tailed are in the index;
 * otherwise it is rebuilt at most every THREAD_MISS_RETRY_MS while some id is missing.
 * Old runs whose rollout Codex has since removed stay missing, so this must stay cheap for them.
 */
const findThreadFile = threadId => {
  const key = threadId.toLowerCase()
  const known = threadIndex.get(key)
  if (known) return known
  if (Date.now() - threadIndexAt >= THREAD_MISS_RETRY_MS) rebuildThreadIndex()
  return threadIndex.get(key) ?? null
}

const commandLabel = item => {
  const parsed = Array.isArray(item.parsed_cmd) ? item.parsed_cmd : []
  const fromParsed = parsed.map(p => p?.cmd).filter(Boolean).join(' && ')
  let cmd = fromParsed
  if (!cmd) {
    const c = item.command
    cmd = Array.isArray(c) ? String(c[c.length - 1] ?? '') : String(c ?? '')
    const m = cmd.match(/(?:-Command|-lc|-c)\s+(['"])([\s\S]*)\1\s*$/)
    if (m) cmd = m[2]
  }
  return '$ ' + cmd.replace(/\s+/g, ' ').trim()
}

const itemEvent = (f, ts, item, done, off) => {
  const id = item.id
  const status = !done
    ? 'running'
    : item.status === 'failed' || (item.exit_code !== undefined && item.exit_code !== null && Number(item.exit_code) !== 0)
      ? 'error'
      : 'done'
  switch (item.type) {
    case 'AgentMessage': {
      if (!done) return
      const text = (item.content ?? []).map(c => c?.text ?? '').join('')
      if (text.trim()) emit({ f, ts, off, t: 'msg', text: clip(text), phase: item.phase })
      return
    }
    case 'Reasoning': {
      if (!done) return
      const text = (item.summary_text ?? []).join('\n')
      if (text.trim()) emit({ f, ts, off, t: 'reason', text: clip(text, 1500) })
      return
    }
    case 'UserMessage': {
      const text = (item.content ?? []).map(c => c?.text ?? '').join('')
      if (text.trim()) emit({ f, ts, off, t: 'prompt', text: clip(text, 300) })
      return
    }
    case 'CommandExecution':
      return emit({ f, ts, off, t: 'act', id, label: commandLabel(item), status })
    case 'FileChange': {
      const changes = item.changes && typeof item.changes === 'object' ? Object.keys(item.changes) : []
      return emit({ f, ts, off, t: 'act', id, label: 'edit ' + (changes.map(base).join(', ') || 'files'), status })
    }
    case 'Extension':
      return emit({ f, ts, off, t: 'act', id, label: item.kind === 'web.search' ? `search ${item.query ?? ''}` : String(item.kind ?? 'extension'), status })
    case 'ImageView':
      return emit({ f, ts, off, t: 'act', id, label: 'view ' + base(item.path), status })
    case 'McpToolCall':
      return emit({ f, ts, off, t: 'act', id, label: `${item.server ?? 'mcp'}.${item.tool ?? ''}`, status })
    case 'ContextCompaction':
      return emit({ f, ts, off, t: 'act', id, label: 'compact context', status })
    default:
      return
  }
}

/** A short label for a custom_tool_call / function_call: what the cell or tool is doing. */
const callLabel = p => {
  const first = s => String(s ?? '').split('\n').map(l => l.trim()).find(l => l && !l.startsWith('//')) ?? ''
  if (p.type === 'custom_tool_call') {
    const line = first(p.input).replace(/\s+/g, ' ')
    return `${p.name ?? 'tool'} ${line.length > 90 ? line.slice(0, 90) + '…' : line}`.trim()
  }
  let args = {}
  try {
    args = JSON.parse(p.arguments ?? '{}') ?? {}
  } catch {}
  if (p.name === 'wait') return `wait for cell ${args.cell_id ?? ''}`.trim()
  const ns = String(p.namespace ?? '').replace(/^mcp__/, '')
  const what = args.title ?? first(args.code ?? args.cmd ?? args.command ?? '')
  return `${ns ? ns + '.' : ''}${p.name ?? 'tool'}${what ? ' ' + clip(String(what).replace(/\s+/g, ' '), 90) : ''}`
}

const handleLine = (state, line, off) => {
  if (!line.includes('"type"')) return
  let o
  try {
    o = JSON.parse(line)
  } catch {
    return
  }
  const f = state.thread
  const parsedTs = Date.parse(o.timestamp)
  const ts = Number.isFinite(parsedTs) ? parsedTs : Date.now()
  if (Number.isFinite(parsedTs) && parsedTs > state.activityTs) state.activityTs = parsedTs
  const p = o.payload ?? {}

  if (o.type === 'event_msg' && p.type === 'token_count') {
    const limits = limitsOf(p.rate_limits)
    if (!state.matched) {
      if (limits) emit({ t: 'limits', ts, limits })
      return
    }
    const u = p.info?.total_token_usage
    emit({
      f,
      ts,
      off,
      t: 'tok',
      tokens: u
        ? {
            input: Math.max(0, (u.input_tokens ?? 0) - (u.cached_input_tokens ?? 0)),
            cacheRead: u.cached_input_tokens ?? 0,
            cacheWrite: u.cache_write_input_tokens ?? 0,
            output: u.output_tokens ?? 0,
            reasoning: u.reasoning_output_tokens ?? 0,
          }
        : undefined,
      limits,
    })
    return
  }
  if (!state.matched) return

  if (o.type === 'response_item') {
    if (p.type === 'custom_tool_call' || p.type === 'function_call') {
      const label = callLabel(p)
      if (label && p.call_id) emit({ f, ts, off, t: 'act', id: p.call_id, label, status: 'running' })
    } else if ((p.type === 'custom_tool_call_output' || p.type === 'function_call_output') && p.call_id) {
      emit({ f, ts, off, t: 'act', id: p.call_id, status: 'done' })
    } else {
      emit({ f, ts, off, t: 'beat' })
    }
    return
  }
  if (o.type === 'turn_context') {
    emit({ f, ts, off, t: 'ctx', model: p.model, effort: p.effort ?? p.reasoning_effort })
  } else if (o.type === 'event_msg') {
    if (p.type === 'task_started') emit({ f, ts, off, t: 'task', state: 'running' })
    else if (p.type === 'task_complete') emit({ f, ts, off, t: 'task', state: 'done' })
    else if (p.type === 'turn_aborted') emit({ f, ts, off, t: 'task', state: 'aborted' })
    else if (p.type === 'error') emit({ f, ts, off, t: 'err', text: clip(String(p.message ?? 'error'), 500) })
    else if (p.type === 'item_started' && p.item) itemEvent(f, ts, p.item, false, off)
    else if (p.type === 'item_completed' && p.item) itemEvent(f, ts, p.item, true, off)
  }
}

const promoteToMatched = (file, stat, state) => {
  const savedOffset = initialOffsets[state.thread]
  const resumeAt = typeof savedOffset === 'number' && savedOffset > 0 && savedOffset <= stat.size ? savedOffset : 0
  state.matched = true
  state.offset = resumeAt
  state.partial = Buffer.alloc(0)
  state.skipFirst = false
  if (resumeAt === 0) {
    emit({ f: state.thread, ts: state.metaTs, t: 'meta', cwd: state.cwd, file })
  }
}

const readChunks = (file, stat, state) => {
  // Catch up in chunks, at most 8 per tick so one huge file can't stall the rest.
  for (let i = 0; i < 8 && stat.size > state.offset; i++) {
    const length = Math.min(MAX_CHUNK, stat.size - state.offset)
    const chunk = readRangeBuf(file, state.offset, length)
    const buf = state.partial.length ? Buffer.concat([state.partial, chunk]) : chunk
    const bufStart = state.offset - state.partial.length
    state.offset += chunk.length
    let start = 0
    while (true) {
      const nl = buf.indexOf(0x0a, start)
      if (nl === -1) break
      const lineEndOffset = bufStart + nl + 1
      if (state.skipFirst) {
        state.skipFirst = false
      } else {
        const line = buf.subarray(start, nl).toString('utf8').replace(/\r$/, '')
        handleLine(state, line, lineEndOffset)
      }
      start = nl + 1
    }
    state.partial = start < buf.length ? Buffer.from(buf.subarray(start)) : Buffer.alloc(0)
  }
}

const tailFile = (file, stat) => {
  let state = files.get(file)
  if (!state) {
    let meta
    try {
      meta = JSON.parse(readHead(file).split('\n')[0])
    } catch {
      return // first line not complete yet; try next tick
    }
    if (meta?.type !== 'session_meta') return
    const thread = meta.payload?.id ?? path.basename(file)
    const cwd = typeof meta.payload?.cwd === 'string' ? meta.payload.cwd : ''
    const metaTs = Date.parse(meta.payload?.timestamp ?? meta.timestamp) || stat.birthtimeMs
    const lastLineTs = readLastTimestamp(file, stat.size)
    const activityTs = Math.max(metaTs, lastLineTs || stat.mtimeMs)
    const orig = String(meta.payload?.originator ?? '').toLowerCase()
    const src = typeof meta.payload?.source === 'string' ? meta.payload.source.toLowerCase() : ''
    const isExec = orig === 'codex_exec' || src === 'exec'
    const matched = isOurs(cwd, activityTs, isExec, thread)
    const savedOffset = initialOffsets[thread]
    const resumeAt = matched && typeof savedOffset === 'number' && savedOffset > 0 && savedOffset <= stat.size ? savedOffset : 0
    const offset = matched ? resumeAt : Math.max(0, stat.size - 262_144)
    state = { offset, matched, thread, partial: Buffer.alloc(0), skipFirst: !matched && offset > 0, cwd, metaTs, activityTs, isExec, foreignEmitted: false }
    files.set(file, state)
    threadIndex.set(String(thread).toLowerCase(), file)
    if (matched && resumeAt === 0) {
      emit({ f: thread, ts: metaTs, t: 'meta', cwd, file })
    } else if (!matched && !isOthers(thread) && activityTs >= since) {
      state.foreignEmitted = true
      emit({ t: 'foreign', f: thread, ts: activityTs, cwd })
    }
  } else if (state.matched && isOthers(state.thread)) {
    // Its rollout showed up before its run folder said whose it is.
    state.matched = false
  } else if (!state.matched) {
    if (stat.size > state.offset) {
      readChunks(file, stat, state)
      if (stat.mtimeMs > state.activityTs) state.activityTs = stat.mtimeMs
    }
    if (isOurs(state.cwd, state.activityTs, state.isExec, state.thread)) {
      promoteToMatched(file, stat, state)
    } else if (!state.foreignEmitted && !isOthers(state.thread) && state.activityTs >= since) {
      state.foreignEmitted = true
      emit({ t: 'foreign', f: state.thread, ts: state.activityTs, cwd: state.cwd })
    }
  }
  readChunks(file, stat, state)
}

const scanRuns = () => {
  const events = []
  let dirs = []
  try {
    dirs = fs.readdirSync(runsDir)
  } catch {
    return events
  }
  for (const id of dirs) {
    if (runs.has(id)) continue
    const miss = runMisses.get(id)
    if (miss && Date.now() - miss.at < miss.wait) continue
    const eventsFile = path.join(runsDir, id, 'events.jsonl')
    let found = false
    try {
      const first = readHead(eventsFile, 4096).split('\n')[0]
      const o = JSON.parse(first)
      const owner = o?.type === 'thread.started' && o.thread_id ? runSession(id) : undefined
      if (owner !== undefined) {
        runs.set(id, o.thread_id)
        if (scope.ids.length && owner && !scope.ids.includes(owner)) {
          othersThreads.add(o.thread_id)
          events.push({ t: 'other', thread: o.thread_id })
        } else {
          managedThreads.add(o.thread_id)
          events.push({ t: 'run', run: id, thread: o.thread_id })
        }
        runMisses.delete(id)
        found = true
      }
    } catch {}
    // A fresh run writes its first line within seconds; one that never does (failed, other harness) is read
    // again less and less often, up to once a minute.
    if (!found) runMisses.set(id, { at: Date.now(), wait: Math.min(60_000, (miss?.wait ?? 500) * 2) })
  }
  return events
}

const tick = () => {
  reloadControl()
  // Scan managed run folders first so their thread ids are in `managedThreads` before rollout classification,
  // then emit their `run` events after the rollout pass.
  const runEvents = scanRuns()
  const visited = new Set()
  for (const dir of dayDirs()) {
    let names = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (!name.endsWith('.jsonl')) continue
      const file = path.join(dir, name)
      visited.add(file)
      let stat
      try {
        stat = fs.statSync(file)
      } catch {
        continue
      }
      if (stat.mtimeMs < since && !files.has(file)) continue
      try {
        tailFile(file, stat)
      } catch {}
    }
  }
  // Resolve explicitly tracked threads (managed runs, Show here, `codex exec resume <id>`) across all date dirs.
  const wantedThreads = new Set([...managedThreads, ...extraThreads])
  for (const threadId of wantedThreads) {
    const file = findThreadFile(threadId)
    if (!file || visited.has(file)) continue
    visited.add(file)
    try {
      const stat = fs.statSync(file)
      // Same rule as the day folders: a rollout untouched since \`since\` (an old run of any session) is not replayed.
      if (stat.mtimeMs < since && !files.has(file)) continue
      tailFile(file, stat)
    } catch {}
  }
  for (const ev of runEvents) {
    if (ev.t === 'other') {
      if (!isOthers(ev.thread)) continue
      // Its card goes, and what it held with it: should the thread become ours later, it is read from the start.
      delete initialOffsets[ev.thread]
    }
    emit(ev)
  }
}

// Seed the limit bars from the newest reading on the machine, whatever its age; ts is when Codex wrote it.
const seedLimits = () => {
  const found = newestLimits(sessionsDir)
  if (found) emit({ t: 'limits', ts: found.ts, limits: found.limits, source: 'rollout' })
}

emit({ t: 'hello', pid: process.pid })
try {
  seedLimits()
} catch {}
tick()
setInterval(tick, TICK_MS)
// Exit when the hooks module goes away (stdout closed).
process.stdout.on('error', () => process.exit(0))
