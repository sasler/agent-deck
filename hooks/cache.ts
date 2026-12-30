import type { CacheState } from '../types'

// The main conversation's prompt cache: its state, a keep-warm window that pings it
// with a tool-less fork before it lapses, and a guard that refuses one cold send.
// Modelled on cache-tax (github.com/karanb192/cache-tax).

const HOUR = 60 * 60_000
const MAX_RETRIES = 3
export const DEFAULT_WINDOW_MS = 2 * HOUR
export const MAX_KEEPWARM_HOURS = 24
/** The widest slider track: 25 cells, one per whole hour 0..24. */
export const SLIDER_TRACK_COLS = MAX_KEEPWARM_HOURS + 1
/** The narrowest slider track; keys still step every hour, and a fine pointer reaches each one. */
export const SLIDER_MIN_TRACK_COLS = 6
/** The track the slider draws before its first layout tells it how much room it has. */
export const SLIDER_DEFAULT_TRACK_COLS = 12
/** Room for the short label: `Off`, `6h`, `24h`. */
export const SLIDER_SHORT_LABEL_COLS = 3
/** Room for the long label, `24h · 23h59m`, drawn only when the slider is this wide or more. */
export const SLIDER_LONG_LABEL_COLS = 12
const SLIDER_LONG_LABEL_FROM = 12 + 1 + SLIDER_LONG_LABEL_COLS

/**
 * How a slider region `columns` wide splits into track and label. It depends on the
 * region alone, never on the label's text, so the hour under a cell stays put while
 * the label changes (the slider also freezes it for the length of a drag).
 */
export const sliderLayout = (columns: number): { track: number; label: number; isLong: boolean } => {
  if (!Number.isFinite(columns) || columns <= 0) {
    return { track: SLIDER_DEFAULT_TRACK_COLS, label: SLIDER_SHORT_LABEL_COLS, isLong: false }
  }
  const isLong = columns >= SLIDER_LONG_LABEL_FROM
  const label = isLong ? SLIDER_LONG_LABEL_COLS : SLIDER_SHORT_LABEL_COLS
  const track = Math.min(SLIDER_TRACK_COLS, Math.max(SLIDER_MIN_TRACK_COLS, Math.floor(columns) - 1 - label))
  return { track, label, isLong }
}

/**
 * The track position under the pointer, in cells: the fine position where the surface
 * reports one (`fine.x - 0.5`, so a cell's centre lands on its index), else the cell.
 */
export const sliderPointerX = (x: number, fineX?: number): number =>
  typeof fineX === 'number' && Number.isFinite(fineX) ? fineX - 0.5 : x

/** Clamps a keep-warm window in whole hours to 0..24 (0 = Off). */
export const clampKeepWarmHours = (hours: number): number =>
  Number.isFinite(hours) ? Math.min(MAX_KEEPWARM_HOURS, Math.max(0, Math.round(hours))) : 0

/** Whole hours (ceiling) remaining on a keep-warm window, clamped to 0..24; 0 when off or expired. */
export const keepWarmHoursOf = (leftMs: number | undefined): number =>
  leftMs === undefined || !Number.isFinite(leftMs) || leftMs <= 0 ? 0 : clampKeepWarmHours(Math.ceil(leftMs / HOUR))

/** Maps a pointer x cell on a track `columns` wide to whole keep-warm hours (0..24). */
export const sliderHoursAt = (x: number, columns: number): number => {
  if (!Number.isFinite(x) || !Number.isFinite(columns) || columns <= 1) {
    return Number.isFinite(x) && x > 0 ? MAX_KEEPWARM_HOURS : 0
  }
  const clampedX = Math.min(columns - 1, Math.max(0, x))
  return clampKeepWarmHours(Math.round((clampedX / (columns - 1)) * MAX_KEEPWARM_HOURS))
}

/** Maps whole keep-warm hours (0..24) to a thumb cell index on a track `columns` wide. */
export const sliderThumbAt = (hours: number, columns: number): number => {
  if (!Number.isFinite(columns) || columns <= 1) return 0
  return Math.round((clampKeepWarmHours(hours) / MAX_KEEPWARM_HOURS) * (columns - 1))
}

// ---------- the delegation slider: five steps from lowest cost to most intelligent ----------

export const PRIORITY_STEPS = 5
/** Room for the longest step name, "Most intelligent". */
export const PRIORITY_LABEL_COLS = 16
const PRIORITY_MIN_TRACK_COLS = 9
const PRIORITY_MAX_TRACK_COLS = 33

