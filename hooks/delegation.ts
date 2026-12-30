/**
 * Delegation: which models Claude may use for agents, what they score, how full each plan is and
 * what Claude is told about all of it. No `$` calls, so it is easy to test.
 */
import type { AaRow, Billing, Delegation, Effort, Harness, HarnessModel, LimitState, LimitStates, LimitWindow, Limits, MeterProvider, ModelSettings, Priority, RatingRow, Ratings } from '../types'
import {
  CLAUDE_MODELS,
  FRESH_USAGE_READING_MS,
  MAX_FUTURE_RESET_READING_MS,
  SUBAGENT_MODELS,
  agyFamily,
  claudeWindowApplies,
  harnessEfforts,
  harnessTitle,
  isByokHarness,
  isResetPast,
  limitWindowLabel,
  routeMeterProvider,
  tokenizeArgs,
  CODEX_EFFORTS,
  SUBAGENT_EFFORTS,
  USAGE_KINDS,
  cleanKind,
} from './harness'

type J = Record<string, unknown>
const obj = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : {})
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const finite = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const oneLine = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined
  const one = v.replace(/\s+/g, ' ').trim().slice(0, max).trim()
  return one || undefined
}

// ---------- settings ----------

export const EFFORTS: readonly Effort[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']
export const PRIORITIES: readonly Priority[] = [1, 2, 3, 4, 5]
export const LOW_AT_OPTIONS: readonly Delegation['lowAt'][] = [80, 90, 95]
export const RULE_MAX = 500
export const NOTE_MAX = 200
export const REASON_MAX = 160
export const WARN_MODELS = 12
export const MAX_MODELS = 24
export const USED_UP_AT = 99
/** A used-up window stays so until usage falls this far below, or it resets: readings wobble. */
const USED_UP_HOLD = 2

export const PRIORITY_NAMES: Record<Priority, string> = { 1: 'Lowest cost', 2: 'Save', 3: 'Balanced', 4: 'Strong', 5: 'Most intelligent' }

export const DEFAULT_DELEGATION: Delegation = { isOn: false, priority: 3, picks: {}, rules: [], lowAt: 80, maxEffort: 'high', models: {} }

const isEffort = (v: unknown): v is Effort => EFFORTS.includes(v as Effort)

/** The stored settings with anything unreadable left out. */
export const loadDelegation = (stored: unknown): Delegation => {
  const o = obj(stored)
  const picks: Delegation['picks'] = {}
  for (const [source, ids] of Object.entries(obj(o.picks))) {
    if (Array.isArray(ids)) picks[source] = [...new Set(ids.filter((id): id is string => typeof id === 'string' && !!id))]
  }
  const billing: Record<string, Billing> = {}
  for (const [source, b] of Object.entries(obj(o.billing))) if (b === 'plan' || b === 'api') billing[source] = b
  const maxEffortFor: Record<string, Effort> = {}
  for (const [source, e] of Object.entries(obj(o.maxEffortFor))) if (isEffort(e)) maxEffortFor[source] = e
  const models: Delegation['models'] = {}
  for (const [key, raw] of Object.entries(obj(o.models))) {
    const m = obj(raw)
    const note = oneLine(m.note, NOTE_MAX)
    const coding = finite(m.coding)
    const ratingId = m.ratingId === null ? null : str(m.ratingId)
    const entry: ModelSettings = {
      ...(note ? { note } : {}),
      ...(coding !== undefined && coding >= 0 && coding <= 100 ? { coding } : {}),
      ...(ratingId !== undefined ? { ratingId } : {}),
    }
    if (Object.keys(entry).length) models[key] = entry
  }
  return {
    isOn: o.isOn === true,
    priority: PRIORITIES.find(p => p === o.priority) ?? 3,
    picks,
    rules: Array.isArray(o.rules) ? o.rules.map(r => oneLine(r, RULE_MAX)).filter((r): r is string => !!r) : [],
    lowAt: LOW_AT_OPTIONS.find(x => x === o.lowAt) ?? 80,
    ...(Object.keys(billing).length ? { billing } : {}),
    maxEffort: isEffort(o.maxEffort) ? o.maxEffort : 'high',
    ...(Object.keys(maxEffortFor).length ? { maxEffortFor } : {}),
    models,
  }
}

/** The reason on a card: one line of up to 160 characters. */
export const cleanReason = (v: unknown): string | undefined => oneLine(v, REASON_MAX)

const WHY_LINE = /^\s*\**\s*Why this agent\s*(?:\(([^)]*)\))?\**\s*:\**\s*(.*)$/i

/** A Claude subagent's reason: the "Why this agent:" line its prompt starts with. */
export const spawnReason = (prompt: string): string | undefined => {
  const first = prompt.split('\n').find(l => l.trim())
  return cleanReason(first?.match(WHY_LINE)?.[2])
}

/** The kind of work in that line's bracket: "Why this agent (review): …". */
export const spawnKind = (prompt: string) => cleanKind(prompt.split('\n').find(l => l.trim())?.match(WHY_LINE)?.[1])

// ---------- effort ----------

/** 'none', where a CLI has it, is below minimal; a word that is no effort ranks nowhere. */
const effortRank = (e: string): number => (e === 'none' ? -1 : EFFORTS.indexOf(e as Effort))
export const isAboveEffort = (effort: string | undefined, limit: Effort): boolean =>
  !!effort && effortRank(effort) > effortRank(limit)

export const effortLimit = (d: Delegation, source: string): Effort => d.maxEffortFor?.[source] ?? d.maxEffort

/** The effort built into a model id (Antigravity's gemini-4-neon-xhigh). */
export const effortOfId = (id: string): Effort | undefined =>
  id.toLowerCase().match(/[-_](minimal|low|medium|high|xhigh|max)$/)?.[1] as Effort | undefined

/**
 * The Antigravity id that runs for the effort asked. An id that ends in an effort takes no other one, so
 * the sibling with that effort runs when the CLI lists it and it is within `limit`, else the id named.
 */
export const agyModelFor = (model: string, effort: string | undefined, known: readonly string[], limit: Effort | undefined): string => {
  const own = effortOfId(model)
  if (!own || !effort || effort === own || (limit && isAboveEffort(effort, limit))) return model
  const sibling = `${model.slice(0, -own.length)}${effort}`
  return known.find(id => id.toLowerCase() === sibling.toLowerCase()) ?? model
}

/** The efforts a source's CLI takes. */
export const sourceEfforts = (source: string, harnesses: readonly Harness[]): readonly string[] => {
  if (source === 'claude') return SUBAGENT_EFFORTS
  if (source === 'codex') return CODEX_EFFORTS
  const h = harnesses.find(x => x.id === source)
  return h ? harnessEfforts(h) : []
}

/** The effort a harness's own arguments set, when they spell one out. */
export const argsEffort = (h: Pick<Harness, 'args'>): string | undefined => {
  const words = tokenizeArgs(h.args)
  for (const [i, w] of words.entries()) {
    const [flag, inline] = w.split('=', 2)
    if (flag !== '--reasoning-effort' && flag !== '--effort' && flag !== '--variant') continue
    const value = inline ?? words[i + 1]
    return value && !value.includes('{') ? value : undefined
  }
  return undefined
}

/**
 * The effort to pass when Claude set none and the CLI's own default is above the limit: the
 * highest the CLI takes within the limit. Undefined: leave the call as it is.
 */
export const effortToPass = (asked: string | undefined, cliDefault: string | undefined, levels: readonly string[], limit: Effort): string | undefined =>
  !asked && isAboveEffort(cliDefault, limit)
    ? [...levels].filter(l => effortRank(l) >= 0 && !isAboveEffort(l, limit)).sort((a, b) => effortRank(b) - effortRank(a))[0]
    : undefined

