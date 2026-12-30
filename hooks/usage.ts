/**
 * The local usage record: what goes into ~/.claude/agent-deck/usage, one JSON object per line, so
 * that a later release can estimate what a kind of work uses of a subscription. Records hold no
 * prompts, reports, titles, reasons, paths or account names. No `$` calls.
 */
import type { LimitWindow, Limits, MeterProvider, StepCounts, Tokens } from '../types'
import { agyFamily, type UsageKind } from './harness'

export type UsageTokens = Partial<Tokens>

/** A card's counts without the zeros: a zero there means the CLI said nothing. */
export const reportedTokens = (t: Tokens | undefined): UsageTokens | undefined => {
  const out: UsageTokens = {}
  for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning'] as const) if (t?.[key]) out[key] = t[key]
  return Object.keys(out).length ? out : undefined
}

/** The API's own counts, where a zero is a zero. */
export const claudeTokens = (u: {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}): UsageTokens => ({ input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens })

type Base = { v: 1; at: number }

export type RunRecord = Base & {
  type: 'run'
  runId: string
  sessionId: string
  pool: string
  source: string
  model?: string
  effort?: string
  kind?: UsageKind
  startedAt: number
  endedAt: number
  status: string
  tokens?: UsageTokens
  /** The tokens include earlier runs of the same conversation. */
  cumulative?: boolean
  resumed?: boolean
  edits?: number
  commands?: number
}
export type MainRecord = Base & { type: 'main'; sessionId: string; pool: 'claude'; model: string; effort?: string; tokens: UsageTokens; ping?: boolean }
export type LimitRecord = Base & { type: 'limit'; pool: string; window: string; group?: string; percent: number; resetsAt?: number; readAt: number }
export type ProgressRecord = Base & { type: 'progress'; runId: string; sessionId: string; pool: string; source: string; model?: string; tokens: UsageTokens }
export type UsageRecord = RunRecord | MainRecord | LimitRecord | ProgressRecord

/** Edits and commands, when the card counted its steps. */
export const stepFigures = (counts: StepCounts | undefined) => (counts ? { edits: counts.edit ?? 0, commands: counts.command ?? 0 } : {})

export const LIMIT_EVERY_MS = 30 * 60_000
/** A reset time worked out from "resets in …" moves a little between readings. */
const RESET_JITTER_MS = 60_000

const windowKey = (r: LimitRecord) => `${r.pool}|${r.group ?? ''}|${r.window}`
const isMoved = (a: LimitRecord, b: LimitRecord) => a.percent !== b.percent || Math.abs((a.resetsAt ?? 0) - (b.resetsAt ?? 0)) > RESET_JITTER_MS
/** Whether a reading says anything the last one written didn't. */
const isNews = (r: LimitRecord, last: LimitRecord | undefined) => !last || isMoved(r, last) || r.readAt - last.readAt >= LIMIT_EVERY_MS

const poolOfWindow = (provider: MeterProvider, w: LimitWindow) => (provider === 'antigravity' ? `antigravity:${agyFamily(w)}` : provider)

/**
 * The limit records a reading adds, with `last` (the last written per window) brought up to date.
 * `moved`: the pools whose percent or reset changed.
 */
export const limitRecords = (limits: Limits, last: Map<string, LimitRecord>, now: number): { records: LimitRecord[]; moved: Set<string> } => {
  const records: LimitRecord[] = []
  const moved = new Set<string>()
  for (const provider of ['claude', 'codex', 'copilot', 'antigravity'] as const) {
    const readAt = limits.readAt?.[provider]
    if (readAt === undefined) continue
    for (const w of limits[provider] ?? []) {
      const record: LimitRecord = {
        v: 1,
        at: now,
        type: 'limit',
        pool: poolOfWindow(provider, w),
        window: w.label,
        ...(w.group ? { group: w.group } : {}),
        percent: w.percent,
        ...(w.resetsAt !== undefined ? { resetsAt: w.resetsAt } : {}),
        readAt,
      }
      const before = last.get(windowKey(record))
      if (!isNews(record, before)) continue
      if (before && isMoved(record, before)) moved.add(record.pool)
      last.set(windowKey(record), record)
      records.push(record)
    }
  }
  return { records, moved }
}

/**
 * A file's text with new records added, or undefined when none is new: a run it already holds (seen
 * again after a reload) and a limit reading that repeats its last one are left out.
 */
export const mergeUsage = (existing: string, records: readonly UsageRecord[]): string | undefined => {
  const runs = new Set<string>()
  const last = new Map<string, LimitRecord>()
  const seen = (r: UsageRecord) => {
    if (r.type === 'run') runs.add(r.runId)
    else if (r.type === 'limit') last.set(windowKey(r), r)
  }
  for (const line of existing.split('\n')) {
    if (!line.trim()) continue
    try {
      seen(JSON.parse(line) as UsageRecord)
    } catch {
      // A line cut off by a crash: the others still count.
    }
  }
  const added: string[] = []
  for (const r of records) {
    if (r.type === 'run' && runs.has(r.runId)) continue
    if (r.type === 'limit' && !isNews(r, last.get(windowKey(r)))) continue
    seen(r)
    added.push(JSON.stringify(r))
  }
  if (!added.length) return undefined
  return `${existing}${existing && !existing.endsWith('\n') ? '\n' : ''}${added.join('\n')}\n`
}

/** One file per month and session, so two sessions never write to the same one. */
export const usageFileName = (at: number, sessionId: string): string =>
  `${new Date(at).toISOString().slice(0, 7)}-${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}.jsonl`

export const isUsageFile = (name: string): boolean => /^\d{4}-\d{2}-[A-Za-z0-9_-]+\.jsonl$/.test(name)

/** A file whose month ended more than 12 months ago. */
export const isOldUsageFile = (name: string, now: number): boolean => {
  if (!isUsageFile(name)) return false
  const today = new Date(now)
  const months = today.getUTCFullYear() * 12 + today.getUTCMonth() - (Number(name.slice(0, 4)) * 12 + Number(name.slice(5, 7)) - 1)
  return months > 12
}