/** The nearest whole step, 1 to 5. */
export const clampPriority = (step: number): number =>
  Number.isFinite(step) ? Math.min(PRIORITY_STEPS, Math.max(1, Math.round(step))) : 3

/**
 * How the delegation slider splits a region `columns` wide. The track is always a multiple of four
 * cells plus one, so the five stops are evenly spaced. A region too narrow for the step's name
 * shows "3/5"; one with a wide enough track names the two ends under it.
 */
export const priorityLayout = (columns: number): { track: number; hasName: boolean; hasEnds: boolean } => {
  const cols = Number.isFinite(columns) && columns > 0 ? Math.floor(columns) : 38
  const hasName = cols >= PRIORITY_MIN_TRACK_COLS + 1 + PRIORITY_LABEL_COLS
  const room = cols - 1 - (hasName ? PRIORITY_LABEL_COLS : 3)
  const track = Math.min(PRIORITY_MAX_TRACK_COLS, Math.max(PRIORITY_MIN_TRACK_COLS, room))
  return { track: Math.floor((track - 1) / 4) * 4 + 1, hasName, hasEnds: hasName && track >= 21 }
}

/** The step nearest a pointer position on the track. */
export const priorityAt = (x: number, track: number): number => clampPriority((x / (track - 1)) * (PRIORITY_STEPS - 1) + 1)

/** The cell a step's stop sits on. */
export const priorityStopAt = (step: number, track: number): number =>
  Math.round(((clampPriority(step) - 1) / (PRIORITY_STEPS - 1)) * (track - 1))

const FIVE_MIN = 5 * 60_000

/**
 * The main conversation's cache TTL, as Claude Code picks it: FORCE_PROMPT_CACHING_5M,
 * then CLAUDE_CODE_PROMPT_CACHE_TTL, then the promptCacheTtl setting, then
 * ENABLE_PROMPT_CACHING_1H; else one hour on a subscription within its plan, five
 * minutes on an API key, a cloud provider, a gateway or usage credits.
 */
export type TtlInputs = { force5m?: string; envTtl?: string; settingTtl?: unknown; enable1h?: string; isMetered: boolean }

export const ttlFor = (i: TtlInputs): number => {
  if (i.force5m === '1') return FIVE_MIN
  for (const v of [i.envTtl, i.settingTtl]) {
    if (v === '5m') return FIVE_MIN
    if (v === '1h') return HOUR
  }
  if (i.enable1h === '1') return HOUR
  return i.isMetered ? FIVE_MIN : HOUR
}

export const isGatewayUrl = (url: string | undefined): boolean =>
  !!url?.trim() && !/^https:\/\/api\.anthropic\.com(\/v1)?\/?$/i.test(url.trim())

// ---------- prices (USD per million tokens, list prices) ----------

export type Price = { input: number; output: number; cacheRead: number }

export const PRICES: [RegExp, Price][] = [
  [/(fable|mythos)-5-2/, { input: 8, output: 40, cacheRead: 0.2 }],
  [/(fable|mythos)-5-1/, { input: 10, output: 50, cacheRead: 0.25 }],
  [/fable|mythos/, { input: 10, output: 50, cacheRead: 1 }],
  [/opus-5-[56]/, { input: 4, output: 20, cacheRead: 0.2 }],
  [/opus-4(?:-[01])?(?:$|[^-\d]|-20\d{6})/, { input: 15, output: 75, cacheRead: 1.5 }],
  [/opus/, { input: 5, output: 25, cacheRead: 0.5 }],
  [/sonnet-5-[56]/, { input: 2, output: 10, cacheRead: 0.1 }],
  [/sonnet-5/, { input: 2, output: 10, cacheRead: 0.2 }],
  [/sonnet/, { input: 3, output: 15, cacheRead: 0.3 }],
  [/haiku-5/, { input: 0.1, output: 0.5, cacheRead: 0.01 }],
  [/3-5-haiku|haiku-3-5/, { input: 0.8, output: 4, cacheRead: 0.08 }],
  [/haiku/, { input: 1, output: 5, cacheRead: 0.1 }],
]

export const priceOf = (model: string | undefined): Price | undefined => {
  const m = (model ?? '').toLowerCase().replace(/[\s.]+/g, '-')
  return PRICES.find(([re]) => re.test(m))?.[1]
}