// ---------- model keys and ratings ----------

/**
 * A model's id as ratings are matched: without provider, cloud prefix and date suffixes. A "-v1" is
 * dropped only where it is Bedrock's version (with ":0", after a date, or under "anthropic."):
 * elsewhere it names the model (deepseek-v3).
 */
export const modelKey = (id: string): string => {
  const raw = (id.split('/').pop() ?? id).trim().toLowerCase().replace(/^aa:/, '')
  const isBedrock = /:\d+$/.test(raw) || /^(?:(?:us|eu|apac|global)\.)?anthropic\./.test(raw)
  const key = raw
    .replace(/^(?:(?:us|eu|apac|global)\.)?(?:anthropic|openai|google|meta|mistral|amazon)\./, '')
    .replace(/:\d+$/, '')
    .replace(/(\d)p(\d)/g, '$1-$2')
    .replace(/[._\s]+/g, '-')
    .replace(/([-@](?:20\d{6}|20\d\d-\d\d-\d\d))-v\d+$/, '$1')
  return (isBedrock ? key.replace(/-v\d+$/, '') : key).replace(/[-@](?:20\d{6}|20\d\d-\d\d-\d\d)$/, '')
}

const stripEffortKey = (key: string): string => key.replace(/-(?:minimal|low|medium|high|xhigh|max)$/, '')

/** Router ids pick a model themselves, so no score is theirs. */
export const isNeverMatched = (id: string): boolean => {
  const key = modelKey(id)
  return key === 'auto' || /fusion|orchestrator/.test(key)
}

/** A Claude alias ("opus") matches by the version it runs now. */
const matchKey = (id: string): string => {
  const family = SUBAGENT_MODELS.find(m => m.id === id)
  return family?.name ? modelKey(`claude-${family.name}`) : modelKey(id)
}

const keyed = new WeakMap<readonly RatingRow[], Map<string, RatingRow[]>>()
const rowsByKey = (rows: readonly RatingRow[]) => {
  let map = keyed.get(rows)
  if (!map) {
    map = new Map()
    for (const r of rows) {
      const key = modelKey(r.id)
      map.set(key, [...(map.get(key) ?? []), r])
    }
    keyed.set(rows, map)
  }
  return map
}

/**
 * The rating of a model: the person's own match when they made one (`null`: no match), else the
 * only row with its key, trying again without a trailing effort. Two rows: not rated.
 */
export const matchRating = (id: string, rows: readonly RatingRow[], override?: string | null): RatingRow | undefined => {
  if (override === null) return undefined
  if (override) return rows.find(r => r.id === override)
  if (!id || isNeverMatched(id)) return undefined
  const map = rowsByKey(rows)
  const key = matchKey(id)
  const found = map.get(key) ?? map.get(stripEffortKey(key))
  return found?.length === 1 ? found[0] : undefined
}

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models'
export const AA_URL = 'https://artificialanalysis.ai/api/v2/language/models/free'

const perMillion = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : finite(v)
  return n === undefined || !Number.isFinite(n) ? undefined : Math.round(n * 1e6 * 1e4) / 1e4
}

/**
 * OpenRouter's model list, trimmed to id, name, the two AA scores and the two prices. Variants
 * (":batch"), "~" aliases and routers (negative prices) are left out. `next`: a further page on
 * the same host.
 */
export const parseOpenRouter = (text: string): { rows: RatingRow[]; next?: string } | { error: string } => {
  let data: unknown
  let next: string | undefined
  try {
    const j = JSON.parse(text) as { data?: unknown; links?: { next?: unknown } }
    data = j.data
    const link = str(j.links?.next)
    if (link) next = link.startsWith('/') ? `https://openrouter.ai${link}` : link.startsWith('https://openrouter.ai/') ? link : undefined
  } catch {
    return { error: 'unexpected answer' }
  }
  if (!Array.isArray(data)) return { error: 'unexpected answer' }
  const rows: RatingRow[] = []
  for (const raw of data) {
    const m = obj(raw)
    const id = str(m.id)
    if (!id || id.includes(':') || id.startsWith('~')) continue
    const priceIn = perMillion(obj(m.pricing).prompt)
    const priceOut = perMillion(obj(m.pricing).completion)
    if ((priceIn ?? 0) < 0 || (priceOut ?? 0) < 0) continue
    const aa = obj(obj(m.benchmarks).artificial_analysis)
    const int = finite(aa.intelligence_index)
    // OpenRouter names AA's coding score "coding_agent_index"; "coding_index" is read as well.
    const coding = finite(aa.coding_agent_index) ?? finite(aa.coding_index)
    rows.push({
      id,
      name: str(m.name)?.replace(/^[^:]{1,40}:\s+/, '') ?? id,
      ...(int !== undefined ? { int } : {}),
      ...(coding !== undefined ? { coding } : {}),
      ...(priceIn !== undefined ? { priceIn } : {}),
      ...(priceOut !== undefined ? { priceOut } : {}),
    })
  }
  return { rows, ...(next ? { next } : {}) }
}

/** An AA name split into the model and the effort in its brackets; `skip`: not the reasoning model's figures. */
export const splitAaName = (name: string): { base: string; effort?: Effort; skip?: boolean } => {
  const bracket = name.match(/\(([^()]*)\)\s*$/)
  if (!bracket) return { base: name.trim() }
  const inside = bracket[1]!.toLowerCase()
  const base = name.slice(0, bracket.index).trim()
  if (/non[- ]?reasoning/.test(inside)) return { base, skip: true }
  const word = inside.match(/\b(x-?high|extra high|minimal|low|medium|high|max)\b/)?.[1]
  const effort = word ? ((/^(x-?high|extra high)$/.test(word) ? 'xhigh' : word) as Effort) : undefined
  return { base, ...(effort ? { effort } : {}) }
}

/** One page of AA's free list. A missing or non-numeric figure is not rated, never 0. */
export const parseAa = (text: string): { rows: AaRow[]; hasMore: boolean } | { error: string } => {
  let j: J
  try {
    j = obj(JSON.parse(text))
  } catch {
    return { error: 'unexpected answer' }
  }
  if (!Array.isArray(j.data)) return { error: 'unexpected answer' }
  const rows: AaRow[] = []
  for (const raw of j.data) {
    const m = obj(raw)
    const full = str(m.name)
    if (!full) continue
    const { base, effort, skip } = splitAaName(full)
    if (skip || !base) continue
    const evaluations = obj(m.evaluations)
    const int = finite(evaluations.artificial_analysis_intelligence_index)
    const costs = obj(m.artificial_analysis_intelligence_index_cost ?? evaluations.artificial_analysis_intelligence_index_cost)
    const cost = finite(obj(costs.cost_per_task).total_cost)
    if (int === undefined && cost === undefined) continue
    rows.push({
      id: str(m.id) ?? full,
      name: base,
      ...(str(m.slug) ? { slug: str(m.slug) } : {}),
      ...(effort ? { effort } : {}),
      ...(int !== undefined ? { int } : {}),
      ...(cost !== undefined ? { cost } : {}),
    })
  }
  const page = obj(j.pagination)
  const at = finite(page.page)
  const total = finite(page.total_pages)
  return { rows, hasMore: page.has_more === true || (at !== undefined && total !== undefined && at < total) }
}

/** OpenRouter's rows with AA's per-effort figures laid over them; AA-only models get rows of their own. */
export const mergeRatings = (openRouter: readonly RatingRow[], aa: readonly AaRow[]): RatingRow[] => {
  const byKey = rowsByKey(openRouter)
  const groups = new Map<string, AaRow[]>()
  for (const r of aa) {
    const nameKey = modelKey(r.name)
    const slug = r.slug ? modelKey(r.slug) : ''
    // Only the row's own effort comes off: "-max" may be part of the model's name.
    const bare = r.effort && slug.endsWith(`-${r.effort}`) ? slug.slice(0, -r.effort.length - 1) : slug
    const key = byKey.has(nameKey) ? nameKey : ([slug, bare].find(k => byKey.has(k)) ?? nameKey)
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const figures = (list: readonly AaRow[]) => {
    const efforts: NonNullable<RatingRow['efforts']> = {}
    for (const r of list) {
      if (!r.effort) continue
      const cur = efforts[r.effort] ?? {}
      efforts[r.effort] = {
        ...((cur.int ?? r.int) !== undefined ? { int: cur.int ?? r.int } : {}),
        ...((cur.cost ?? r.cost) !== undefined ? { cost: cur.cost ?? r.cost } : {}),
      }
    }
    // "Effort not stated" figures count only when they are one and the same.
    const unstated = [...new Set(list.filter(r => !r.effort && r.int !== undefined).map(r => r.int!))]
    return {
      ...(Object.keys(efforts).length ? { efforts } : {}),
      ...(unstated.length === 1 ? { aaInt: unstated[0] } : {}),
    }
  }
  const used = new Set<string>()
  const out = openRouter.map(r => {
    const key = modelKey(r.id)
    const list = groups.get(key)
    if (!list || byKey.get(key)!.length !== 1) return r
    used.add(key)
    return { ...r, ...figures(list) }
  })
  for (const [key, list] of groups) {
    if (used.has(key) || byKey.has(key)) continue
    out.push({ id: `aa:${key}`, name: list[0]!.name, ...figures(list) })
  }
  return out
}

const merged = new WeakMap<object, RatingRow[]>()
/** The rows everything reads: the two sources' last good rows, merged. */
export const ratingRows = (ratings: Ratings): RatingRow[] => {
  let rows = merged.get(ratings)
  if (!rows) {
    rows = mergeRatings(ratings.openRouter?.rows ?? [], ratings.aa?.rows ?? [])
    merged.set(ratings, rows)
  }
  return rows
}

/** The ratings file, read back; anything unreadable is left out. */
export const loadRatings = (text: string | undefined): Ratings => {
  if (!text) return {}
  try {
    const j = obj(JSON.parse(text))
    const part = <T>(v: unknown): { at: number; rows: T[] } | undefined => {
      const p = obj(v)
      const at = finite(p.at)
      return at !== undefined && Array.isArray(p.rows) ? { at, rows: p.rows.filter(r => r && typeof r === 'object') as T[] } : undefined
    }
    const openRouter = part<RatingRow>(j.openRouter)
    const aa = part<AaRow>(j.aa)
    return { ...(openRouter ? { openRouter } : {}), ...(aa ? { aa } : {}) }
  } catch {
    return {}
  }
}

// ---------- sources, billing and pools ----------

export type Source = {
  /** 'claude', 'codex' or a harness id. */
  id: string
  title: string
  harness?: Harness
  /** The models its CLI last listed; empty when it lists none. */
  known: HarnessModel[]
  defaultModel: string
  canImage: boolean
}

export type Ctx = {
  delegation: Delegation
  harnesses: readonly Harness[]
  isCodexOn: boolean
  codexModels: readonly string[]
  codexDefault?: string
  rows: readonly RatingRow[]
}

export const isAgy = (h: Pick<Harness, 'preset' | 'parser'> | undefined): boolean => !!h && (h.preset === 'antigravity' || h.parser === 'antigravity')

export const sourcesOf = (ctx: Omit<Ctx, 'delegation' | 'rows'>): Source[] => [
  { id: 'claude', title: 'Claude subagents', known: [...SUBAGENT_MODELS, ...CLAUDE_MODELS.filter(m => !SUBAGENT_MODELS.some(s => s.id === m.id))], defaultModel: '', canImage: false },
  ...(ctx.isCodexOn
    ? [{ id: 'codex', title: 'Codex', known: ctx.codexModels.map(id => ({ id })), defaultModel: ctx.codexDefault ?? '', canImage: true }]
    : []),
  ...ctx.harnesses
    .filter(h => h.isEnabled)
    .map(h => ({
      id: h.id,
      title: harnessTitle(h).title,
      harness: h,
      known: h.models ?? [],
      defaultModel: h.model ?? '',
      // Codex and Antigravity are taken to generate images (not checked against the CLI).
      canImage: isAgy(h),
    })),
]

/** The models ticked for a source: the person's picks, else its default model (Claude: all families). */
export const pickedModels = (d: Delegation, source: Source): string[] =>
  d.picks[source.id] ?? (source.id === 'claude' ? SUBAGENT_MODELS.map(m => m.id) : [source.defaultModel])

/** Whether a model draws on a plan, costs per use, or neither is known. */
export const billingOf = (d: Delegation, source: string, model: string | undefined, harnesses: readonly Harness[]): Billing | 'unknown' => {
  const set = d.billing?.[source]
  if (set) return set
  if (source === 'claude' || source === 'codex') return 'plan'
  const h = harnesses.find(x => x.id === source)
  if (!h) return 'unknown'
  if (isByokHarness(h)) return 'api'
  if (h.preset === 'claude-cli' || h.parser === 'claude' || h.preset === 'copilot' || h.parser === 'copilot' || isAgy(h)) return 'plan'
  if (h.preset === 'opencode' || h.parser === 'opencode') {
    return (model || h.model || '').toLowerCase().startsWith('github-copilot/') ? 'plan' : 'api'
  }
  return 'unknown'
}

/** The account a model draws on: a metered provider (Antigravity by model group), else that harness or provider alone. */
export const poolOf = (source: string, model: string | undefined, harnesses: readonly Harness[]): string => {
  const info = routeMeterProvider(source, model, harnesses)
  if (info) return info.provider === 'antigravity' ? `antigravity:${info.agyGroup ?? 'gemini'}` : info.provider
  const h = harnesses.find(x => x.id === source)
  const m = model || h?.model || ''
  return h?.parser === 'opencode' && m.includes('/') ? `own:${source}:${m.split('/')[0]}` : `own:${source}`
}

export const poolName = (pool: string, harnesses: readonly Harness[]): string => {
  if (pool === 'claude') return 'Claude'
  if (pool === 'codex') return 'Codex'
  if (pool === 'copilot') return 'Copilot'
  if (pool.startsWith('antigravity:')) return `Antigravity ${pool.endsWith('gemini') ? 'Gemini' : pool.endsWith('argon') ? 'Argon' : 'Claude & GPT'}`
  const id = pool.split(':')[1]!
  const h = harnesses.find(x => x.id === id)
  return h ? harnessTitle(h).title : id
}

// ---------- the catalogue ----------

export type EffortFigure = { effort: Effort; int?: number; cost?: number }

export type Entry = {
  source: string
  /** The ids on this line that are within the effort limit; Antigravity's differ only in effort. */
  ids: string[]
  /** Every id on this line, the ones above the limit too. */
  allIds: string[]
  /** The id a stand-in is named by: the highest allowed. */
  model: string
  /** What "the same model elsewhere" compares. */
  key: string
  name?: string
  rating?: RatingRow
  /** Overall intelligence score: AA's with no effort stated (rating.aaInt) where it has one, else OpenRouter's at highest effort. */
  int?: number
  coding?: number
  isCodingYours: boolean
  /** Per-effort figures within the limit, lowest first, three at most. */
  efforts: EffortFigure[]
  priceIn?: number
  priceOut?: number
  priceWord?: string
  note?: string
  billing: Billing | 'unknown'
  pool: string
  canImage: boolean
  limit: Effort
  /** Every id on this line is above the effort limit: marked in settings, left out of the note. */
  isAbove: boolean
}

/** The settings kept for a model: by its key, shared by every source that runs it. */
export const settingsKey = (source: string, model: string, harnesses: readonly Harness[]): string =>
  isAgy(harnesses.find(h => h.id === source)) ? stripEffortKey(matchKey(model)) : matchKey(model)

export const entryFor = (ctx: Ctx, source: Source, ids: string[]): Entry => {
  const agy = isAgy(source.harness)
  const limit = effortLimit(ctx.delegation, source.id)
  const within = agy ? ids.filter(id => !isAboveEffort(effortOfId(id), limit)) : ids
  const rank = (id: string) => effortRank(effortOfId(id) ?? '')
  const model = agy && within.length ? [...within].sort((a, b) => rank(b) - rank(a))[0]! : ids[0]!
  const key = settingsKey(source.id, model, ctx.harnesses)
  const own = ctx.delegation.models[key]
  const listed = source.known.find(m => m.id === model)
  const rating = matchRating(model, ctx.rows, own?.ratingId)
  const coding = own?.coding ?? rating?.coding
  const levels = sourceEfforts(source.id, ctx.harnesses)
  const builtIn = agy ? within.map(effortOfId).filter((e): e is Effort => !!e) : []
  const efforts = EFFORTS.filter(
    e => rating?.efforts?.[e] && !isAboveEffort(e, limit) && (!levels.length || levels.includes(e)) && (!builtIn.length || builtIn.includes(e)),
  )
    .slice(-3)
    .map(effort => ({ effort, ...rating!.efforts![effort]! }))
  return {
    source: source.id,
    ids: within,
    allIds: ids,
    model,
    key,
    name: listed?.name ?? SUBAGENT_MODELS.find(m => m.id === model)?.name,
    rating,
    int: rating?.aaInt ?? rating?.int,
    coding,
    isCodingYours: own?.coding !== undefined,
    efforts,
    priceIn: rating?.priceIn,
    priceOut: rating?.priceOut,
    priceWord: listed?.note?.endsWith(' price') ? listed.note : undefined,
    note: own?.note,
    billing: billingOf(ctx.delegation, source.id, model, ctx.harnesses),
    pool: poolOf(source.id, model, ctx.harnesses),
    canImage: source.canImage,
    limit,
    isAbove: within.length === 0,
  }
}

/** One line per model; Antigravity's effort variants share one. */
const entriesOf = (ctx: Ctx, source: Source, ids: readonly string[]): Entry[] => {
  if (!isAgy(source.harness)) return ids.map(id => entryFor(ctx, source, [id]))
  const groups = new Map<string, string[]>()
  for (const id of ids) {
    const key = id.toLowerCase().replace(/[-_](?:minimal|low|medium|high|xhigh|max)$/, '')
    groups.set(key, [...(groups.get(key) ?? []), id])
  }
  return [...groups.values()].map(g => entryFor(ctx, source, g))
}

export type Catalogue = {
  /** Ticked models their CLI still offers, 24 at most. */
  entries: Entry[]
  /** Ticked models the CLI no longer lists. */
  missing: { source: string; model: string }[]
  /** Ticked models left out by the cap. */
  left: Entry[]
}

export const catalogue = (ctx: Ctx): Catalogue => {
  const missing: Catalogue['missing'] = []
  const bySource = sourcesOf(ctx).map(source => {
    const known = new Set(source.known.map(m => m.id))
    if (source.defaultModel) known.add(source.defaultModel)
    const ids = pickedModels(ctx.delegation, source).filter(id => {
      const isThere = !id || !source.known.length || known.has(id)
      if (!isThere) missing.push({ source: source.id, model: id })
      return isThere
    })
    return entriesOf(ctx, source, ids)
  })
  // Over the cap, every source keeps its first models before any keeps its last.
  const kept = new Set<Entry>()
  for (let i = 0; kept.size < MAX_MODELS && bySource.some(list => i < list.length); i++) {
    for (const list of bySource) if (i < list.length && kept.size < MAX_MODELS) kept.add(list[i]!)
  }
  const all = bySource.flat()
  return { entries: all.filter(e => kept.has(e)), missing, left: all.filter(e => !kept.has(e)) }
}

/** Every model every source lists, ticked or not: what settings suggest from. */
export const allEntries = (ctx: Ctx): Entry[] =>
  sourcesOf(ctx).flatMap(source => entriesOf(ctx, source, source.known.length ? source.known.map(m => m.id) : [source.defaultModel]))

/** The entry for any model a start names, ticked or not. */
export const entryOf = (ctx: Ctx, sourceId: string, model: string | undefined): Entry | undefined => {
  const source = sourcesOf(ctx).find(s => s.id === sourceId)
  return source && entryFor(ctx, source, [model || source.defaultModel])
}

// ---------- limit states ----------

const PROVIDERS: readonly MeterProvider[] = ['claude', 'codex', 'copilot', 'antigravity']

const isFiveHour = (w: LimitWindow) => w.span === '5h' || /(?:^|\s)5h$/.test(w.label)

/**
 * Each window's state after a reading. Low from `lowAt`, used up from 99%; a state holds until the
 * window resets or usage falls 10 points below the threshold, and an old reading keeps it.
 */
export const nextLimitStates = (prev: LimitStates, limits: Limits, lowAt: number, now: number): LimitStates => {
  const out: LimitStates = {}
  for (const [key, s] of Object.entries(prev)) if (s.window.resetsAt !== undefined && s.window.resetsAt > now) out[key] = s
  for (const provider of PROVIDERS) {
    const readAt = limits.readAt?.[provider]
    const age = readAt !== undefined && now > 0 ? now - readAt : 0
    for (const w of limits[provider] ?? []) {
      const key = `${provider}:${w.group ?? ''}:${w.label}`
      if (isResetPast(w, now)) {
        delete out[key]
        continue
      }
      const isUsable = age <= MAX_FUTURE_RESET_READING_MS && (age <= FRESH_USAGE_READING_MS || w.resetsAt !== undefined)
      if (!isUsable) continue
      const was = prev[key]
      const isStillUsedUp = was?.level === 'usedUp' && w.percent > USED_UP_AT - USED_UP_HOLD
      const level = w.percent >= USED_UP_AT || isStillUsedUp ? 'usedUp' : w.percent >= lowAt || (was && w.percent > lowAt - 10) ? 'low' : undefined
      if (level) out[key] = { provider, level, window: w }
      else delete out[key]
    }
  }
  return out
}

/** A low window about to reset is not worth moving work for; a used-up one always counts. */
export const isIgnoredState = (s: LimitState, now: number): boolean => {
  if (s.level !== 'low' || s.window.resetsAt === undefined) return false
  return s.window.resetsAt - now <= (isFiveHour(s.window) ? 20 * 60_000 : 12 * 60 * 60_000)
}

export type Limit = { level: 'low' | 'usedUp'; label: string; resetsAt?: number }

const labelOfState = (s: LimitState): string => {
  if (s.provider === 'copilot') return 'monthly credits'
  if (s.window.span === '5h') return '5-hour limit'
  if (s.window.span === '7d') return 'weekly limit'
  return limitWindowLabel(s.window)
}

/** The worst limit that applies to a model on a source; undefined when its plan has room or has no reading. */
export const limitFor = (states: LimitStates, source: string, model: string | undefined, harnesses: readonly Harness[], now: number): Limit | undefined => {
  const info = routeMeterProvider(source, model, harnesses)
  if (!info) return undefined
  const name = model?.trim() || harnesses.find(h => h.id === source)?.model?.trim() || undefined
  const found = Object.values(states)
    .filter(s => s.provider === info.provider && !isIgnoredState(s, now) && !(s.window.resetsAt !== undefined && s.window.resetsAt <= now))
    .filter(s => info.provider !== 'antigravity' || agyFamily(s.window) === (info.agyGroup ?? 'gemini'))
    .filter(s => info.provider !== 'claude' || claudeWindowApplies(s.window, name))
    .sort((a, b) => Number(b.level === 'usedUp') - Number(a.level === 'usedUp') || b.window.percent - a.window.percent)[0]
  return found && { level: found.level, label: labelOfState(found), resetsAt: found.window.resetsAt }
}

const entryLimit = (states: LimitStates, e: Entry, ctx: Ctx, now: number) => limitFor(states, e.source, e.model, ctx.harnesses, now)

// ---------- stand-ins ----------

export const standInGap = (priority: Priority): number => (priority <= 2 ? 8 : priority === 3 ? 6 : 4)

/**
 * How far apart two models score: the average of the scores both have. Intelligence compares the
 * best allowed effort of each when both have per-effort figures, else OpenRouter's for both. A score
 * whose effort isn't stated is never compared.
 */
export const scoreGap = (a: Entry, b: Entry): number | undefined => {
  const lead = scoreLead(a, b)
  return lead === undefined ? undefined : Math.abs(lead)
}

/** How far `a` scores above `b`, compared as scoreGap says; below zero where `b` is the stronger. */
const scoreLead = (a: Entry, b: Entry): number | undefined => {
  const best = (e: Entry) => [...e.efforts].reverse().find(x => x.int !== undefined)?.int
  const overall = (e: Entry) => e.rating?.int
  const ints: [number | undefined, number | undefined] = best(a) !== undefined && best(b) !== undefined ? [best(a), best(b)] : [overall(a), overall(b)]
  const pairs = [ints, [a.coding, b.coding] as [number | undefined, number | undefined]].filter(
    (p): p is [number, number] => p[0] !== undefined && p[1] !== undefined,
  )
  if (!pairs.length) return undefined
  const mean = (i: 0 | 1) => pairs.reduce((sum, p) => sum + p[i], 0) / pairs.length
  return mean(0) - mean(1)
}

/** Whether stand-ins can be looked for by this model's scores. */
export const hasScore = (e: Entry): boolean => e.rating?.int !== undefined || e.coding !== undefined || e.efforts.some(f => f.int !== undefined)

export type StandIns = {
  /** Two at most, on plans with room. */
  standIns: Entry[]
  /** Set only when no plan has one: the closest ticked pay-per-use model, to ask the person about. */
  paid?: Entry
}

export const standInsFor = (ctx: Ctx, entry: Entry, candidates: readonly Entry[], states: LimitStates, now: number): StandIns => {
  const isLimited = !!entryLimit(states, entry, ctx, now)
  const gap = standInGap(ctx.delegation.priority)
  const price = (e: Entry) => (e.priceIn !== undefined && e.priceOut !== undefined ? e.priceIn + e.priceOut : Infinity)
  const taskCost = (e: Entry) => [...e.efforts].reverse().find(x => x.int !== undefined)?.cost
  /** By cost per task when both have one, else by token price. */
  const byCost = (a: Entry, b: Entry): number => {
    const [x, y] = [taskCost(a), taskCost(b)]
    const [m, n] = x !== undefined && y !== undefined ? [x, y] : [price(a), price(b)]
    return m === n ? 0 : m - n
  }
  const free = candidates.filter(
    c =>
      !c.isAbove &&
      !(c.source === entry.source && c.key === entry.key) &&
      // Another account; on the same one only a model that the limit (say Opus's own) does not reach.
      (c.pool !== entry.pool || isLimited) &&
      !entryLimit(states, c, ctx, now),
  )
  const ranked = (list: readonly Entry[]) => {
    const same = list.filter(c => !!entry.key && c.key === entry.key).sort((a, b) => price(a) - price(b))
    const close = list
      .filter(c => !same.includes(c))
      .flatMap(c => {
        const lead = scoreLead(entry, c)
        return lead === undefined || Math.abs(lead) > gap ? [] : [{ c, loss: Math.max(0, lead) }]
      })
    // What counts is what is lost: a stronger model loses nothing. Within a point of the best, the cheaper one goes first.
    const least = Math.min(...close.map(x => x.loss))
    const isTop = (x: { loss: number }) => x.loss <= least + 1
    const near = close
      .sort((a, b) => Number(isTop(b)) - Number(isTop(a)) || (isTop(a) ? byCost(a.c, b.c) || a.loss - b.loss : a.loss - b.loss || byCost(a.c, b.c)))
      .map(x => x.c)
    return [...same, ...near]
  }
  const standIns = ranked(free.filter(c => c.billing === 'plan')).slice(0, 2)
  const paid = standIns.length ? undefined : ranked(free.filter(c => c.billing !== 'plan'))[0]
  return { standIns, ...(paid ? { paid } : {}) }
}

/** "gemini-4-neon-high on antigravity", "sonnet as a Claude subagent". */
export const modelAt = (e: Pick<Entry, 'source' | 'model'>): string =>
  e.source === 'claude' ? `${e.model || 'its default model'} as a Claude subagent` : `${e.model || 'the default model'} on ${e.source}`

/** How one stand-in reads, after "Instead of …:". */
const standInText = (from: Pick<Entry, 'key' | 'canImage'>, to: Entry): string =>
  `${modelAt(to)}${from.key && from.key === to.key ? ' (same model)' : ''}${from.canImage && !to.canImage ? ' (not for images)' : ''}`

// ---------- the limits message ----------

export type LimitedPlan = {
  pool: string
  name: string
  level: 'low' | 'usedUp'
  label: string
  resetsAt?: number
  lines: { entry: Entry; standIn?: Entry; paid?: Entry }[]
}

/** The plans that are low or used up now, with what each ticked model on them can move to. */
export const limitedPlans = (ctx: Ctx, entries: readonly Entry[], states: LimitStates, now: number): LimitedPlan[] => {
  const groups = new Map<string, LimitedPlan>()
  const add = (pool: string, limit: Limit) => {
    const key = `${pool}|${limit.label}|${limit.level}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { pool, name: poolName(pool, ctx.harnesses), level: limit.level, label: limit.label, resetsAt: limit.resetsAt, lines: [] }))
    return g
  }
  const general = limitFor(states, 'claude', undefined, ctx.harnesses, now)
  if (general) add('claude', general)
  for (const entry of entries) {
    if (entry.isAbove) continue
    const limit = entryLimit(states, entry, ctx, now)
    if (!limit) continue
    const { standIns, paid } = standInsFor(ctx, entry, entries, states, now)
    add(entry.pool, limit).lines.push({ entry, ...(standIns[0] ? { standIn: standIns[0] } : {}), ...(paid ? { paid } : {}) })
  }
  return [...groups.values()]
}

export const LIMITS_HEAD = 'agent-deck limits now (replaces the earlier list):'
export const LIMITS_CLEAR = `${LIMITS_HEAD}\nAll plans with a reading have room.`

const KEEP_CLAUDE =
  'Keep Claude for this conversation: give self-contained work to other plans that have room, also medium-sized work you would normally do yourself, and ask for short reports. This is no reason to use pay-per-use models without asking.'

/** Which plans as a whole are limited, for the closing lines of the limits message. */
const planStanding = (ctx: Ctx, entries: readonly Entry[], states: LimitStates, now: number) => {
  const plans = new Map<string, (Limit | undefined)[]>()
  for (const e of entries) {
    if (e.isAbove || e.billing !== 'plan') continue
    plans.set(e.pool, [...(plans.get(e.pool) ?? []), entryLimit(states, e, ctx, now)])
  }
  if (!plans.has('claude')) plans.set('claude', [limitFor(states, 'claude', undefined, ctx.harnesses, now)])
  const claude = plans.get('claude')!
  const others = [...plans].filter(([pool]) => pool !== 'claude').map(([, list]) => list)
  const isClaudeLimited = claude.every(Boolean)
  return {
    isClaudeLimited,
    isEveryLow: isClaudeLimited && others.every(list => list.every(Boolean)),
    isOthersUsedUp: others.length > 0 && others.every(list => list.every(l => l?.level === 'usedUp')),
    hasOtherRoom: others.some(list => !list.every(Boolean)),
  }
}

/** The short message that goes out when limits change; undefined while every plan has room. */
export const limitsMessage = (ctx: Ctx, entries: readonly Entry[], states: LimitStates, now: number): string | undefined => {
  const limited = limitedPlans(ctx, entries, states, now)
  if (!limited.length) return undefined
  const rows = limited.map(p => {
    const lines = p.lines.map(({ entry, standIn, paid }) => {
      const from = entry.model || 'the default model'
      const to = standIn
        ? `${standInText(entry, standIn)}.`
        : paid
          ? `nothing similar is free on a plan; ${modelAt(paid)} is similar but pay per use, so ask the person first.`
          : !hasScore(entry)
            ? 'no scores to compare, so judge from names and notes.'
            : 'nothing similar is free on another plan.'
      return `Instead of ${from}: ${to}`
    })
    return `- ${p.name}: ${p.label} ${p.level === 'low' ? 'low' : 'used up'}.${lines.length ? ` ${lines.join(' ')}` : ''}`
  })
  const s = planStanding(ctx, entries, states, now)
  const tail = s.isOthersUsedUp
    ? s.isClaudeLimited
      ? 'Every plan except Claude is used up, and Claude is low: say so in your reply before starting anything large. Do the work yourself, or ask the person whether to wait or use a pay-per-use model.'
      : 'Every plan except Claude is used up: say so in your reply before starting anything large. Do the work yourself or with small Claude subagents, or ask the person whether to wait or use a pay-per-use model.'
    : s.isEveryLow
      ? 'Every plan is low: say so in your reply before starting anything large. Do only the delegated work that is needed, and keep it small. Before anything large, ask the person whether to go on, wait for a reset or use a pay-per-use model.'
      : [
          'All other plans with a reading have room.',
          ...(limitFor(states, 'claude', undefined, ctx.harnesses, now)?.level === 'low' && s.hasOtherRoom ? [KEEP_CLAUDE] : []),
        ].join('\n')
  return [LIMITS_HEAD, ...rows, tail].join('\n')
}

/** A model as the pane names it. */
const shownName = (e: Entry): string => e.name ?? e.rating?.name ?? e.model

/** The main pane's line for each limited plan. */
export const paneLimitLines = (ctx: Ctx, entries: readonly Entry[], states: LimitStates, now: number): string[] =>
  limitedPlans(ctx, entries, states, now).map(p => {
    const head = `${p.name} ${p.label} ${p.level === 'low' ? 'low' : 'used up'}.`
    const moved = p.lines.find(l => l.standIn)?.standIn
    if (moved) {
      const source = sourcesOf(ctx).find(s => s.id === moved.source)
      return `${head} Claude is told to use ${shownName(moved)} on ${moved.source === 'claude' ? 'a Claude subagent' : (source?.title ?? moved.source)} instead.`
    }
    if (p.lines.length && p.lines.every(l => !l.paid && !hasScore(l.entry))) return `${head} There is no score to compare, so Claude judges from names and notes.`
    return p.lines.length
      ? `${head} Nothing similar is free on your other plans, so Claude asks before using a pay-per-use model.`
      : head
  })

// ---------- the note ----------

const PRIORITY_BLOCKS: Record<Priority, string> = {
  1: "Priority: cost. Use the cheapest listed model likely to get the piece right, at low or medium effort. Move up only after a cheaper one fell short, or where a mistake would be hard to undo. Delegate only when it saves more than the brief and report cost, and don't pay for second opinions.",
  2: 'Priority: saving. Start with a cheap model at medium effort, and use a mid-range one for real coding. Get a second opinion only when the person asks for one. Delegate when it saves more than the brief and report cost.',
  3: 'Priority: balanced. Match the model to the piece: cheap ones for searches, mechanical edits and summaries, strong ones for design, hard bugs and reviews that matter. When two would do equally well, take the cheaper.',
  4: 'Priority: strong. Use a strong model by default, at the highest effort allowed for hard work, and get a second opinion on important work. Keep cheap models for searches and mechanical edits. Let cost decide between models of similar strength.',
  5: "Priority: intelligence. Use the strongest suitable model for anything that needs judgment, at the highest effort allowed, and get a second opinion from another maker's model on decisions that are costly to get wrong. Keep cheap models for plain lookups. Let cost decide only between models of similar strength. Don't delegate just to use more agents.",
}

const NOTE_INTRO = `agent-deck delegation is on. This replaces any earlier agent-deck note.
The person switched this on as a standing request: start agents on your own judgment, without asking first, Claude subagents included. It also covers choosing each agent's model, a costlier one than your own included, and its effort. What the person says in chat comes first.

When to delegate: work that stands on its own, can run beside yours, needs a fresh pair of eyes (such as a review of your own work), or would fill this conversation with material you won't need again. Do quick questions, small edits and work that needs this whole conversation yourself. No kind of task belongs to a particular agent: judge each piece.`

const NOTE_REST = `Limits: the person has several subscriptions and wants them to last. When a plan is marked low, use a similar model on another plan: the same model elsewhere first, then one of similar strength that can do the job. Stay on a low plan if nothing similar is free on another plan, a rule of the person's says so, or you are resuming an agent there. Don't use a plan marked used up unless the person agrees: going on may cost extra. If every plan is low, or every plan except Claude is used up, say so in your reply before starting anything large, do only the delegated work that is needed and keep it small.

Pay per use: you may choose a listed pay-per-use model when it is the right one for the work, but take a plan when both would do equally well. Never move work to one because a plan is low or used up without asking the person first. The test: would you have chosen it if no plan were low? If not, ask. Say which model, why, and its price, and offer: yes for this work, yes until the limit resets, or no. A yes covers only what they agreed to. If nobody answers, leave that work undone and say so. A model the person names in chat needs no further question.`

/** How to start each kind that has a listed model, and which sources have none. */
const howToStart = (ctx: Ctx, listed: readonly Entry[]): string => {
  const has = (id: string) => listed.some(e => e.source === id)
  const sources = sourcesOf(ctx)
  const none = sources.filter(s => !has(s.id)).map(s => (s.id === 'claude' || s.id === 'codex' ? s.title : s.id))
  const hasOthers = sources.some(s => s.harness && has(s.id))
  const isByName = listed.some(e => isAgy(ctx.harnesses.find(h => h.id === e.source)) && e.ids.some(effortOfId))
  return [
    'How to start one:',
    ...(has('claude') ? [`- Claude subagent: the Agent tool with \`model\` and \`effort\`. Start its prompt with one line, "Why this agent (review): …", with the kind of work in the bracket: ${USAGE_KINDS.join(', ')}.`] : []),
    ...(has('codex') ? ['- Codex: the codex tool, not `codex exec` in a shell.'] : []),
    ...(hasOthers ? ['- The others: agent_run with `harness`, `model` and `effort`.'] : []),
    ...(isByName ? ['- A model whose name ends in its effort (such as -medium) is chosen by that name: give no separate `effort` with it.'] : []),
    ...(has('codex') || hasOthers ? ['- Give codex and agent_run a `reason`, one short line the person sees on the card (if a limit made you choose it, name the limit), and a `kind`, one of the same words.'] : []),
    ...(none.length ? [`- No model is listed for ${none.join(', ')}: use ${none.length === 1 ? 'it' : 'them'} only when the person names one.`] : []),
    `Write a complete brief and run it in the background. Check its report before you call the work done. If an agent fails, choose another and say so in one line.
An agent that plans changes no files and ends with its open questions. Put those to the person, then resume the same agent with the answers.`,
  ].join('\n')
}

export const OFF_NOTE = 'agent-deck delegation is now off: ignore the earlier agent-deck note and limits, and place work as usual.'

export const fmtPrice = (n: number): string => `$${Number.isInteger(n) ? n : n.toFixed(2)}`

const priceText = (e: Entry): string | undefined =>
  e.priceIn !== undefined && e.priceOut !== undefined ? `${fmtPrice(e.priceIn)}/${fmtPrice(e.priceOut)}` : e.priceWord

/** A model's scores and price, as its catalogue line and its settings card give them. */
export const scoreText = (e: Entry): string => {
  const yours = e.isCodingYours ? ' yours' : ''
  if (e.efforts.length) {
    const efforts = e.efforts
      .map(f => [f.effort, f.int === undefined ? '–' : String(Math.round(f.int)), f.cost === undefined ? '' : `$${f.cost.toFixed(2)}`].filter(Boolean).join(' '))
      .join(', ')
    return [efforts, `coding ${e.coding === undefined ? '–' : Math.round(e.coding)}${yours}`, priceText(e)].filter(Boolean).join('; ')
  }
  const scores =
    e.int === undefined && e.coding === undefined
      ? '–'
      : `${e.int === undefined ? '–' : Math.round(e.int)}${e.rating?.aaInt === undefined ? '' : ' (effort not stated)'}/${e.coding === undefined ? '–' : Math.round(e.coding)}${yours}`
  return [scores, priceText(e)].filter(Boolean).join(', ')
}

const entryLine = (e: Entry): string => {
  const what = e.source === 'claude' && e.name ? `${e.model} (${e.name})` : e.ids.join(', ') || 'its default model'
  return `- ${what}: ${scoreText(e)}${e.note ? `. ${e.note}` : ''}`
}

const sourceHeading = (ctx: Ctx, source: Source, entries: readonly Entry[]): string => {
  const kinds = new Set(entries.map(e => e.billing))
  const h = source.harness
  if (source.id === 'claude') return `${source.title} (${kinds.has('api') ? 'pay per use' : 'Claude plan, the same limits as this conversation'})`
  if (source.id === 'codex') return `Codex (${kinds.has('api') ? 'pay per use' : 'ChatGPT plan'}; can generate images)`
  const plan = isAgy(h) ? 'Google plan' : h!.parser === 'copilot' ? 'plan, monthly credits' : h!.parser === 'claude' ? 'Claude plan, the same limits as this conversation' : 'plan'
  const billing =
    kinds.has('plan') && kinds.has('api')
      ? 'pay per use; github-copilot/… models use the Copilot plan'
      : kinds.has('plan')
        ? plan
        : kinds.has('api')
          ? 'pay per use'
          : 'billing not known, treat as pay per use'
  return `${source.id}, ${source.title} (${billing})`
}

const catalogueHeading = (entries: readonly Entry[]): string => {
  const hasEfforts = entries.some(e => e.efforts.length > 0)
  const hasPlain = entries.some(e => e.efforts.length === 0)
  const rest =
    '"yours" marks the person\'s own. "–" means not rated, not weak. A cheap token price can still mean a costly run if the model uses many tokens. Use a model that isn\'t listed only when the person names it.'
  if (!hasEfforts) {
    return `Available models, as intelligence/coding score, then API price in US$ per million tokens in/out. Scores: Artificial Analysis via OpenRouter, at highest effort unless marked, one per model, not per effort; ${rest}`
  }
  return (
    `Available models. A line with efforts gives for each one the effort, intelligence score and cost per task in US$, then the coding score at highest effort.` +
    (hasPlain ? ' Other lines give intelligence/coding score, at highest effort unless marked.' : '') +
    ` Last comes the API price in US$ per million tokens in/out. Scores: Artificial Analysis; coding scores via OpenRouter; ${rest}`
  )
}

const effortLine = (ctx: Ctx): string => {
  const d = ctx.delegation
  const sources = new Set(sourcesOf(ctx).map(s => s.id))
  const exceptions = Object.entries(d.maxEffortFor ?? {})
    .filter(([source, e]) => sources.has(source) && e !== d.maxEffort)
    .map(([source, e]) => `${source}: ${e}`)
  return `Highest effort: ${d.maxEffort}${exceptions.length ? ` (${exceptions.join(', ')})` : ''}. Go above it only when the person asks for more effort in chat.`
}

export const delegationNote = (ctx: Ctx, entries: readonly Entry[] = catalogue(ctx).entries): string => {
  const listed = entries.filter(e => !e.isAbove)
  const lines = sourcesOf(ctx).flatMap(source => {
    const mine = listed.filter(e => e.source === source.id)
    return mine.length ? [sourceHeading(ctx, source, mine), ...mine.map(entryLine)] : []
  })
  const rules = ctx.delegation.rules
  return [
    NOTE_INTRO,
    PRIORITY_BLOCKS[ctx.delegation.priority],
    NOTE_REST,
    howToStart(ctx, listed),
    [catalogueHeading(listed), '', ...(lines.length ? lines : ['(No model is ticked: use one only when the person names it.)'])].join('\n'),
    ...(rules.length ? [["The person's rules, which come before your own choice:", ...rules.map(r => `- ${r}`)].join('\n')] : []),
    effortLine(ctx),
  ].join('\n\n')
}

export type Sent = { note?: string; limits?: string }

/** What goes with the next prompt, given what Claude already has (`sent`) and should have (`want`, no note: off). */
export const delegationContext = (want: Sent, sent: Sent): { add: string[]; sent: Sent } => {
  if (!want.note) return { add: sent.note ? [OFF_NOTE] : [], sent: {} }
  const limits = want.limits ?? (sent.limits && sent.limits !== LIMITS_CLEAR ? LIMITS_CLEAR : sent.limits)
  return {
    add: [...(want.note !== sent.note ? [want.note] : []), ...(limits && limits !== sent.limits ? [limits] : [])],
    sent: { note: want.note, ...(limits ? { limits } : {}) },
  }
}

// ---------- the check at each start ----------

/** What Claude has been told or refused once: a plan's low state, a call, a paid model. */
export const toldKey = (pool: string, limit: Pick<Limit, 'label' | 'level'>) => `told:${pool}:${limit.label}:${limit.level}`

/** The keys for every plan the limits message names. */
export const toldKeys = (plans: readonly LimitedPlan[]): string[] => plans.map(p => toldKey(p.pool, p))

/** Changes when a plan gets low, used up or has room again. */
export const limitSignature = (plans: readonly LimitedPlan[]): string =>
  plans.map(p => `${p.pool}:${p.label}:${p.level}`).sort().join(',')

export type StartRequest = {
  source: string
  model?: string
  effort?: string
  /** A resume is never refused over effort or the list, and only a used-up plan stops it. */
  isResume?: boolean
  /** A Claude subagent with no model given: it runs the main model or its type's, which is not held to the list. */
  isInherited?: boolean
}

export type StartCheck = {
  /** Why it is not started. */
  deny?: string
  /** A limit to say in the reply of a run that starts. */
  mention?: string
  remember: string[]
  /** Allowances this start used up. */
  forget: string[]
}

/** How long after an effort refusal the same source, model and effort may go through, once. */
export const EFFORT_OK_MS = 10 * 60_000

/** An effort above the limit: the refusal and what to remember, or the allowance an earlier one left. */
const effortRefusal = (req: StartRequest, ctx: Ctx, now: number, memory: ReadonlySet<string>): { text?: string; remember?: string; used?: string } => {
  if (req.isResume) return {}
  const limit = effortLimit(ctx.delegation, req.source)
  const agy = isAgy(ctx.harnesses.find(h => h.id === req.source))
  const model = req.model || ctx.harnesses.find(h => h.id === req.source)?.model
  const effort = [req.effort, agy && model ? effortOfId(model) : undefined].find(e => isAboveEffort(e, limit))
  if (!effort) return {}
  const key = `effort:${req.source}:${model ?? ''}:${effort}@`
  const used = [...memory].find(k => k.startsWith(key) && now - Number(k.slice(key.length)) <= EFFORT_OK_MS)
  if (used) return { used }
  const who = req.source === 'claude' ? 'Claude subagents' : req.source
  return {
    remember: `${key}${now}`,
    text: `effort ${effort} is above the highest the person allows for ${who} (${limit}). Use ${limit} or lower. If they asked for more effort in chat, call again with the same model and effort.`,
  }
}

/** "9 hours", "25 minutes", "2 days". */
const spanWords = (ms: number): string => {
  const mins = Math.max(1, Math.round(ms / 60_000))
  const [n, unit] = mins < 60 ? [mins, 'minute'] : mins < 2880 ? [Math.round(mins / 60), 'hour'] : [Math.round(mins / 1440), 'day']
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}

const limitRefusal = (req: StartRequest, ctx: Ctx, states: LimitStates, now: number, memory: ReadonlySet<string>): { text?: string; mention?: string; remember: string[] } => {
  const entry = entryOf(ctx, req.source, req.model)
  if (!entry) return { remember: [] }
  const entries = catalogue(ctx).entries
  const limit = limitFor(states, req.source, entry.model, ctx.harnesses, now)
  const name = poolName(entry.pool, ctx.harnesses)
  if (limit) {
    const mention = `${name}'s ${limit.label} is ${limit.level === 'low' ? 'low' : 'used up'}.`
    const { standIns } = standInsFor(ctx, entry, entries, states, now)
    const instead = standIns[0] ? `Use ${standInText(entry, standIns[0])} instead.` : 'Nothing similar is free on another plan.'
    // Refused once for this source and model while the state lasts; a prompt reworded for the retry is the same start.
    const told = toldKey(entry.pool, limit)
    const key = `${told}|${req.source}|${entry.model}`
    if (limit.level === 'usedUp') {
      if (memory.has(key)) return { mention, remember: [] }
      const resets = limit.resetsAt !== undefined && limit.resetsAt > now ? ` and resets in ${spanWords(limit.resetsAt - now)}` : ''
      return {
        text: `${name}'s ${limit.label} is used up${resets}. ${instead} To use ${name} anyway, ask the person first, because it may fail or cost extra. If they agreed, call again with the same model.`,
        remember: [key],
      }
    }
    // The limits message tells Claude for every source and model at once.
    if (req.isResume || memory.has(told) || memory.has(key)) return { mention, remember: [] }
    return {
      text: `${name}'s ${limit.label} is low. ${instead} To run it on ${name} anyway (a rule of the person's, say), call again with the same model.`,
      remember: [key],
    }
  }
  if (entry.billing === 'plan' || req.isResume) return { remember: [] }
  const plans = limitedPlans(ctx, entries, states, now)
  const first = plans[0]
  if (!first) return { remember: [] }
  const key = `paid:${limitSignature(plans)}:${req.source}:${entry.model}`
  if (memory.has(key)) return { remember: [] }
  return {
    text: `${entry.model || 'the default model'} on ${req.source} is pay per use, and ${first.name} is ${first.level === 'low' ? 'low' : 'used up'}. If you chose it because of that limit, ask the person first. If they already agreed, or you would have chosen it anyway, call again with the same model.`,
    remember: [key],
  }
}

/** A model the person has not listed for this source: refused once for each, as they may have named it in chat. */
const unlistedRefusal = (req: StartRequest, ctx: Ctx, memory: ReadonlySet<string>): { text?: string; remember?: string } => {
  if (req.isResume || req.isInherited) return {}
  const source = sourcesOf(ctx).find(s => s.id === req.source)
  if (!source) return {}
  const { entries, left } = catalogue(ctx)
  const mine = [...entries, ...left].filter(e => e.source === source.id)
  const model = req.model || source.defaultModel
  // Claude's families and Antigravity's effort variants go by their key, other sources by the exact id.
  const byKey = source.id === 'claude' || isAgy(source.harness)
  const isListed = model ? mine.some(e => e.allIds.includes(model) || (byKey && e.key === settingsKey(source.id, model, ctx.harnesses))) : mine.length > 0
  const key = `unlisted:${source.id}:${model}`
  if (isListed || memory.has(key)) return {}
  const names = mine.filter(e => !e.isAbove).flatMap(e => e.ids).filter(Boolean)
  const what = req.model ? req.model : model ? `the default model, ${model},` : 'the default model'
  const instead = names.length ? `Listed there: ${names.slice(0, 8).join(', ')}. Use one of those` : 'No model is listed there. Use a listed one elsewhere'
  return {
    remember: key,
    text: `${what} on ${source.id} isn't on the person's list. ${instead}, or, if the person named it, call again with the same model.`,
  }
}

/** The checks at a start, the effort limit, the list and the plan's limits, in one refusal. */
export const checkStart = (req: StartRequest, ctx: Ctx, states: LimitStates, now: number, memory: ReadonlySet<string>): StartCheck => {
  if (!ctx.delegation.isOn) return { remember: [], forget: [] }
  const effort = effortRefusal(req, ctx, now, memory)
  const limit = limitRefusal(req, ctx, states, now, memory)
  const unlisted = unlistedRefusal(req, ctx, memory)
  const reasons = [unlisted.text, limit.text, effort.text].filter(Boolean)
  return {
    ...(reasons.length ? { deny: `Not started: ${reasons.join(' Also, ')}` } : {}),
    ...(limit.mention ? { mention: limit.mention } : {}),
    remember: [...limit.remember, ...(unlisted.remember ? [unlisted.remember] : []), ...(effort.remember ? [effort.remember] : [])],
    // An allowance is kept while something else still refuses the start.
    forget: effort.used && !reasons.length ? [effort.used] : [],
  }
}

/** The told keys that still stand: one per window state, so a plan that has room again is "not told" again. */
export const standingKeys = (states: LimitStates): Set<string> =>
  new Set(
    Object.values(states).map(s =>
      toldKey(s.provider === 'antigravity' ? `antigravity:${agyFamily(s.window)}` : s.provider, { level: s.level, label: labelOfState(s) }),
    ),
  )