/** A cache write's rate per million tokens: twice the input rate for the 1-hour cache, 1.25x for the 5-minute one. */
export const writeRate = (p: Price, ttlMs: number) => p.input * (ttlMs >= HOUR ? 2 : 1.25)

// ---------- formatting ----------

export const fmtDuration = (ms: number): string => {
  const total = Math.max(0, Math.round(ms / 60000))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h >= 48) return `${Math.floor(h / 24)}d${h % 24}h`
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}m` : `${m}m`
}

export const fmtUsd = (usd: number | undefined): string =>
  usd === undefined ? 'n/a' : `$${usd >= 100 ? usd.toFixed(0) : usd >= 0.1 ? usd.toFixed(2) : usd.toFixed(3)}`

export const fmtTok = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)

/** Parses `90m`, `2h`, `2h30m`. */
export const parseDuration = (text: string): number | undefined => {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?$/.exec(text.trim())
  if (!m || (m[1] === undefined && m[2] === undefined)) return undefined
  const ms = (Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60_000
  return ms > 0 ? ms : undefined
}

// ---------- the cold-send guard ----------

/**
 * The message the Claude desktop app sends by itself once a usage limit has reset. It
 * arrives as an ordinary `sdk` prompt, so only its text tells it from a typed one.
 * Nobody may be there to press Send anyway, so the guard must never hold it.
 */
export const isLimitContinue = (text: string): boolean =>
  /^\s*I hit my usage limit while you were working, but it has reset now\b/i.test(text)

// ---------- state ----------

export const freshCache = (sid = ''): CacheState => ({
  sid,
  ctx: 0,
  ttlMs: HOUR,
  lastRequestAt: 0,
  isReset: false,
  deadline: 0,
  every: 0,
  pings: 0,
  pingUsd: 0,
  retries: 0,
  isWaitingForTurn: false,
  guard: 'refuse',
  ackedAt: 0,
  coldWrites: [],
  transcript: 0,
})


/** The ping period: ten minutes before a 1-hour cache lapses, one minute before a 5-minute one. */
export const pingEvery = (s: CacheState) => s.every || (s.ttlMs >= HOUR ? s.ttlMs - 10 * 60_000 : s.ttlMs - 60_000)

export const isCold = (s: CacheState, now: number) => s.lastRequestAt > 0 && !s.isReset && now - s.lastRequestAt >= s.ttlMs

export const coldUsd = (s: CacheState): number | undefined => {
  const p = priceOf(s.model)
  return p ? (s.ctx * writeRate(p, s.ttlMs)) / 1e6 : undefined
}

export const warmUsd = (s: CacheState): number | undefined => {
  const p = priceOf(s.model)
  return p ? (s.ctx * p.cacheRead) / 1e6 : undefined
}

export type CacheTone = 'warm' | 'cold' | 'unknown'

/** What the pane and the band draw. */
export const cacheView = (s: CacheState, now: number) => {
  const tone: CacheTone = !s.lastRequestAt || s.isReset ? 'unknown' : isCold(s, now) ? 'cold' : 'warm'
  const leftMs = tone === 'warm' ? s.lastRequestAt + s.ttlMs - now : 0
  const label =
    tone === 'warm'
      ? `warm · ${fmtDuration(leftMs)} left`
      : tone === 'cold'
        ? `cold · ${fmtDuration(now - s.lastRequestAt - s.ttlMs)} ago`
        : s.isReset
          ? 'rebuilt on the next turn'
          : 'no request yet'
  const every = pingEvery(s)
  const keepwarm = !s.deadline
    ? undefined
    : {
        leftMs: s.deadline - now,
        next: !s.lastRequestAt || s.isReset || s.isWaitingForTurn
          ? 'first ping after the next turn'
          : tone === 'cold'
            ? 'cache is cold, waiting for the next turn'
            : s.retries
              ? `API busy, retry ${s.retries} of ${MAX_RETRIES}`
              : `next ping in ${fmtDuration(Math.max(0, s.lastRequestAt + every - now))}`,
      }
  const paid = s.coldWrites.reduce((a, w) => a + (w.usd ?? 0), 0)
  return { tone, leftMs, label, keepwarm, coldUsd: coldUsd(s), warmUsd: warmUsd(s), paid, ttlPercent: tone === 'warm' ? (leftMs / s.ttlMs) * 100 : 0 }
}
