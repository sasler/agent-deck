import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement, RenderInput, ToolSpec } from 'claude-code'

import type { Activity, AgentCard, AgyView, CacheState, CodexBin, CodexLimitSource, ForeignCodexRun, Harness, HarnessModel, HarnessParser, HarnessProvider, HarnessUpdateState, HarnessVersion, HarnessVersions, HarnessView, LimitWindow, Limits, MeterChoice, MeterProvider, SettingsSection, Tokens, Delegation, DelegationUi, Effort, LimitStates, Priority, Ratings, RatingsState, UsageRecordState } from '../types'
import {
  AGENT_RESULT_SPEC,
  AGY_VIEWS,
  effortLabel,
  isByokHarness,
  normWatchPath,
  parseCodexShellCommand,
  shownWindows,
  CARD_MAX_BYTES,
  CARD_STALE_MS,
  DEAD_RUNNER_REASON,
  METER_PROVIDERS,
  RUN_PRUNE_AFTER_MS,
  RUN_PRUNE_MAX_PER_PASS,
  RUN_PRUNE_UNDELIVERED_MS,
  cardModelName,
  cardsKey,
  deadRunnerFailure,
  effortProblem,
  evaluatePruneFolder,
  fmtSpan,
  MAX_SELECT_OPTIONS,
  isCodexFindFileName,
  isResetPast,
  isRunFolderName,
  limitSummary,
  missingRunResultMessage,
  codexLiveError,
  parseCodexLimitsOutput,
  pickerLevels,
  planRunPrune,
  readingAge,
  resetNote,
  routeModelOptionLabel,
  shouldRunPrune,
  shouldTakeCodexLimits,
  type PickerLevel,
  type PruneCodexFindCandidate,
  type PruneFolderCandidate,
  CODEX_UPDATE_COMMAND,
  DELIVERY_CLAIM_TTL_MS,
  deliveryClaim,
  deliveryRunKey,
  isDeliveryTaken,
  readDeliveryMark,
  rememberDeliveredRun,
  reportRunKey,
  loadSessionCards,
  loadSingleSessionCards,
  migrateLegacyCards,
  cardsIndexEntryOf,
  isStoreBusy,
  parseCardsIndex,
  reconcileCardsIndex,
  parseRunPid,
  planCardsSave,
  restoreCard,
  PARSERS,
  PRESETS,
  PROVIDER_TYPES,
  agentRunSpec,
  agyLimits,
  applyHarnessEvent,
  cardMarkdown,
  cardOutcome,
  cardTally,
  clipMessage,
  currentStep,
  endMessage,
  latestThought,
  messageOf,
  noteMessage,
  outputParts,
  recentSteps,
  recordStep,
  codexFailure,
  codexModelProblem,
  codexUpdateAction,
  codexUpdateNote,
  compareVersions,
  cliVersionLabel,
  copilotOptionsError,
  harnessIdHint,
  harnessTitle,
  harnessArgs,
  harnessCommand,
  harnessEfforts,
  isFusionModel,
  CODEX_EFFORTS,
  SUBAGENT_MODELS,
  fromPreset,
  harnessError,
  harnessFailure,
  harnessNpmPackage,
  harnessUpdateAction,
  harnessUpdateNote,
  harnessVendor,
  type HarnessUpdateAction,
  updateTargetKey,
  modelQuery,
  parseLine,
  parseModels,
  productName,
  providerEnv,
  providerTypesFor,
  redactSecrets,
  stripAnsi,
  type ModelQuery,
  type CopilotRunOptions,
  pickCodex,
  slugId,
  storedHarnesses,
  type CodexCandidate,
  type CodexFind,
  withFusion,
  USAGE_KINDS,
  cleanKind,
} from './harness'
import { claudeTokens, isOldUsageFile, isUsageFile, limitRecords, mergeUsage, reportedTokens, stepFigures, usageFileName, type LimitRecord, type UsageRecord, type UsageTokens } from './usage'
import {
  AA_URL,
  DEFAULT_DELEGATION,
  EFFORTS,
  LOW_AT_OPTIONS,
  MAX_MODELS,
  OPENROUTER_URL,
  PRIORITIES,
  PRIORITY_NAMES,
  WARN_MODELS,
  allEntries,
  argsEffort,
  billingOf,
  catalogue,
  checkStart,
  cleanReason,
  delegationContext,
  delegationNote,
  effortLimit,
  agyModelFor,
  effortOfId,
  isAgy,
  effortToPass,
  fmtPrice,
  limitFor,
  limitSignature,
  limitedPlans,
  limitsMessage,
  loadDelegation,
  loadRatings,
  nextLimitStates,
  paneLimitLines,
  parseAa,
  parseOpenRouter,
  poolName,
  ratingRows,
  sourceEfforts,
  sourcesOf,
  spawnReason,
  spawnKind,
  poolOf,
  hasScore,
  standInsFor,
  standingKeys,
  toldKeys,
  type Ctx,
  type Entry,
  type Sent,
  type Source,
  type StartRequest,
} from './delegation'
import {
  DEFAULT_WINDOW_MS,
  SLIDER_MIN_TRACK_COLS,
  SLIDER_SHORT_LABEL_COLS,
  cacheView,
  clampKeepWarmHours,
  coldUsd,
  fmtDuration,
  fmtTok,
  fmtUsd,
  freshCache,
  isCold,
  isLimitContinue,
  isGatewayUrl,
  keepWarmHoursOf,
  parseDuration,
  pingEvery,
  priorityLayout,
  priceOf,
  ttlFor,
  warmUsd,
  writeRate,
} from './cache'

const PLUGIN = 'agent-deck'
const PANE = 'agent-deck'
const TOOL = `mcp__${PLUGIN}__codex`
const RESULT_TOOL = `mcp__${PLUGIN}__codex_result`
const CODEX_ACCENT = '#10A37F'
const MAX_OUTPUT = 6000
const MAX_CARDS = 40
const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'

const agents = atom({ plugin: 'agent-deck', key: 'agents' } as const, [] as AgentCard[])
const limits = atom({ plugin: 'agent-deck', key: 'limits' } as const, { codex: [], claude: [] } as Limits)
const expanded = atom({ plugin: 'agent-deck', key: 'expanded' } as const, [] as string[])
const fullOutputAtom = atom({ plugin: 'agent-deck', key: 'fullOutput' } as const, [] as string[])
const detailsAtom = atom({ plugin: 'agent-deck', key: 'detailsOpen' } as const, [] as string[])
const tick = atom({ plugin: 'agent-deck', key: 'tick' } as const, 0)
const cacheAtom = atom({ plugin: 'agent-deck', key: 'cache' } as const, freshCache())
const harnessesAtom = atom({ plugin: 'agent-deck', key: 'harnesses' } as const, [] as Harness[])
const viewAtom = atom({ plugin: 'agent-deck', key: 'harnessView' } as const, { mode: 'cards' } as HarnessView)
const settingsSectionAtom = atom({ plugin: 'agent-deck', key: 'settingsSection' } as const, 'harnesses' as SettingsSection)
const settingsInlineAtom = atom({ plugin: 'agent-deck', key: 'settingsInline' } as const, false)
const modelPickerAtom = atom({ plugin: 'agent-deck', key: 'modelPicker' } as const, {} as Record<string, { group?: string[]; filter?: string }>)
const foundAtom = atom({ plugin: 'agent-deck', key: 'found' } as const, {} as Record<string, boolean>)
/** Which optional providers have a reading: settings read this, not `limits`, whose every new reading would redraw them. */
const limitReadingsAtom = atom({ plugin: 'agent-deck', key: 'limitReadings' } as const, { copilot: false, antigravity: false })
const codexAtom = atom({ plugin: 'agent-deck', key: 'codexEnabled' } as const, false)
const codexBinAtom = atom({ plugin: 'agent-deck', key: 'codexBin' } as const, {} as CodexBin)
export const harnessVersionsAtom = atom({ plugin: 'agent-deck', key: 'harnessVersions' } as const, { results: {} } as HarnessVersions)
export const harnessUpdatesAtom = atom(
  { plugin: 'agent-deck', key: 'harnessUpdates' } as const,
  {} as Record<string, HarnessUpdateState>,
)
const DEFAULT_METERS: MeterChoice = { mode: 'all', selected: METER_PROVIDERS.map(m => m.id) }
const AGY_ACCENT = '#3186FF'
const metersAtom = atom({ plugin: 'agent-deck', key: 'meters' } as const, DEFAULT_METERS)
const delegationAtom = atom({ plugin: 'agent-deck', key: 'delegation' } as const, DEFAULT_DELEGATION)
const ratingsAtom = atom({ plugin: 'agent-deck', key: 'ratings' } as const, { hasKey: false } as RatingsState)
const limitStatesAtom = atom({ plugin: 'agent-deck', key: 'limitStates' } as const, {} as LimitStates)
const delegationUiAtom = atom({ plugin: 'agent-deck', key: 'delegationUi' } as const, {} as DelegationUi)
const usageRecordAtom = atom({ plugin: 'agent-deck', key: 'usageRecord' } as const, { isOn: true } as UsageRecordState)
const deliveredRunsAtom = atom({ plugin: 'agent-deck', key: 'deliveredRuns' } as const, [] as string[])
const foreignCodexAtom = atom({ plugin: 'agent-deck', key: 'foreignCodex' } as const, [] as ForeignCodexRun[])
const COPILOT_ACCENT = '#8957E5'
/** Rows of an agent's latest message an open card shows while it runs, and of its result once finished; Show all lifts both. */
const MESSAGE_ROWS = 6
const RESULT_ROWS = 12
/** Pane body columns under which a folded card leaves its model out, so how it turned out stays readable. */
const OUTCOME_ONLY_BELOW = 56
/** Finished steps an open card lists under its totals. */
const DONE_STEPS = 4

/**
 * The top row's glyphs, one per control. Buttons take only text, so these are characters, with
 * U+FE0E asking for the plain text form rather than a color emoji where a font has both.
 */
const ICON = { keepWarm: '\u2668\uFE0E', delegation: '\u21C4', settings: '\u2699\uFE0E' } as const
/** Pane body columns from which the top row spells out "\u2668 Keep warm"; narrower, \u2668 alone. */
const KEEP_WARM_WORDS_FROM = 64

type $T = EngineInterface

// ---------- pricing (API-equivalent estimate; the table lives in ./cache) ----------

/** A subagent's cost: its cache writes at the 5-minute rate (1.25x input). */
export const costOf = (model: string, t: Omit<Tokens, 'reasoning'>): number | undefined => {
  const p = priceOf(model)
  if (!p) return undefined
  return (
    (t.input * p.input +
      t.output * p.output +
      t.cacheRead * p.cacheRead +
      t.cacheWrite * p.input * 1.25) /
    1_000_000
  )
}

// ---------- formatting ----------

export const fmtTokens = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`

export const fmtElapsed = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
}

/** Cells of a meter `width` wide that `percent` fills. */
export const filledCells = (percent: number, width: number): number =>
  Math.round((Math.min(100, Math.max(0, percent)) / 100) * width)

async function setKeepWarmHours($: $T, hours: number) {
  const next = clampKeepWarmHours(hours)
  if (next === 0) await stopKeepWarm($)
  else await startKeepWarm($, next * HOUR)
}

/** Share of a card's prompt tokens served from cache, in percent; undefined before any. */
export const cacheHitPercent = (t: Tokens): number | undefined => {
  const prompt = t.input + t.cacheRead + t.cacheWrite
  return prompt > 0 ? (t.cacheRead / prompt) * 100 : undefined
}

/** Cuts `text` to `max` characters with an ellipsis. */
export const clip = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`

const limitColor = (p: number) => (p >= 80 ? 'error' : p >= 50 ? 'warning' : 'success')

/** The theme's status colors as hex, for SVG, which cannot name a theme color. */
const SVG_COLORS = { success: '#3FB950', warning: '#D29922', error: '#F85149' } as const

/** A thick rounded progress bar, stretched to whatever width its slot gives it. */
export const barSvg = (percent: number, fill: string): string => {
  const w = Math.round(Math.min(100, Math.max(0, percent)) * 10)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="8" viewBox="0 0 1000 8" preserveAspectRatio="none">' +
    '<rect width="1000" height="8" rx="4" fill="#8B949E" fill-opacity="0.3"/>' +
    (w > 0 ? `<rect width="${Math.max(w, 8)}" height="8" rx="4" fill="${fill}"/>` : '') +
    '</svg>'
  )
}

const windowName = (w: LimitWindow) =>
  w.name ?? (w.label === '5h' ? '5-hour limit' : w.label === '7d' ? 'Weekly limit' : `${w.label} limit`)

/** Short tag and full name of each Claude window; Team and Enterprise plans report more than 5h and 7d. */
const CLAUDE_WINDOWS: Record<string, { label: string; name: string }> = {
  five_hour: { label: '5h', name: '5-hour limit' },
  seven_day: { label: '7d', name: 'Weekly limit' },
  seven_day_opus: { label: 'Opus', name: 'Weekly Opus limit' },
  seven_day_sonnet: { label: 'Sonnet', name: 'Weekly Sonnet limit' },
  spend_limit: { label: '$', name: 'Spend limit' },
}

/** Every rate-limit window the session reports, the known ones first, in a fixed order. */
export const claudeLimits = (rateLimits: readonly { kind: string; percentUsed: number; resetsAt?: string }[]): LimitWindow[] => {
  const order = Object.keys(CLAUDE_WINDOWS)
  const rank = (kind: string) => (order.includes(kind) ? order.indexOf(kind) : order.length)
  return [...rateLimits]
    .sort((a, b) => rank(a.kind) - rank(b.kind))
    .map(r => {
      const known = CLAUDE_WINDOWS[r.kind]
      const words = r.kind.replace(/_/g, ' ')
      return {
        label: known?.label ?? words,
        name: known?.name ?? `${words[0]?.toUpperCase() ?? ''}${words.slice(1)} limit`,
        percent: r.percentUsed,
        resetsAt: r.resetsAt ? Date.parse(r.resetsAt) || undefined : undefined,
      }
    })
}

/** AI credits from Copilot's nano AI units (`totalNanoAiu`), rounded for display. */
export const fmtCredits = (credits: number): string => {
  if (credits > 0 && credits < 0.01) {
    if (credits < 1e-9) return '<0.000000001'
    return credits.toFixed(9).replace(/0+$/, '').replace(/\.$/, '')
  }
  return credits >= 100 ? String(Math.round(credits)) : credits >= 1 ? credits.toFixed(1) : credits.toFixed(2)
}

/**
 * Copilot's monthly AI credits from `gh api copilot_internal/user`: percent used, the
 * monthly reset, and "used of entitlement". Undefined when unlimited or absent.
 */
export const copilotLimits = (d: unknown): { windows: LimitWindow[]; plan: string } | undefined => {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>
  const q = ((o.quota_snapshots ?? {}) as Record<string, Record<string, unknown>>).premium_interactions
  if (o.token_based_billing === false || (o.token_based_billing !== true && typeof q?.credits_used !== 'number')) return undefined
  if (!q || q.unlimited === true || typeof q.entitlement !== 'number' || q.entitlement <= 0) return undefined
  const used =
    typeof q.credits_used === 'number' && q.credits_used >= 0
      ? q.credits_used
      : q.entitlement - (typeof q.remaining === 'number' ? q.remaining : q.entitlement)
  const percent = typeof q.percent_remaining === 'number' ? 100 - q.percent_remaining : (used / q.entitlement) * 100
  const reset = typeof o.quota_reset_date_utc === 'string' ? Date.parse(o.quota_reset_date_utc) : NaN
  return {
    windows: [{ label: 'mo', name: 'Monthly AI credits', percent: Math.max(0, percent), resetsAt: Number.isNaN(reset) ? undefined : reset }],
    plan: `${fmtCredits(Math.max(0, used))} of ${q.entitlement} AI credits`,
  }
}

/** Whether a provider's meter shows, by the person's choice and what this session used. */
export const isMeterShown = (choice: MeterChoice, p: MeterProvider, used: ReadonlySet<MeterProvider>): boolean =>
  choice.mode === 'all' || (choice.mode === 'session' ? used.has(p) : choice.selected.includes(p))

const toneColor = (tone: 'warm' | 'cold' | 'unknown') => (tone === 'warm' ? 'success' : tone === 'cold' ? 'error' : undefined)

const windowLabel = (minutes: number | undefined): string =>
  minutes === undefined ? '?' : minutes <= 300 ? `${Math.round(minutes / 60)}h` : minutes >= 10080 ? '7d' : `${Math.round(minutes / 1440)}d`

const statusText = (l: Limits): string | undefined => {
  const windows: Record<MeterProvider, LimitWindow[]> = {
    claude: l.claude,
    codex: l.codex,
    copilot: l.copilot ?? [],
    antigravity: l.antigravity ?? [],
  }
  const part = (name: string, ws: LimitWindow[]) =>
    ws.length ? `${name} ${ws.map(w => `${w.label} ${Math.round(w.percent)}%`).join(' · ')}` : ''
  const text = METER_PROVIDERS.map(m => part(m.name, windows[m.id])).filter(Boolean).join('  │  ')
  return text || undefined
}

const emptyTokens = (): Tokens => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 })

const appendOutput = (card: AgentCard, text: string) => {
  card.output = (card.output + text).slice(-MAX_OUTPUT)
}

/** Strips Codex's `pwsh -Command '...'` / `bash -lc '...'` wrapper from a command. */
export const shortCommand = (cmd: string): string => {
  const m = cmd.match(/(?:-Command|-lc|-c)\s+(['"])([\s\S]*)\1\s*$/)
  return (m?.[2] ?? cmd).replace(/\s+/g, ' ').trim()
}

const summarizeInput = (tool: string, input: Record<string, unknown>): string => {
  for (const k of ['command', 'file_path', 'pattern', 'url', 'query', 'path', 'description', 'prompt']) {
    const v = input[k]
    if (typeof v === 'string' && v) return `${tool} ${v.replace(/\s+/g, ' ')}`
  }
  return tool
}

// ---------- Codex config + rollout files ----------

export const parseCodexConfig = (toml: string): { model?: string; effort?: string; provider?: string } => {
  const top = toml.split(/^\s*\[/m)[0] ?? ''
  return {
    model: top.match(/^\s*model\s*=\s*"([^"]+)"/m)?.[1],
    effort: top.match(/^\s*model_reasoning_effort\s*=\s*"([^"]+)"/m)?.[1],
    provider: top.match(/^\s*model_provider\s*=\s*"([^"]+)"/m)?.[1],
  }
}

// ---------- paths ----------

const homeDir = async ($: $T): Promise<string | undefined> =>
  (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))

const codexHome = async ($: $T): Promise<string | undefined> => {
  const explicit = await $.env.get('CODEX_HOME')
  if (explicit) return explicit
  const home = await homeDir($)
  return home ? `${home}/.codex` : undefined
}

const runsRoot = async ($: $T): Promise<string | undefined> => {
  const home = await homeDir($)
  return home ? `${home}/.claude/agent-deck/runs` : undefined
}

const isWindows = async ($: $T) => (await $.env.get('OS')) === 'Windows_NT'

const winPath = (p: string) => p.replace(/\//g, '\\')

// ---------- module state (restarts on reload; $.state keeps the cards) ----------

type RunMeta = {
  id: string
  /** Started before a /clear; its report says so. */
  isFromBeforeClear?: boolean
  title: string
  cwd: string
  sessionId: string
  startedAt: number
  model?: string
  effort?: string
  sandbox?: string
  resume?: string
  /** The Codex CLI the run started with. */
  codexPath?: string
  codexVersion?: string
  /** Why Claude chose it, in one line. */
  reason?: string
  /** The kind of work, for the usage record. */
  kind?: string
}

type Run = RunMeta & { dir: string; threadId?: string; isFinished: boolean; isDelivered?: boolean }

const cards = new Map<string, AgentCard>()
const threadToCard = new Map<string, string>()
const runs = new Map<string, Run>()
let flushPending = false
let ticker: { cancel: () => void } | undefined
let poller: { cancel: () => void } | undefined
let runPoller: { cancel: () => void } | undefined
let cacheTicker: { cancel: () => void } | undefined
let codexDefaults: { model?: string; effort?: string; provider?: string } = {}
let sessionId = ''

const CODEX_TOOL_SPEC: ToolSpec = {
  name: 'codex',
  description:
    'Start a task with OpenAI Codex CLI (codex exec) in the background and return immediately with a run id. ' +
    'Codex runs as its own process, so it survives session drops; its live output, model, tokens and rate limits show in the Agents pane. ' +
    "When it finishes, its final report is delivered to you as a new message automatically: don't poll, sleep or wait for it; continue with other work or end your turn. " +
    'Use codex_result to read a run\'s report or progress on demand. Prefer this over running `codex` through Bash. ' +
    'Leave model/effort/sandbox unset to use ~/.codex/config.toml. Pass `resume` with a thread id from an earlier report to continue that Codex conversation.',
  inputSchema: {
    type: 'object',
    properties: {
      prompt: { type: 'string', description: 'The task for Codex.' },
      title: { type: 'string', description: 'A few words shown on the card.' },
      model: { type: 'string', description: 'Codex model override.' },
      effort: { type: 'string', enum: ['minimal', 'low', 'medium', 'high', 'xhigh'] },
      reason: { type: 'string', description: 'Why Codex and this model, in one short line the person sees on the card.' },
      kind: { type: 'string', description: `The kind of work: ${USAGE_KINDS.join(', ')}.` },
      sandbox: { type: 'string', enum: ['read-only', 'workspace-write', 'danger-full-access'] },
      cwd: { type: 'string', description: 'Working directory; defaults to the session cwd.' },
      resume: { type: 'string', description: 'Codex thread id to continue.' },
    },
    required: ['prompt'],
    additionalProperties: false,
  },
}

const CODEX_RESULT_SPEC: ToolSpec = {
  name: 'codex_result',
  description:
    "Read a background Codex run's report (when finished) or its progress so far. Without `id`, lists this session's Codex runs.",
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string', description: 'The run id the codex tool returned.' } },
    additionalProperties: false,
  },
}

const KEY_CARDS = 'cards'
const KEY_CARDS_INDEX = 'cards-index'
let flushTimer: { cancel: () => void } | undefined
let isSavingCards = false
let hasPendingCardSave = false
let cardSavePromise: Promise<void> | undefined
let hasLoggedCardSaveError = false
/** While agents only write output, their cards are saved this often: every save rewrites the store file all sessions share. */
const CARD_SAVE_EVERY_MS = 10_000
/** Saves that fail in a row on a busy store before it is worth a warning. */
const BUSY_SAVES_BEFORE_WARNING = 5
let busySaves = 0
let lastCardSaveAt = 0
let lastSavedShape = ''
let cardSaveTimer: { cancel: () => void } | undefined
/** Set at session.end: only its own last save still runs, and no timer starts after it. */
let isSessionOver = false

/** What must reach the store at once: which cards there are, and how each one stands. */
const cardsShape = () => `${sessionId}|${[...cards.values()].map(c => `${c.id}:${c.status}`).join(',')}`

/** Saves now when a card was added, finished or went; otherwise at most every CARD_SAVE_EVERY_MS. */
const saveCardsSoon = async ($: $T, isNow = false): Promise<void> => {
  if (isSessionOver && !isNow) return
  const now = await $.clock.now()
  const wait = lastCardSaveAt + CARD_SAVE_EVERY_MS - now
  if (!isNow && wait > 0 && cardsShape() === lastSavedShape) {
    cardSaveTimer ??= $.clock.after(wait, () => {
      cardSaveTimer = undefined
      void saveCardsSoon($, true).catch(() => undefined)
    })
    return
  }
  cardSaveTimer?.cancel()
  cardSaveTimer = undefined
  lastCardSaveAt = now
  lastSavedShape = cardsShape()
  await saveCards($)
}

/** The index as the store really stands, with the cards other sessions saved but it doesn't list. */
const readCardsIndex = async ($: $T, sid: string) => {
  const stored = await $.store.get(KEY_CARDS_INDEX)
  const keys = await $.store.keys().catch(() => undefined)
  if (!Array.isArray(keys)) {
    const index = parseCardsIndex(stored)
    return { index, hasUnlisted: false, hasOwn: sid in index }
  }
  const { index, unlisted, hasOwn } = reconcileCardsIndex(stored, keys, sid)
  for (const other of unlisted) {
    const saved = await $.store.get(cardsKey(other))
    if (saved !== undefined) index[other] = cardsIndexEntryOf(saved)
  }
  return { index, hasUnlisted: unlisted.length > 0, hasOwn }
}

const saveCards = ($: $T): Promise<void> => {
  hasPendingCardSave = true
  if (isSavingCards && cardSavePromise) return cardSavePromise
  isSavingCards = true
  const run = (async () => {
    try {
      while (hasPendingCardSave) {
        hasPendingCardSave = false
        const sid = sessionId
        if (!sid) return
        const list = [...cards.values()].slice(-MAX_CARDS)
        const now = await $.clock.now()
        try {
          const { index: prevIndex, hasUnlisted, hasOwn: hadSession } = await readCardsIndex($, sid)
          const { entry, index, prune } = planCardsSave(prevIndex, sid, list, now, {
            maxCards: MAX_CARDS,
            maxOutput: MAX_OUTPUT,
            maxBytes: CARD_MAX_BYTES,
          })
          if (list.length === 0 && !hadSession && prune.length === 0 && !hasUnlisted) continue
          // Old cards go first: a store near its limit takes the new ones only then.
          for (const oldSid of prune) {
            await $.store.delete(cardsKey(oldSid)).catch(() => undefined)
          }
          if (entry) await $.store.set(cardsKey(sid), entry)
          else if (hadSession) await $.store.delete(cardsKey(sid))
          await $.store.set(KEY_CARDS_INDEX, index)
          busySaves = 0
          hasLoggedCardSaveError = false
        } catch (err) {
          const message = String((err as Error)?.message ?? err)
          busySaves = isStoreBusy(message) ? busySaves + 1 : 0
          // A busy store is tried again a few times; after that, and for any other failure, the next change saves again.
          if (busySaves > 0 && busySaves < BUSY_SAVES_BEFORE_WARNING && !isSessionOver) {
            cardSaveTimer ??= $.clock.after(CARD_SAVE_EVERY_MS, () => {
              cardSaveTimer = undefined
              void saveCardsSoon($, true).catch(() => undefined)
            })
          }
          if (!hasLoggedCardSaveError && (busySaves === 0 || busySaves >= BUSY_SAVES_BEFORE_WARNING)) {
            hasLoggedCardSaveError = true
            $.ui.log(`agent-deck: could not save session cards: ${message.slice(0, 120)}`)
          }
        }
      }
    } finally {
      isSavingCards = false
      if (cardSavePromise === run) cardSavePromise = undefined
    }
  })()
  cardSavePromise = run
  return run
}

const persist = async ($: $T, isNow = false) => {
  if (flushPending) {
    flushTimer?.cancel()
    flushTimer = undefined
    flushPending = false
  }
  const list = [...cards.values()].slice(-MAX_CARDS)
  await update($, agents, () => list)
  if (sessionId) await saveCardsSoon($, isNow).catch(() => undefined)
}

const schedule = ($: $T) => {
  if (flushPending) return
  flushPending = true
  flushTimer = $.clock.after(200, () => {
    flushPending = false
    flushTimer = undefined
    void persist($)
  })
}

const anyRunning = () => [...cards.values()].some(c => c.status === 'running')

const startTicking = ($: $T) => {
  if (ticker) return
  ticker = $.clock.every(1000, () => {
    if (!anyRunning()) {
      ticker?.cancel()
      ticker = undefined
    }
    void update($, tick, n => n + 1)
  })
}

const reviveClaudeCard = ($: $T, card: AgentCard) => {
  if (card.provider === 'claude' && card.status === 'aborted') {
    card.status = 'running'
    card.endedAt = undefined
    startTicking($)
  }
}

const syncLimitReadings = async ($: $T, lim: Limits) => {
  const has = { copilot: (lim.copilot ?? []).length > 0, antigravity: (lim.antigravity ?? []).length > 0 }
  const shown = await read($, limitReadingsAtom)
  // Written only on a change: every write redraws settings, and a redraw closes an open dropdown.
  if (shown.copilot !== has.copilot || shown.antigravity !== has.antigravity) await update($, limitReadingsAtom, () => has)
}

const setLimits = async ($: $T, fn: (l: Limits) => Limits) => {
  const next = await update($, limits, fn)
  const resolved = next ?? (await read($, limits))
  $.ui.status(statusText(resolved))
  await syncLimitReadings($, resolved).catch(() => undefined)
  await syncLimits($, resolved).catch(() => undefined)
  await recordLimits($, resolved).catch(() => undefined)
}

const refreshClaudeLimits = async ($: $T) => {
  const usage = await $.session.usage().catch(() => undefined)
  if (!usage) return
  const claude = claudeLimits(usage.rateLimits)
  const at = await $.clock.now()
  await setLimits($, l => ({ ...l, claude, readAt: { ...l.readAt, claude: at } }))
}

/** Codex's reading, unless a newer one is already shown; a live reading beats a rollout fallback at the same timestamp. */
const setCodexLimits = async ($: $T, ts: number, reading: WatchLimits, source?: CodexLimitSource, liveError?: string) => {
  const codex = toLimitWindows(reading)
  if (!codex.length) return
  await setLimits($, l => {
    const nextError = source === 'live' ? undefined : liveError !== undefined ? liveError : l.codexError
    if (!shouldTakeCodexLimits(l.readAt?.codex, l.codexSource, ts, source)) {
      return nextError === l.codexError ? l : { ...l, codexError: nextError }
    }
    return {
      ...l,
      codex,
      codexPlan: reading.plan,
      codexSource: source ?? l.codexSource ?? 'rollout',
      codexError: nextError,
      readAt: { ...l.readAt, codex: ts },
    }
  })
}

const setCodexError = async ($: $T, error: string) => {
  await setLimits($, l => (l.codexError === error ? l : { ...l, codexError: error }))
}

let version: string | undefined

/** "Agent Deck 0.9.1": the pane's title, with the version read from the plugin's manifest. */
const paneTitle = async ($: $T): Promise<string> => {
  if (version === undefined) {
    try {
      version = String(JSON.parse((await readText($, `${$.plugin.root}/.claude-plugin/plugin.json`)) ?? '{}').version ?? '')
    } catch {
      version = ''
    }
  }
  return version ? `Agent Deck ${version}` : 'Agent Deck'
}

const openPane = ($: $T) => {
  try {
    void paneTitle($)
      .then(title => $.ui.open({ id: PANE, title }))
      .catch(() => {})
  } catch {}
}

/** True while a card belongs to a managed background run whose report has not been delivered yet. */
const hasPendingDelivery = (c: AgentCard): boolean => {
  if (!c.runId) return false
  if (c.provider === 'harness') {
    const r = hruns.get(c.runId)
    return !!r && !r.isDelivered
  }
  if (c.provider === 'codex') {
    const r = runs.get(c.runId)
    return !!r && !r.isDelivered
  }
  return false
}

const addCard = async ($: $T, card: AgentCard) => {
  cards.set(card.id, card)
  while (cards.size > MAX_CARDS) {
    const oldest = [...cards.values()].find(c => c.status !== 'running' && !hasPendingDelivery(c))
    if (!oldest) break
    cards.delete(oldest.id)
  }
  openPane($)
  startTicking($)
  await persist($)
}

export const newCodexCard = (id: string, title: string, startedAt: number, extra: Partial<AgentCard> = {}): AgentCard => ({
  id,
  provider: 'codex',
  title,
  model: codexDefaults.model ?? 'codex',
  effort: codexDefaults.effort,
  status: 'running',
  startedAt,
  output: '',
  isThinking: true,
  activity: [],
  tokens: emptyTokens(),
  ...extra,
})

// ---------- the watcher's events ----------

export type WatchEvent =
  | { t: 'hello' }
  | { t: 'limits'; ts: number; limits: WatchLimits; source?: CodexLimitSource }
  | { t: 'run'; run: string; thread: string }
  /** A run another session started with the codex tool. */
  | { t: 'other'; thread: string }
  | { t: 'foreign'; f: string; ts: number; cwd: string }
  | { t: 'meta'; f: string; ts: number; cwd: string; off?: number }
  | { t: 'ctx'; f: string; ts: number; model?: string; effort?: string; off?: number }
  | { t: 'prompt'; f: string; ts: number; text: string; off?: number }
  | { t: 'msg'; f: string; ts: number; text: string; phase?: string; off?: number }
  | { t: 'reason'; f: string; ts: number; text: string; off?: number }
  | { t: 'act'; f: string; ts: number; id: string; label?: string; status: Activity['status']; off?: number }
  /** Any other rollout line: Codex is still writing. */
  | { t: 'beat'; f: string; ts: number; off?: number }
  | { t: 'tok'; f: string; ts: number; tokens?: Omit<Tokens, never>; limits?: WatchLimits; off?: number }
  | { t: 'task'; f: string; ts: number; state: 'running' | 'done' | 'aborted'; off?: number }
  | { t: 'err'; f: string; ts: number; text: string; off?: number }

type WatchLimits = { windows: { minutes?: number; percent: number; resetsAt?: number }[]; plan?: string }

/** Timestamp high-water mark for Codex cards restored from store, used to ignore replayed lines when no byte offset is present. */
const restoredWatermark = new Map<string, number>()

export const toLimitWindows = (l: WatchLimits): LimitWindow[] =>
  l.windows.map(w => ({ label: windowLabel(w.minutes), percent: w.percent, resetsAt: w.resetsAt }))

/** The card a Codex thread feeds: a run's card when the thread is one of ours, else an external one. */
const cardForThread = async ($: $T, thread: string, ts: number): Promise<AgentCard> => {
  const known = threadToCard.get(thread)
  const existing = known ? cards.get(known) : undefined
  if (existing) return existing
  const card = newCodexCard(`codex-${thread}`, 'Codex', ts, { threadId: thread, isExternal: true })
  threadToCard.set(thread, card.id)
  await addCard($, card)
  return card
}

/** Folds an external card that turned out to be one of our runs into the run's card. */
const adoptThread = ($: $T, runId: string, thread: string) => {
  const run = runs.get(runId)
  if (!run) return
  run.threadId = thread
  const runCard = cards.get(`codex-run-${runId}`)
  if (!runCard) return
  runCard.threadId = thread
  const stray = cards.get(`codex-${thread}`)
  if (stray && stray !== runCard) {
    runCard.output = stray.output
    runCard.activity = stray.activity
    runCard.counts = stray.counts
    runCard.lastMessage = stray.lastMessage
    runCard.tokens = stray.tokens
    runCard.model = stray.model
    runCard.effort = stray.effort ?? runCard.effort
    runCard.isThinking = stray.isThinking
    runCard.lastEventAt = Math.max(runCard.lastEventAt ?? 0, stray.lastEventAt ?? 0) || undefined
    runCard.rolloutOffset = Math.max(runCard.rolloutOffset ?? 0, stray.rolloutOffset ?? 0) || undefined
    cards.delete(stray.id)
  }
  threadToCard.set(thread, runCard.id)
  void update($, foreignCodexAtom, list => (list.some(x => x.thread === thread) ? list.filter(x => x.thread !== thread) : list))
  schedule($)
}

/** Takes another session's run off this deck: a card an older version saved, or one drawn before its run folder was read. */
const dropOthersRun = async ($: $T, thread: string) => {
  const foreign = await read($, foreignCodexAtom)
  if (foreign.some(x => x.thread === thread)) await update($, foreignCodexAtom, list => list.filter(x => x.thread !== thread))
  const card = cards.get(threadToCard.get(thread) ?? `codex-${thread}`)
  if (!card?.isExternal || card.runId) return
  cards.delete(card.id)
  threadToCard.delete(thread)
  restoredWatermark.delete(card.id)
  schedule($)
}

/** Folds one watcher event about a Codex thread into its card. */
/** How long a running Codex card has gone without a rollout line, once that passes two minutes. */
export const STALE_MS = CARD_STALE_MS
export const staleFor = (c: AgentCard, now: number): number | undefined => {
  if (c.status !== 'running' || c.provider !== 'codex' || !c.lastEventAt) return undefined
  const quiet = now - c.lastEventAt
  return quiet >= STALE_MS ? quiet : undefined
}

export const applyToCard = (card: AgentCard, ev: Exclude<Extract<WatchEvent, { f: string }>, { t: 'foreign' }>, replayCutoff?: number) => {
  if (ev.off !== undefined) {
    if (card.rolloutOffset !== undefined && ev.off <= card.rolloutOffset) return
    card.rolloutOffset = ev.off
  }
  // Restored cards that had only a timestamp watermark (no saved byte offset) keep timestamp dedup
  // even when replayed events carry offsets, until events pass the watermark.
  const isReplay = replayCutoff !== undefined && ev.ts <= replayCutoff
  const isRunCard = card.runId !== undefined
  card.lastEventAt = Math.max(card.lastEventAt ?? 0, ev.ts)
  switch (ev.t) {
    case 'meta':
      if (card.isExternal && !isReplay) card.startedAt = ev.ts
      break
    case 'ctx':
      if (ev.model) card.model = ev.model
      if (ev.effort) card.effort = ev.effort
      break
    case 'prompt':
      if (card.isExternal && card.title === 'Codex') card.title = ev.text.split('\n')[0]!.slice(0, 70)
      break
    case 'msg':
      if (isReplay) break
      card.isThinking = false
      appendOutput(card, `${ev.text.trimEnd()}\n`)
      noteMessage(card, ev.text)
      break
    case 'reason':
      if (isReplay) break
      appendOutput(card, `${ev.text.split('\n').map(l => `∴ ${l}`).join('\n')}\n`)
      break
    case 'act':
      // A label-less event only closes an activity already shown (a tool call's output).
      if (!ev.label && !card.activity.some(a => a.id === ev.id)) break
      recordStep(card, ev, isReplay)
      if (!isReplay) card.isThinking = !card.activity.some(a => a.status === 'running')
      break
    case 'tok':
      if (ev.tokens) card.tokens = { ...ev.tokens }
      break
    case 'task':
      // A run's card is finished by its exit file; an external one by its rollout.
      if (!isRunCard && !(isReplay && card.status !== 'running')) {
        card.status = ev.state
        card.endedAt = ev.state === 'running' ? undefined : ev.ts
        card.isThinking = ev.state === 'running'
      }
      break
    case 'err':
      if (!isReplay) card.error = redactSecrets(stripAnsi(ev.text)).trim() || ev.text
      break
  }
}

export const applyWatchEvent = async ($: $T, ev: WatchEvent) => {
  if (ev.t === 'hello') return
  if (ev.t === 'limits') {
    await setCodexLimits($, ev.ts, ev.limits, ev.source)
    return
  }
  if (ev.t === 'run') {
    adoptThread($, ev.run, ev.thread)
    return
  }
  if (ev.t === 'other') {
    await dropOthersRun($, ev.thread)
    return
  }
  if (ev.t === 'foreign') {
    if (threadToCard.has(ev.f)) return
    await update($, foreignCodexAtom, list =>
      list.some(x => x.thread === ev.f) ? list : [...list, { thread: ev.f, cwd: ev.cwd, ts: ev.ts }].slice(-20),
    )
    return
  }
  const card = await cardForThread($, ev.f, ev.ts)
  await update($, foreignCodexAtom, list => (list.some(x => x.thread === ev.f) ? list.filter(x => x.thread !== ev.f) : list))
  const cutoff = restoredWatermark.get(card.id)
  if (cutoff !== undefined && ev.ts > cutoff) restoredWatermark.delete(card.id)
  applyToCard(card, ev, cutoff)
  // A thread started outside agent-deck: one record per task, with the thread's counts so far.
  if (ev.t === 'task' && ev.state !== 'running' && card.runId === undefined && (cutoff === undefined || ev.ts > cutoff)) {
    await recordRun($, card, { runId: `${ev.f}:${ev.ts}`, status: ev.state, isCumulative: true }).catch(() => undefined)
  }
  if (ev.t === 'tok' && ev.limits) await setCodexLimits($, ev.ts, ev.limits)
  if (ev.t === 'task' && ev.state === 'running' && (cutoff === undefined || ev.ts > cutoff)) startTicking($)
  schedule($)
}

const WATCHER_BACKOFF_MS = [2_000, 10_000, 60_000]
const WATCHER_QUICK_MS = 30_000
const WATCHER_MAX_QUICK_FAILS = 5
const CLAIM_WINDOW_BEFORE_MS = 5_000
const CLAIM_WINDOW_AFTER_MS = 10 * 60_000
const WATCH_CONTROL_MAX = 50

let watcher: { return?: (value?: unknown) => unknown } | undefined
let watcherWanted = false
let watcherActive = false
let watcherGen = 0
let watcherRestartTimer: { cancel: () => void } | undefined
let watcherQuickFails = 0

type WatchClaim = { from: number; to: number; dirs: string[] }
type WatchControlPatch = { roots?: readonly string[]; threads?: readonly string[]; claim?: WatchClaim }

let controlQueue: Promise<unknown> = Promise.resolve()

const watchControlPath = async ($: $T): Promise<string | undefined> => {
  const home = await homeDir($)
  const sid = sessionId || (await $.session.id().catch(() => ''))
  return home && sid ? `${home}/.claude/agent-deck/watch/${sid}.json` : undefined
}

/**
 * Serializes updates to the session's watch control file through one in-memory queue,
 * writes atomically via bin/control.mjs (temp + rename + O_EXCL lock) with an fs.write
 * fallback for mocked test environments, prunes expired claims, and caps every list.
 * Returns true only when the write actually succeeded.
 */
const updateWatchControl = ($: $T, patch: WatchControlPatch): Promise<boolean> => {
  const job = controlQueue.then(async (): Promise<boolean> => {
    const file = await watchControlPath($)
    if (!file) return false
    const now = await $.clock.now()
    const cleanPatch = {
      now,
      ...(patch.roots?.length ? { roots: patch.roots.map(normWatchPath).filter(Boolean) } : {}),
      ...(patch.threads?.length ? { threads: patch.threads.map(t => t.trim()).filter(Boolean) } : {}),
      ...(patch.claim && patch.claim.dirs.length
        ? {
            claims: [
              {
                from: patch.claim.from,
                to: patch.claim.to,
                dirs: [...new Set(patch.claim.dirs.map(normWatchPath).filter(Boolean))],
              },
            ].filter(c => c.dirs.length > 0),
          }
        : {}),
    }
    const viaScript = await $.process
      .run(['node', `${$.plugin.root}/bin/control.mjs`, file, JSON.stringify(cleanPatch)], { timeoutMs: 5_000 })
      .catch(() => undefined)
    if (viaScript?.exitCode === 0 && viaScript.stdout.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(viaScript.stdout.trim()) as { ok?: boolean }
        if (parsed.ok === true) return true
      } catch {}
    }
    // Fallback when bin/control.mjs is unavailable (e.g. mocked process.run in tests).
    let roots: string[] = []
    let threads: string[] = []
    let claims: WatchClaim[] = []
    try {
      const raw = await readText($, file)
      if (raw) {
        const parsed = JSON.parse(raw) as { roots?: unknown; threads?: unknown; claims?: unknown }
        if (Array.isArray(parsed.roots)) {
          roots = [...new Set(parsed.roots.filter((x): x is string => typeof x === 'string').map(normWatchPath).filter(Boolean))]
        }
        if (Array.isArray(parsed.threads)) {
          threads = [...new Set(parsed.threads.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()))]
        }
        if (Array.isArray(parsed.claims)) {
          for (const w of parsed.claims) {
            if (!w || typeof w !== 'object') continue
            const o = w as { from?: unknown; to?: unknown; dirs?: unknown }
            if (typeof o.from !== 'number' || typeof o.to !== 'number' || !Array.isArray(o.dirs)) continue
            const dirs = [...new Set(o.dirs.filter((d): d is string => typeof d === 'string').map(normWatchPath).filter(Boolean))]
            if (dirs.length) claims.push({ from: o.from, to: o.to, dirs })
          }
        }
      }
    } catch {}
    if (cleanPatch.roots?.length) roots = [...new Set([...roots, ...cleanPatch.roots])].slice(-WATCH_CONTROL_MAX)
    if (cleanPatch.threads?.length) threads = [...new Set([...threads, ...cleanPatch.threads])].slice(-WATCH_CONTROL_MAX)
    if (cleanPatch.claims?.length) claims.push(...cleanPatch.claims)
    claims = claims.filter(w => w.to >= now - 60_000).slice(-WATCH_CONTROL_MAX)
    try {
      await $.fs.write(file, JSON.stringify({ roots, threads, claims }))
      return true
    } catch {
      return false
    }
  })
  controlQueue = job.catch(() => false)
  return job
}

type PendingShellClaim = {
  startedAt: number
  dirs: string[]
  threads: string[]
}
const pendingShellClaims = new Map<string, PendingShellClaim>()

const stagePendingShellClaim = async ($: $T, toolUseId: string, command: unknown): Promise<string> => {
  if (!codexOn || typeof command !== 'string') return ''
  const [startedAt, baseCwd] = await Promise.all([$.clock.now(), $.session.cwd().catch(() => '')])
  const parsed = parseCodexShellCommand(command, baseCwd)
  if (!parsed || (!parsed.dirs.length && !parsed.threads.length)) return ''
  const id = toolUseId || `shell-${startedAt}-${Math.random().toString(36).slice(2, 8)}`
  pendingShellClaims.set(id, { startedAt, dirs: parsed.dirs, threads: parsed.threads })
  return id
}

const commitPendingShellClaim = async ($: $T, toolUseId: string) => {
  const entry = pendingShellClaims.get(toolUseId)
  if (!entry) return
  pendingShellClaims.delete(toolUseId)
  if (!entry.dirs.length && !entry.threads.length) return
  const now = await $.clock.now()
  await updateWatchControl($, {
    ...(entry.threads.length ? { threads: entry.threads } : {}),
    ...(entry.dirs.length
      ? { claim: { from: entry.startedAt - CLAIM_WINDOW_BEFORE_MS, to: now + CLAIM_WINDOW_AFTER_MS, dirs: entry.dirs } }
      : {}),
  })
}

const showForeignCodex = async ($: $T) => {
  const list = await read($, foreignCodexAtom)
  if (!list.length) return
  const imported = [...new Set(list.map(x => x.thread).filter(Boolean))]
  if (!imported.length) return
  const ok = await updateWatchControl($, { threads: imported })
  if (!ok) return
  const importedSet = new Set(imported)
  await update($, foreignCodexAtom, cur => cur.filter(x => !importedSet.has(x.thread)))
}

const stopWatcher = () => {
  watcherGen++
  watcherWanted = false
  watcherActive = false
  watcherRestartTimer?.cancel()
  watcherRestartTimer = undefined
  watcherQuickFails = 0
  void watcher?.return?.(undefined)
  watcher = undefined
}

const startWatcher = ($: $T, args: string[], myGen: number) => {
  if (myGen !== watcherGen || !watcherWanted || !codexOn) return
  void (async () => {
    const startedAt = await $.clock.now()
    if (myGen !== watcherGen || !watcherWanted || !codexOn) return
    let buffer = ''
    let lastError = ''
    try {
      const child = $.process.spawn({ argv: ['node', `${$.plugin.root}/bin/watch.mjs`, ...args] })
      const handle = child as unknown as { return?: (value?: unknown) => unknown }
      if (myGen !== watcherGen || !watcherWanted || !codexOn) {
        void handle.return?.(undefined)
        return
      }
      watcher = handle
      for await (const piece of child) {
        if (myGen !== watcherGen) {
          void handle.return?.(undefined)
          return
        }
        if (piece.stream !== 'stdout') continue
        buffer += piece.text
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('{')) continue
          try {
            await applyWatchEvent($, JSON.parse(line) as WatchEvent)
          } catch {}
        }
      }
    } catch (err) {
      lastError = String((err as Error)?.message ?? err).slice(0, 120)
    }
    // Only the active generation may release state, toast, or schedule a restart.
    if (myGen !== watcherGen) return
    watcher = undefined
    watcherActive = false
    if (!watcherWanted || !codexOn) return
    const elapsed = (await $.clock.now()) - startedAt
    if (myGen !== watcherGen || !watcherWanted || !codexOn) return
    if (elapsed >= WATCHER_QUICK_MS) watcherQuickFails = 1
    else watcherQuickFails++
    if (watcherQuickFails >= WATCHER_MAX_QUICK_FAILS) {
      watcherWanted = false
      $.ui.toast(
        `agent-deck: live Codex view is off after repeated watcher exits (needs Node.js on PATH)${lastError ? `: ${lastError}` : ''}`,
      )
      return
    }
    const delay = WATCHER_BACKOFF_MS[Math.min(watcherQuickFails - 1, WATCHER_BACKOFF_MS.length - 1)]!
    watcherRestartTimer = $.clock.after(delay, () => {
      watcherRestartTimer = undefined
      if (myGen === watcherGen && watcherWanted && codexOn) void startCodexWatcher($)
    })
  })()
}

// ---------- background runs ----------

const readText = async ($: $T, path: string): Promise<string | undefined> => {
  const text = await $.fs.read(path).catch(() => undefined)
  return typeof text === 'string' ? text : undefined
}

const newRunId = async ($: $T) => {
  const now = await $.clock.now()
  return `${now.toString(36)}-${Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0')}`
}

export const codexArgs = (run: RunMeta, lastFile: string): string[] => {
  const args = ['exec']
  if (run.resume) args.push('resume')
  args.push('--json', '--skip-git-repo-check')
  if (run.model) args.push('-m', run.model)
  if (run.effort) args.push('-c', `model_reasoning_effort=${run.effort}`)
  if (run.sandbox) args.push('-c', `sandbox_mode=${run.sandbox}`)
  args.push('-o', lastFile)
  if (run.resume) args.push(run.resume)
  args.push('-')
  return args
}

/** "codex-cli 0.170.0 · C:\…\codex.cmd": which Codex a run started with. */
export const codexBinaryLabel = (path?: string, version?: string) => (path ? `codex-cli ${version ?? '?'} · ${path}` : undefined)

/**
 * Writes the run's folder and starts Codex through bin/run.mjs: a process of its own,
 * detached from this session, started without a shell, with the prompt on its stdin.
 */
const launchRun = async ($: $T, meta: RunMeta, prompt: string, dir: string) => {
  const last = (await isWindows($)) ? `${winPath(dir)}\\last.txt` : `${dir}/last.txt`
  await $.fs.write(`${dir}/prompt.txt`, prompt)
  await $.fs.write(`${dir}/meta.json`, JSON.stringify(meta, null, 2))
  const argv = [meta.codexPath ?? 'codex', ...codexArgs(meta, last)]
  await $.fs.write(`${dir}/spec.json`, JSON.stringify({ argv, cwd: meta.cwd, stdin: prompt }, null, 2))
  const started = await $.process.run(['node', `${$.plugin.root}/bin/run.mjs`, dir], { timeoutMs: 20_000 })
  if (started.exitCode !== 0) throw new Error(started.stderr.trim() || `node exited ${started.exitCode} (the codex tool needs Node.js on PATH)`)
}

// ---------- which Codex CLI: the newest installed, or the one set by hand ----------

const KEY_CODEX_PATH = 'codex-path'
const CODEX_FIND_TTL_MS = 10 * 60_000
type CodexFound = { at: number; find: CodexFind; chosen?: CodexCandidate }
let codexFound: CodexFound | undefined
let codexFinding: Promise<CodexFound> | undefined
let codexFindGen = 0
let codexNoteShown = ''

/** The Codex path set by hand: CODEX_PATH, else the one saved in the Codex settings. */
const codexOverride = async ($: $T): Promise<string | undefined> => {
  const env = (await $.env.get('CODEX_PATH'))?.trim()
  if (env) return env
  const stored = await $.store.get(KEY_CODEX_PATH)
  return typeof stored === 'string' && stored.trim() ? stored.trim() : undefined
}

/**
 * Finds every Codex CLI (bin/codex-find.mjs) and picks the newest, or the override.
 * Kept for ten minutes; `force` looks again. Overlapping checks never let a stale
 * result overwrite a newer one.
 */
const findCodex = async ($: $T, opts: { force?: boolean } = {}): Promise<CodexFound> => {
  const now = await $.clock.now()
  const curBin = await read($, codexBinAtom)
  if (!opts.force && codexFound && curBin.at === codexFound.at && now - codexFound.at < CODEX_FIND_TTL_MS) return codexFound
  if (!opts.force && codexFinding) return codexFinding
  const gen = ++codexFindGen
  await update($, codexBinAtom, cur => ({ ...cur, isChecking: true }))
  const finding = (async () => {
    const root = await runsRoot($)
    if (!root) throw new Error('no home directory (USERPROFILE/HOME)')
    const runId = await newRunId($)
    const file = `${root}/codex-find-${runId}.json`
    const override = await codexOverride($)
    const args = ['node', `${$.plugin.root}/bin/codex-find.mjs`, file]
    if (override) args.push('--override', override)
    let find: CodexFind = { candidates: [], error: 'the Codex finder wrote nothing (it needs Node.js on PATH)' }
    try {
      await $.fs.write(file, '')
      await $.process.run(args, { timeoutMs: 60_000 }).catch(() => undefined)
      try {
        find = JSON.parse((await readText($, file)) ?? '') as CodexFind
      } catch {}
    } finally {
      try {
        await $.fs.remove(file)
      } catch {}
    }
    const result: CodexFound = { at: await $.clock.now(), find, chosen: pickCodex(find) }
    const isEnvOverride = !!(await $.env.get('CODEX_PATH'))?.trim()
    if (gen === codexFindGen) {
      codexFound = result
      await update($, codexBinAtom, cur => ({
        ...find,
        chosen: result.chosen,
        at: result.at,
        override,
        isEnvOverride,
        ...(cur.isUpdating ? { isUpdating: true } : {}),
        ...(cur.updateError && !find.updateError ? { updateError: cur.updateError } : {}),
      }))
      await reconcileCodexUpdate($, result.chosen, result.find.latest)
    }
    return result
  })()
  codexFinding = finding
  try {
    return await finding
  } finally {
    if (codexFinding === finding) codexFinding = undefined
    if (gen === codexFindGen) await update($, codexBinAtom, cur => ({ ...cur, isChecking: false })).catch(() => undefined)
  }
}

type RunOutcome = { status: 'running' | 'done' | 'error'; report: string; code?: number; error?: string }

const outcomeOf = async ($: $T, run: Run): Promise<RunOutcome> => {
  const exit = await readText($, `${run.dir}/exit.txt`)
  if (exit === undefined) return { status: 'running', report: '' }
  const code = Number.parseInt(exit.trim(), 10)
  const report = ((await readText($, `${run.dir}/last.txt`)) ?? '').trim()
  if (code === 0 && report) return { status: 'done', report, code }
  const stderr = (await readText($, `${run.dir}/stderr.log`)) ?? ''
  const events = (await readText($, `${run.dir}/events.jsonl`)) ?? ''
  const error = codexFailure(events, stderr, Number.isNaN(code) ? undefined : code)
  return { status: 'error', report, code, error }
}

const footerOf = (run: Run, card: AgentCard | undefined) => {
  const t = card?.tokens
  return (
    `[codex run ${run.id} · model ${card?.model ?? run.model ?? 'default'}${card?.effort ? ` (${card.effort})` : ''}` +
    `${run.threadId ? ` · thread ${run.threadId}` : ''}` +
    (t ? ` · in ${fmtTokens(t.input + t.cacheRead)} out ${fmtTokens(t.output)}` : '') +
    (run.codexPath ? ` · ${codexBinaryLabel(run.codexPath, run.codexVersion)}` : '') +
    ']'
  )
}

// ---------- delivering a finished run's report ----------

const MAX_DELIVERY_TRIES = 5
/** How old this copy's claim must be before it hands the report over: a copy that claimed in the same moment has written by then. */
const CLAIM_SETTLE_MS = 500
type DeliveryState = {
  tries: number
  nextAt: number
  isSending: boolean
  claim?: string
  claimAt?: number
  /** Set once the report has been accepted so it is never submitted twice, even if writing delivered.txt has to be retried. */
  deliveredAt?: number
  /** True once delivered.txt holds the delivered timestamp. */
  isWritten?: boolean
  /** Exact report text currently in flight with $.prompt.submit so prompt.submit's hook can stamp delivered.txt as soon as next(e) accepts it. */
  sendingText?: string
  onDelivered?: () => void
}
const deliveries = new Map<string, DeliveryState>()

type ClaimResult =
  | { state: 'delivered' }
  | { state: 'owned'; token: string; at: number }
  | { state: 'taken'; token?: string; at?: number }
  | { state: 'claimed'; token: string; at: number }
  | { state: 'none' }
  | { state: 'released' }
  | { state: 'kept' }

/** Serializes delivered.txt updates through bin/claim.mjs (O_EXCL lockfile), without a shell. */
const runClaimScript = async ($: $T, args: string[]): Promise<ClaimResult | undefined> => {
  const r = await $.process.run(['node', `${$.plugin.root}/bin/claim.mjs`, ...args], { timeoutMs: 5_000 }).catch(() => undefined)
  if (!r || r.exitCode !== 0 || !r.stdout) return undefined
  try {
    const parsed = JSON.parse(r.stdout.trim()) as ClaimResult
    return parsed && typeof parsed === 'object' && typeof parsed.state === 'string' ? parsed : undefined
  } catch {
    return undefined
  }
}

const isRunDelivered = async ($: $T, runKey: string): Promise<boolean> => {
  const list = await read($, deliveredRunsAtom).catch(() => [] as string[])
  return list.includes(runKey)
}

const markRunDelivered = async ($: $T, runKey: string): Promise<void> => {
  await update($, deliveredRunsAtom, list => rememberDeliveredRun(list, runKey)).catch(() => undefined)
}

const releaseClaim = async ($: $T, dir: string, token: string | undefined) => {
  if (!token) return
  const res = await runClaimScript($, ['release', dir, token])
  if (res) return
  const file = `${dir}/delivered.txt`
  const mark = readDeliveryMark(await readText($, file))
  if (mark.state === 'claimed' && mark.token === token) {
    await $.fs.write(file, '').catch(() => undefined)
  }
}

const writeDeliveredMark = async ($: $T, dir: string, d: DeliveryState): Promise<boolean> => {
  const at = d.deliveredAt ?? (await $.clock.now())
  d.deliveredAt = at
  d.claim = undefined
  d.claimAt = undefined
  if (d.isWritten) return true
  const res = await runClaimScript($, ['deliver', dir, String(at)])
  if (res?.state === 'delivered') {
    d.isWritten = true
    d.onDelivered?.()
    return true
  }
  try {
    const file = `${dir}/delivered.txt`
    const cur = readDeliveryMark(await readText($, file))
    if (cur.state !== 'delivered') await $.fs.write(file, String(at))
    d.isWritten = true
    d.onDelivered?.()
    return true
  } catch {
    return false
  }
}

const sendReport = async ($: $T, dir: string, what: string, text: string, d: DeliveryState, runKey?: string) => {
  const token = d.claim
  try {
    const entered = await $.prompt.submit({ text })
    if (entered?.drop !== undefined) throw new Error(`refused: ${entered.drop}`)
    if (runKey) await markRunDelivered($, runKey)
    await writeDeliveredMark($, dir, d)
  } catch (err) {
    // If prompt.submit already accepted the report (or another copy delivered it), never release the claim or submit again.
    if (d.deliveredAt !== undefined || (runKey && (await isRunDelivered($, runKey)))) {
      await writeDeliveredMark($, dir, d)
      return
    }
    const at = await $.clock.now()
    d.claim = undefined
    d.claimAt = undefined
    await releaseClaim($, dir, token)
    d.tries++
    d.nextAt = at + 30_000 * d.tries
    if (d.tries >= MAX_DELIVERY_TRIES) {
      $.ui.toast(`agent-deck: gave up delivering ${what} after ${d.tries} tries (${String((err as Error)?.message ?? err).slice(0, 120)}); its result tool still reads it.`)
      d.onDelivered?.()
    }
  } finally {
    d.isSending = false
    d.sendingText = undefined
  }
}

/** Releases claims this copy wrote but has not yet submitted, so a replacement copy delivers them right away instead of waiting out the claim TTL. */
const releaseUnsentClaims = async ($: $T) => {
  for (const [dir, d] of deliveries) {
    if (!d.claim || d.isSending || d.deliveredAt !== undefined) continue
    const token = d.claim
    d.claim = undefined
    d.claimAt = undefined
    await releaseClaim($, dir, token)
  }
}

/**
 * Hands a finished run's report to the model as a new turn, once. Another copy of agent-deck
 * can be watching the same run folder: the copy a reload replaced, still finishing its poll, or
 * the released plugin beside a dev copy. So one poll claims the folder's delivered.txt (atomically
 * through bin/claim.mjs), and a later poll submits the report only if the claim there is still
 * this copy's; a copy that finds another's claim leaves the report alone. A refused or failed
 * submit lets the claim go and is tried again later (30 s, 60 s, ...), five times at most.
 * True once nothing is left to do here.
 */
const deliverReport = async (
  $: $T,
  dir: string,
  what: string,
  text: string,
  onDelivered?: () => void,
  runKey?: string,
): Promise<boolean> => {
  const d = deliveries.get(dir) ?? { tries: 0, nextAt: 0, isSending: false }
  if (onDelivered) d.onDelivered = onDelivered
  deliveries.set(dir, d)
  const file = `${dir}/delivered.txt`
  const now = await $.clock.now()
  if (runKey && (await isRunDelivered($, runKey))) {
    return writeDeliveredMark($, dir, d)
  }
  if (d.deliveredAt !== undefined) {
    if (d.isWritten) return true
    return writeDeliveredMark($, dir, d)
  }
  if (d.isSending) {
    // Keep our claim fresh while $.prompt.submit waits on a long turn, so another copy doesn't take it over.
    if (d.claim && d.claimAt !== undefined && now - d.claimAt >= DELIVERY_CLAIM_TTL_MS / 2) {
      const res = await runClaimScript($, ['refresh', dir, d.claim, String(now)])
      if (res) {
        if (res.state === 'owned') d.claimAt = now
        else if (res.state === 'delivered') {
          d.deliveredAt = now
          d.isWritten = true
          d.claim = undefined
          d.claimAt = undefined
        }
      } else {
        const mark = readDeliveryMark(await readText($, file))
        if (mark.state === 'claimed' && mark.token === d.claim) {
          d.claimAt = now
          await $.fs.write(file, deliveryClaim(d.claim, now)).catch(() => undefined)
        }
      }
    }
    return false
  }
  if (d.tries >= MAX_DELIVERY_TRIES) return true

  if (!d.claim && now >= d.nextAt) {
    const token = `${now.toString(36)}-${Math.floor(Math.random() * 36 ** 6).toString(36)}`
    const res = await runClaimScript($, ['claim', dir, token, String(now), String(DELIVERY_CLAIM_TTL_MS)])
    if (res) {
      if (res.state === 'delivered') {
        d.deliveredAt = now
        d.isWritten = true
        d.claim = undefined
        d.claimAt = undefined
        d.onDelivered?.()
        return true
      }
      if (res.state === 'claimed' || res.state === 'owned') {
        d.claim = res.token
        d.claimAt = res.at
      }
      return false
    }
  } else if (d.claim) {
    const res = await runClaimScript($, ['claim', dir, d.claim, String(now), String(DELIVERY_CLAIM_TTL_MS)])
    if (res) {
      if (res.state === 'delivered') {
        d.deliveredAt = now
        d.isWritten = true
        d.claim = undefined
        d.claimAt = undefined
        d.onDelivered?.()
        return true
      }
      if (res.state === 'taken') {
        d.claim = undefined
        d.claimAt = undefined
        return false
      }
      if (res.state === 'claimed') {
        d.claim = res.token
        d.claimAt = res.at
        return false
      }
      if (res.state === 'owned') {
        if (now - res.at < CLAIM_SETTLE_MS) return false
        if (runKey && (await isRunDelivered($, runKey))) return writeDeliveredMark($, dir, d)
        d.isSending = true
        d.sendingText = text
        void sendReport($, dir, what, text, d, runKey)
        return false
      }
    }
  }

  // Fallback when bin/claim.mjs is unavailable (e.g. mocked process.run in tests).
  const mark = readDeliveryMark(await readText($, file))
  if (runKey && (await isRunDelivered($, runKey))) {
    return writeDeliveredMark($, dir, d)
  }
  if (mark.state === 'delivered') {
    d.deliveredAt = now
    d.isWritten = true
    d.claim = undefined
    d.claimAt = undefined
    d.onDelivered?.()
    return true
  }
  if (mark.state !== 'claimed' || mark.token !== d.claim) {
    d.claim = undefined
    d.claimAt = undefined
    // Another copy is handing it over now: look again on the next poll.
    if (isDeliveryTaken(mark, now) || now < d.nextAt) return false
    const token = `${now.toString(36)}-${Math.floor(Math.random() * 36 ** 6).toString(36)}`
    d.claim = token
    d.claimAt = now
    await $.fs.write(file, deliveryClaim(token, now)).catch(() => {
      d.claim = undefined
      d.claimAt = undefined
    })
    return false
  }
  if (now - mark.at < CLAIM_SETTLE_MS) return false
  d.isSending = true
  d.sendingText = text
  // Submit without stalling other runs in the poll loop while the session is busy.
  void sendReport($, dir, what, text, d, runKey)
  return false
}

/** Marks a finished run on its card and hands its report to the model as a new turn. */
const finishRun = async ($: $T, run: Run, outcome: RunOutcome) => {
  run.isFinished = true
  const card = cards.get(`codex-run-${run.id}`)
  if (card && card.status === 'running') {
    card.status = outcome.status === 'done' ? 'done' : 'error'
    card.endedAt = await $.clock.now()
    card.isThinking = false
    if (outcome.error) card.error = outcome.error
    schedule($)
  } else if (card && card.status === 'error' && outcome.error && card.error !== outcome.error) {
    card.error = outcome.error
    schedule($)
  }
  if (run.sessionId !== sessionId) {
    run.isDelivered = true
    return
  }
  // A resumed thread's counts are the whole thread's.
  if (card) await recordRun($, card, { runId: run.id, isResumed: !!run.resume, isCumulative: !!run.resume }).catch(() => undefined)
  const elapsed = fmtElapsed((card?.endedAt ?? (await $.clock.now())) - run.startedAt)
  const head =
    outcome.status === 'done'
      ? `Background Codex run ${run.id} ("${run.title}")${sinceClear(run)} finished after ${elapsed}. Its report:`
      : `Background Codex run ${run.id} ("${run.title}")${sinceClear(run)} failed after ${elapsed}: ${outcome.error ?? 'unknown error'}${outcome.report ? '\n\nIts last message:' : ''}`
  const text = `[agent-deck] ${head}\n\n${outcome.report}\n\n${footerOf(run, card)}`.trim()
  run.isDelivered = await deliverReport(
    $,
    run.dir,
    `Codex run ${run.id}`,
    text,
    () => {
      run.isDelivered = true
    },
    deliveryRunKey('codex', run.id),
  )
}

let isPollingRuns = false

const pollRuns = async ($: $T) => {
  // A slow pass must not overlap the next tick.
  if (isPollingRuns) return
  isPollingRuns = true
  try {
    for (const run of runs.values()) {
      if (run.isDelivered) continue
      const outcome = await outcomeOf($, run)
      if (outcome.status !== 'running') await finishRun($, run, outcome)
    }
    if (![...runs.values()].some(r => !r.isDelivered)) {
      runPoller?.cancel()
      runPoller = undefined
    }
  } finally {
    isPollingRuns = false
  }
}

const startRunPoller = ($: $T) => {
  if (runPoller) return
  runPoller = $.clock.every(2000, () => void pollRuns($))
}

/** Picks this session's runs back up after a reload or restart: cards, and reports not yet delivered. */
const loadRuns = async ($: $T, root: string) => {
  const entries = await $.fs.list(root).catch(() => [])
  const now = await $.clock.now()
  for (const entry of entries) {
    if (entry.kind !== 'dir' || runs.has(entry.name)) continue
    const dir = `${root}/${entry.name}`
    const raw = await readText($, `${dir}/meta.json`)
    if (!raw) continue
    let meta: RunMeta
    try {
      meta = JSON.parse(raw) as RunMeta
    } catch {
      continue
    }
    if (meta.sessionId !== sessionId || now - meta.startedAt > 3 * 86_400_000) continue
    const run: Run = { ...meta, dir, isFinished: false }
    runs.set(run.id, run)
    const cardId = `codex-run-${run.id}`
    if (!cards.has(cardId)) {
      cards.set(
        cardId,
        newCodexCard(cardId, run.title, run.startedAt, {
          runId: run.id,
          model: run.model ?? codexDefaults.model ?? 'codex',
          ...(run.reason ? { reason: run.reason } : {}),
          ...(run.kind ? { kind: run.kind } : {}),
          binary: codexBinaryLabel(run.codexPath, run.codexVersion),
        }),
      )
    }
  }
  startRunPoller($)
  startTicking($)
}

const progressOf = (card: AgentCard | undefined): string => {
  if (!card) return 'No live view yet.'
  const acts = card.activity.slice(-5).map(a => `  ${a.status === 'running' ? '…' : a.status === 'error' ? '✗' : '·'} ${a.label}`)
  const last = card.output.trim().split('\n').slice(-6).join('\n')
  return [acts.length ? `Recent activity:\n${acts.join('\n')}` : '', last ? `Latest output:\n${last}` : ''].filter(Boolean).join('\n\n')
}

// ---------- other harnesses (Copilot, OpenCode, ...): agent_run ----------

const KEY_HARNESSES = 'harnesses'
const AGENT_TOOL = `mcp__${PLUGIN}__agent_run`
const AGENT_RESULT_TOOL = `mcp__${PLUGIN}__agent_result`

type HarnessRunMeta = {
  id: string
  /** Started before a /clear; its report says so. */
  isFromBeforeClear?: boolean
  harness: string
  name: string
  color: string
  parser: HarnessParser
  title: string
  cwd: string
  sessionId: string
  startedAt: number
  model?: string
  effort?: string
  reason?: string
  kind?: string
  /** Resumed an earlier conversation, whose tokens its counts may include. */
  isResumed?: boolean
}

type HarnessRun = HarnessRunMeta & {
  dir: string
  /** Characters of events.jsonl already read, and the unfinished line after them. */
  offset: number
  partial: string
  final: string
  isFinished: boolean
  isDelivered?: boolean
  /** Last time pid.txt was checked for liveness; undefined on restored runs so they check on the first poll. */
  lastPidCheckAt?: number
  /** Snapshot of the card at finish so delivery still succeeds if the card is ever removed from the pane. */
  finishedCard?: AgentCard
}

const PID_CHECK_INTERVAL_MS = 10_000

/** Checks whether `pid` is still alive via bin/pid-alive.mjs without a shell; undefined when the check cannot run. */
const checkPidAlive = async ($: $T, pid: number): Promise<boolean | undefined> => {
  const r = await $.process.run(['node', `${$.plugin.root}/bin/pid-alive.mjs`, String(pid)], { timeoutMs: 5_000 }).catch(() => undefined)
  if (!r || r.exitCode !== 0 || !r.stdout) return undefined
  try {
    const parsed = JSON.parse(r.stdout.trim()) as { alive?: unknown }
    return typeof parsed.alive === 'boolean' ? parsed.alive : undefined
  } catch {
    return undefined
  }
}

const harnessSecrets = (harnessId: string): string[] | undefined => {
  const key = harnessList.find(h => h.id === harnessId)?.provider?.apiKey?.trim()
  return key ? [key] : undefined
}

const hruns = new Map<string, HarnessRun>()
let harnessList: Harness[] = []
let harnessPoller: { cancel: () => void } | undefined

const harnessRunsRoot = async ($: $T): Promise<string | undefined> => {
  const home = await homeDir($)
  return home ? `${home}/.claude/agent-deck/harness-runs` : undefined
}

const harnessCardId = (runId: string) => `h-run-${runId}`

const newHarnessCard = (meta: HarnessRunMeta): AgentCard => ({
  id: harnessCardId(meta.id),
  provider: 'harness',
  harness: meta.harness,
  providerName: meta.name,
  accent: meta.color,
  title: meta.title,
  model: meta.model ?? meta.name,
  effort: meta.effort,
  ...(meta.reason ? { reason: meta.reason } : {}),
  ...(meta.kind ? { kind: meta.kind } : {}),
  status: 'running',
  startedAt: meta.startedAt,
  output: '',
  isThinking: true,
  activity: [],
  tokens: emptyTokens(),
  runId: meta.id,
})

/** Which harness commands are on PATH. */
const detectHarnesses = async ($: $T, list: readonly Harness[]) => {
  const finder = (await isWindows($)) ? 'where' : 'which'
  const found: Record<string, boolean> = {}
  await Promise.all(
    list.map(async h => {
      const r = await $.process.run([finder, h.command], { timeoutMs: 10_000 }).catch(() => undefined)
      found[h.id] = r?.exitCode === 0
    }),
  )
  await update($, foundAtom, cur => ({ ...cur, ...found }))
  return found
}

const HARNESS_VERSIONS_TTL_MS = 10 * 60_000
let harnessVersionsCheckedAt: number | undefined
let harnessVersionsSig = ''
let harnessVersionsGen = 0
let harnessVersionsChecking: Promise<HarnessVersions> | undefined

const currentHarnesses = async ($: $T): Promise<Harness[]> => {
  const fromAtom = await read($, harnessesAtom)
  return fromAtom.length ? fromAtom : harnessList
}

/**
 * Drops pending update confirmations whose action or target version changed after a version recheck,
 * and clears stale failures once the CLI has reached the target version. Never touches in-flight updates.
 */
const reconcileHarnessUpdates = async ($: $T, list: readonly Harness[], results: Record<string, HarnessVersion>) => {
  const snapshot = await read($, harnessUpdatesAtom)
  if (!Object.keys(snapshot).some(k => k !== 'codex')) return
  await update($, harnessUpdatesAtom, cur => {
    let changed = false
    const next: Record<string, HarnessUpdateState> = { ...cur }
    for (const [id, entry] of Object.entries(cur)) {
      if (id === 'codex' || entry.phase === 'updating' || entry.phase === 'checking') continue
      const h = list.find(x => x.id === id)
      const info = h && h.isEnabled ? results[id] : undefined
      const action = h && h.isEnabled ? harnessUpdateAction(h, info) : undefined
      if (entry.phase === 'confirm') {
        const stillValid =
          !!action &&
          action.kind !== 'manual' &&
          action.display === entry.display &&
          (entry.target === undefined || info?.latest === entry.target)
        if (!stillValid) {
          delete next[id]
          changed = true
        }
      } else if (entry.phase === 'failed') {
        if (info?.version && entry.target && compareVersions(info.version, entry.target) >= 0) {
          delete next[id]
          changed = true
        }
      }
    }
    return changed ? next : cur
  })
}

const reconcileCodexUpdate = async ($: $T, chosen: CodexCandidate | undefined, latest: string | undefined) => {
  const snapshot = await read($, harnessUpdatesAtom)
  if (!snapshot.codex) return
  await update($, harnessUpdatesAtom, cur => {
    const entry = cur.codex
    if (!entry || entry.phase === 'updating' || entry.phase === 'checking') return cur
    const action = codexUpdateAction(chosen, latest)
    if (entry.phase === 'confirm') {
      const stillValid =
        !!action &&
        action.kind !== 'manual' &&
        action.display === entry.display &&
        (entry.target === undefined || latest === entry.target)
      if (!stillValid) {
        const next = { ...cur }
        delete next.codex
        return next
      }
    } else if (entry.phase === 'failed') {
      if (chosen?.version && entry.target && compareVersions(chosen.version, entry.target) >= 0) {
        const next = { ...cur }
        delete next.codex
        return next
      }
    }
    return cur
  })
}

/**
 * Checks installed and latest published CLI versions for enabled harnesses via bin/cli-versions.mjs.
 * Cached for ten minutes (or until the enabled harnesses or their commands change); `force` re-checks now.
 * Overlapping checks never let a stale result overwrite a newer one.
 */
export const checkHarnessVersions = async ($: $T, opts: { force?: boolean } = {}): Promise<HarnessVersions> => {
  const now = await $.clock.now()
  const list = await currentHarnesses($)
  const enabled = list.filter(h => h.isEnabled && h.command.trim())
  const entries = enabled.map(h => {
    const pkg = harnessNpmPackage(h)
    return pkg ? { id: h.id, command: h.command, package: pkg } : { id: h.id, command: h.command }
  })
  const sig = entries.map(e => `${e.id}\0${e.command}\0${e.package ?? ''}`).join('\n')
  const current = await read($, harnessVersionsAtom)
  if (
    !opts.force &&
    current.at !== undefined &&
    harnessVersionsCheckedAt === current.at &&
    now - current.at < HARNESS_VERSIONS_TTL_MS &&
    sig === harnessVersionsSig
  ) {
    return current
  }
  if (!opts.force && harnessVersionsChecking && sig === harnessVersionsSig) return harnessVersionsChecking
  if (!entries.length) {
    harnessVersionsGen++
    harnessVersionsCheckedAt = now
    harnessVersionsSig = ''
    const empty: HarnessVersions = { at: now, isChecking: false, results: {} }
    await update($, harnessVersionsAtom, () => empty)
    await reconcileHarnessUpdates($, list, {})
    return empty
  }

  const gen = ++harnessVersionsGen
  harnessVersionsSig = sig
  await update($, harnessVersionsAtom, cur => ({ ...cur, isChecking: true }))
  const checking = (async (): Promise<HarnessVersions> => {
    const root = await harnessRunsRoot($)
    if (!root) {
      const done: HarnessVersions = { ...current, at: await $.clock.now(), isChecking: false }
      if (gen === harnessVersionsGen) {
        harnessVersionsCheckedAt = done.at
        await update($, harnessVersionsAtom, () => done)
      }
      return done
    }
    const runId = await newRunId($)
    const inFile = `${root}/cli-versions-in-${runId}.json`
    const outFile = `${root}/cli-versions-out-${runId}.json`
    await $.fs.write(inFile, JSON.stringify(entries))
    await $.fs.write(outFile, '')
    await $.process.run(['node', `${$.plugin.root}/bin/cli-versions.mjs`, outFile, inFile], { timeoutMs: 45_000 }).catch(() => undefined)
    type RawResult = {
      version?: string
      path?: string
      viaNpm?: boolean
      isGlobalNpm?: boolean
      package?: string
      latest?: string
      error?: string
    }
    let raw: { at?: number; results?: Record<string, RawResult> } = {}
    try {
      raw = JSON.parse((await readText($, outFile)) ?? '') as typeof raw
    } catch {}
    const results: Record<string, HarnessVersion> = {}
    for (const h of enabled) {
      const r = raw.results?.[h.id]
      if (!r) continue
      const detectedPkg = (r.viaNpm || r.isGlobalNpm) && r.package ? r.package : undefined
      const info: HarnessVersion = {
        ...(r.version ? { version: r.version } : {}),
        ...(r.latest ? { latest: r.latest } : {}),
        ...(r.viaNpm !== undefined ? { viaNpm: r.viaNpm } : {}),
        ...(r.isGlobalNpm !== undefined ? { isGlobalNpm: r.isGlobalNpm } : {}),
        ...(detectedPkg ? { package: detectedPkg } : {}),
        ...(r.path ? { path: r.path } : {}),
        ...(r.error ? { error: r.error } : {}),
      }
      const updateNote = harnessUpdateNote(h, info)
      results[h.id] = updateNote ? { ...info, updateNote } : info
    }
    const at = await $.clock.now()
    const next: HarnessVersions = { at, isChecking: false, results }
    if (gen === harnessVersionsGen) {
      harnessVersionsCheckedAt = at
      await update($, harnessVersionsAtom, () => next)
      await reconcileHarnessUpdates($, list, results)
    }
    return next
  })()
  harnessVersionsChecking = checking
  try {
    return await checking
  } finally {
    if (harnessVersionsChecking === checking) harnessVersionsChecking = undefined
    if (gen === harnessVersionsGen) await update($, harnessVersionsAtom, cur => ({ ...cur, isChecking: false })).catch(() => undefined)
  }
}

/** Re-checks installed and latest CLI versions for enabled harnesses and built-in Codex. */
export const refreshHarnessVersions = ($: $T) =>
  Promise.all([
    checkHarnessVersions($, { force: true }).catch(() => undefined),
    findCodex($, { force: true }).catch(() => undefined),
  ])

// ---------- CLI updates (confirm -> bin/cli-update.mjs -> forced version verification) ----------

type RunnableUpdateAction = Extract<HarnessUpdateAction, { kind: 'npm' | 'self' }>
type TrackedUpdateCard = {
  id: string
  product: string
  target?: string
  isCodex: boolean
  requireTarget: boolean
}
type InFlightUpdate = {
  targetKey: string
  display: string
  phase: 'updating' | 'checking'
  cards: Map<string, TrackedUpdateCard>
  promise: Promise<void>
}
const inFlightUpdates = new Map<string, InFlightUpdate>()

type ResolvedCardUpdate = {
  id: string
  action: RunnableUpdateAction
  targetKey: string
  product: string
  target?: string
  isCodex: boolean
}

const resolveCardUpdate = (
  id: string,
  list: readonly Harness[],
  versions: HarnessVersions,
  codexBin: CodexBin,
): ResolvedCardUpdate | undefined => {
  if (id === 'codex') {
    const action = codexUpdateAction(codexBin.chosen, codexBin.latest)
    if (!action || action.kind === 'manual') return undefined
    return {
      id: 'codex',
      action,
      targetKey: updateTargetKey(action, codexBin.chosen?.path),
      product: productName({ preset: 'codex-builtin' }),
      target: codexBin.latest,
      isCodex: true,
    }
  }
  const h = list.find(x => x.id === id)
  if (!h || !h.isEnabled) return undefined
  const info = versions.results[id]
  const action = harnessUpdateAction(h, info)
  if (!action || action.kind === 'manual') return undefined
  return {
    id,
    action,
    targetKey: updateTargetKey(action, info?.path),
    product: productName(h) || h.name || h.id,
    target: info?.latest,
    isCodex: false,
  }
}

/** All cards currently eligible for the same install target (shared CLI path or global npm package). */
const cardsSharingTarget = (
  primary: ResolvedCardUpdate,
  list: readonly Harness[],
  versions: HarnessVersions,
  codexBin: CodexBin,
): Map<string, TrackedUpdateCard> => {
  const shared = new Map<string, TrackedUpdateCard>()
  const add = (r: ResolvedCardUpdate) => {
    shared.set(r.id, {
      id: r.id,
      product: r.product,
      target: r.target,
      isCodex: r.isCodex,
      requireTarget: true,
    })
  }
  add(primary)
  const codexResolved = resolveCardUpdate('codex', list, versions, codexBin)
  if (codexResolved && codexResolved.targetKey === primary.targetKey) add(codexResolved)
  for (const h of list) {
    if (!h.isEnabled || h.id === primary.id) continue
    const r = resolveCardUpdate(h.id, list, versions, codexBin)
    if (r && r.targetKey === primary.targetKey) add(r)
  }
  return shared
}

/**
 * Starts (or joins) one validated CLI update per install target via bin/cli-update.mjs,
 * then forces a version recheck and verifies the installed CLI reached the target version.
 */
const executeCliUpdate = (
  $: $T,
  targetKey: string,
  action: RunnableUpdateAction,
  initialCards: Map<string, TrackedUpdateCard>,
): Promise<void> => {
  const existing = inFlightUpdates.get(targetKey)
  if (existing) {
    const added: TrackedUpdateCard[] = []
    for (const [cid, card] of initialCards) {
      if (!existing.cards.has(cid)) {
        existing.cards.set(cid, card)
        added.push(card)
      }
    }
    if (added.length) {
      void update($, harnessUpdatesAtom, cur => {
        const next = { ...cur }
        for (const c of added) {
          next[c.id] = { phase: existing.phase, display: existing.display, ...(c.target ? { target: c.target } : {}) }
        }
        return next
      })
    }
    return existing.promise
  }

  const entry: InFlightUpdate = {
    targetKey,
    display: action.display,
    phase: 'updating',
    cards: new Map(initialCards),
    promise: Promise.resolve(),
  }
  inFlightUpdates.set(targetKey, entry)

  const run = (async () => {
    const setCardsPhase = async (phase: 'updating' | 'checking') => {
      entry.phase = phase
      await update($, harnessUpdatesAtom, cur => {
        const next = { ...cur }
        for (const c of entry.cards.values()) {
          next[c.id] = { phase, display: entry.display, ...(c.target ? { target: c.target } : {}) }
        }
        return next
      })
    }

    try {
      await setCardsPhase('updating')
      if (entry.cards.has('codex')) {
        await update($, codexBinAtom, cur => ({ ...cur, isUpdating: true, updateError: undefined }))
      }

      const request =
        action.kind === 'npm'
          ? { kind: 'npm' as const, package: (action.args[2] ?? '').replace(/@latest$/, '') }
          : { kind: 'self' as const, command: action.command, arg: action.args[0] as 'update' | 'upgrade' }

      const root = (await harnessRunsRoot($)) ?? (await runsRoot($))
      let res: { ok?: boolean; error?: string }
      if (!root) {
        res = { ok: false, error: 'No home directory (USERPROFILE/HOME) to run the updater.' }
      } else {
        const runId = await newRunId($)
        const inFile = `${root}/cli-update-in-${runId}.json`
        const outFile = `${root}/cli-update-out-${runId}.json`
        await $.fs.write(inFile, JSON.stringify(request))
        await $.fs.write(outFile, '')
        await $.process
          .run(['node', `${$.plugin.root}/bin/cli-update.mjs`, outFile, inFile], { timeoutMs: 360_000 })
          .catch(() => undefined)
        try {
          res = JSON.parse((await readText($, outFile)) ?? '') as { ok?: boolean; error?: string }
        } catch {
          res = { ok: false, error: 'The updater wrote no result (it needs Node.js on PATH).' }
        }
      }

      if (!res.ok) {
        const errMsg = res.error?.trim() || 'The update failed.'
        await update($, harnessUpdatesAtom, cur => {
          const next = { ...cur }
          for (const c of entry.cards.values()) {
            next[c.id] = {
              phase: 'failed',
              display: entry.display,
              error: errMsg,
              ...(c.target ? { target: c.target } : {}),
            }
          }
          return next
        })
        if (entry.cards.has('codex')) {
          await update($, codexBinAtom, cur => ({ ...cur, isUpdating: false, updateError: errMsg }))
        }
        return
      }

      await setCardsPhase('checking')
      const needsHarnesses = [...entry.cards.values()].some(c => !c.isCodex)
      const needsCodex = entry.cards.has('codex')
      const [freshVersions, freshCodex] = await Promise.all([
        needsHarnesses ? checkHarnessVersions($, { force: true }).catch(() => undefined) : Promise.resolve(undefined),
        needsCodex ? findCodex($, { force: true }).catch(() => undefined) : Promise.resolve(undefined),
      ])

      const toClear: string[] = []
      const toFail: { card: TrackedUpdateCard; error: string }[] = []
      const toasts = new Set<string>()
      let codexFailedError: string | undefined

      for (const c of entry.cards.values()) {
        const newVersion = c.isCodex ? freshCodex?.chosen?.version : freshVersions?.results[c.id]?.version
        const checkError = c.isCodex
          ? freshCodex?.find.error ?? freshCodex?.find.candidates?.[0]?.error
          : freshVersions?.results[c.id]?.error
        const verified =
          c.target && c.requireTarget ? !!newVersion && compareVersions(newVersion, c.target) >= 0 : !!newVersion
        if (verified && newVersion) {
          toClear.push(c.id)
          toasts.add(`${c.product} updated to ${newVersion}`)
        } else {
          const errMsg = newVersion
            ? `Still on ${newVersion} after the update.`
            : checkError
              ? `Could not verify the new version: ${checkError}`
              : 'Could not verify the new version after the update.'
          toFail.push({ card: c, error: errMsg })
          if (c.isCodex) codexFailedError = errMsg
        }
      }

      await update($, harnessUpdatesAtom, cur => {
        const next = { ...cur }
        for (const cid of toClear) delete next[cid]
        for (const { card, error } of toFail) {
          next[card.id] = {
            phase: 'failed',
            display: entry.display,
            error,
            ...(card.target ? { target: card.target } : {}),
          }
        }
        return next
      })
      if (needsCodex) {
        await update($, codexBinAtom, cur => ({ ...cur, isUpdating: false, updateError: codexFailedError }))
      }
      for (const message of toasts) {
        try {
          $.ui.toast(message)
        } catch {}
      }
    } finally {
      if (inFlightUpdates.get(targetKey) === entry) inFlightUpdates.delete(targetKey)
      if (entry.cards.has('codex')) {
        await update($, codexBinAtom, cur => (cur.isUpdating ? { ...cur, isUpdating: false } : cur)).catch(() => undefined)
      }
    }
  })()

  entry.promise = run
  return run
}

/** Opens the confirmation step for a card (`id`: harness id or `'codex'`); no-op when no npm/self update applies. */
export const askHarnessUpdate = async ($: $T, id: string): Promise<void> => {
  const [list, versions, codexBin, updates] = await Promise.all([
    currentHarnesses($),
    read($, harnessVersionsAtom),
    read($, codexBinAtom),
    read($, harnessUpdatesAtom),
  ])
  const resolved = resolveCardUpdate(id, list, versions, codexBin)
  if (!resolved) return
  const cur = updates[id]
  if (cur?.phase === 'updating' || cur?.phase === 'checking') return
  const existing = inFlightUpdates.get(resolved.targetKey)
  if (existing) {
    if (!existing.cards.has(id)) {
      existing.cards.set(id, {
        id,
        product: resolved.product,
        target: resolved.target,
        isCodex: resolved.isCodex,
        requireTarget: true,
      })
    }
    await update($, harnessUpdatesAtom, m => ({
      ...m,
      [id]: { phase: existing.phase, display: existing.display, ...(resolved.target ? { target: resolved.target } : {}) },
    }))
    return
  }
  await update($, harnessUpdatesAtom, m => ({
    ...m,
    [id]: { phase: 'confirm' as const, display: resolved.action.display, ...(resolved.target ? { target: resolved.target } : {}) },
  }))
}

/** Cancels a pending confirmation (or dismisses a failed notice) for `id`; no-op while an update is running. */
export const cancelHarnessUpdate = async ($: $T, id: string): Promise<void> => {
  await update($, harnessUpdatesAtom, cur => {
    const entry = cur[id]
    if (!entry || entry.phase === 'updating' || entry.phase === 'checking') return cur
    const next = { ...cur }
    delete next[id]
    return next
  })
}

/** Confirms (or retries from failed) the CLI update for `id`, running bin/cli-update.mjs and verifying the version. */
export const confirmHarnessUpdate = async ($: $T, id: string): Promise<void> => {
  const [list, versions, codexBin] = await Promise.all([
    currentHarnesses($),
    read($, harnessVersionsAtom),
    read($, codexBinAtom),
  ])
  const resolved = resolveCardUpdate(id, list, versions, codexBin)
  if (!resolved) {
    await update($, harnessUpdatesAtom, cur => {
      if (cur[id]?.phase !== 'confirm') return cur
      const next = { ...cur }
      delete next[id]
      return next
    })
    return
  }
  const shared = cardsSharingTarget(resolved, list, versions, codexBin)
  return executeCliUpdate($, resolved.targetKey, resolved.action, shared)
}

/** Shared update path for the existing `cx-update` button in Codex's Edit view. */
const updateCodexViaNpm = async ($: $T): Promise<void> => {
  const codexBin = await read($, codexBinAtom)
  const action = codexUpdateAction(codexBin.chosen, codexBin.latest)
  if (action && action.kind === 'npm') return confirmHarnessUpdate($, 'codex')
  const npmAction: RunnableUpdateAction = {
    kind: 'npm',
    command: 'npm',
    args: ['i', '-g', '@openai/codex@latest'],
    display: CODEX_UPDATE_COMMAND,
  }
  const targetKey = updateTargetKey(npmAction)
  const requireTarget = !!(codexBin.chosen?.version && codexBin.latest && compareVersions(codexBin.latest, codexBin.chosen.version) > 0)
  const cards = new Map<string, TrackedUpdateCard>([
    [
      'codex',
      {
        id: 'codex',
        product: productName({ preset: 'codex-builtin' }),
        target: codexBin.latest,
        isCodex: true,
        requireTarget,
      },
    ],
  ])
  return executeCliUpdate($, targetKey, npmAction, cards)
}

/** The agent_run spec last registered: it is registered again only when harnesses or picks change it. */
let agentSpecSig = ''

const registerAgentTools = async ($: $T) => {
  const spec = agentRunSpec(harnessList.filter(h => h.isEnabled), delegation.picks)
  const sig = JSON.stringify(spec)
  if (sig === agentSpecSig) return
  agentSpecSig = sig
  for (const s of [spec, AGENT_RESULT_SPEC]) {
    await $.tool.register(s).catch(err => {
      agentSpecSig = ''
      $.ui.toast(`agent-deck: ${s.name} tool not registered: ${String((err as Error)?.message ?? err)}`)
    })
  }
}

async function saveHarnesses($: $T, list: Harness[]) {
  harnessList = list
  await $.store.set(KEY_HARNESSES, list)
  await update($, harnessesAtom, () => list)
  await registerAgentTools($)
  void detectHarnesses($, list)
  void checkHarnessVersions($).catch(() => undefined)
  if (!!agyHarness() !== !!agyPoller) startAgyLimits($)
}

/** The stored harnesses; on first use, the presets whose CLI is installed. */
async function loadHarnesses($: $T) {
  const raw = await $.store.get(KEY_HARNESSES)
  const stored = storedHarnesses(raw)
  if (stored) {
    harnessList = stored
    if (Array.isArray(raw) && stored.length !== raw.length) await $.store.set(KEY_HARNESSES, stored)
    await update($, harnessesAtom, () => harnessList)
    await registerAgentTools($)
    void detectHarnesses($, harnessList)
    return
  }
  // Claude Code, Custom and the own-API Copilot are added by hand.
  const candidates = PRESETS.filter(p => !['custom', 'claude-cli', 'copilot-api'].includes(p.id)).map(p => fromPreset(p))
  const found = await detectHarnesses($, candidates)
  await saveHarnesses($, candidates.filter(h => found[h.id]))
}

/** Reads what a run wrote since the last look and folds it into its card. */
const readHarnessEvents = async ($: $T, run: HarnessRun, card: AgentCard, isLast: boolean) => {
  const text = (await readText($, `${run.dir}/events.jsonl`)) ?? ''
  if (text.length < run.offset) {
    run.offset = 0
    run.partial = ''
  }
  const fresh = run.partial + text.slice(run.offset)
  run.offset = text.length
  const lines = fresh.split('\n')
  run.partial = isLast ? '' : (lines.pop() ?? '')
  const secrets = harnessSecrets(run.harness)
  for (const line of lines) {
    for (const ev of parseLine(run.parser, line.replace(/\r$/, ''))) {
      if (ev.kind === 'final') run.final = ev.text
      applyHarnessEvent(card, ev.kind === 'text' && run.parser === 'text' ? { ...ev, isLine: true } : ev, secrets)
    }
  }
}

const harnessReport = (run: HarnessRun, card: AgentCard | undefined) =>
  (run.final || card?.output.split('\n').filter(l => !l.startsWith('∴')).slice(-40).join('\n') || '').trim()

const harnessFooter = (run: HarnessRun, card: AgentCard | undefined) => {
  const t = card?.tokens
  return (
    `[${run.name} run ${run.id} · harness ${run.harness} · model ${card?.model ?? run.model ?? 'default'}` +
    (run.effort ? ` · effort ${run.effort}` : '') +
    (card?.sessionRef ? ` · session ${card.sessionRef}` : '') +
    (t && t.input + t.output > 0 ? ` · in ${fmtTokens(t.input + t.cacheRead + t.cacheWrite)} out ${fmtTokens(t.output)}` : '') +
    (card?.aiCredits !== undefined ? ` · ${fmtCredits(card.aiCredits)} AI credits${card.aiCreditsStatus === 'partial' ? ' (reported subtotal)' : ''}` : '') +
    (card?.aiCredits === undefined && card?.aiCreditsStatus !== undefined ? ' · AI credits not reported' : '') +
    (card?.modelUsage ? ` · usage by model: ${Object.entries(card.modelUsage).map(([model, u]) => `${model} in ${fmtTokens(u.tokens.input + u.tokens.cacheRead + u.tokens.cacheWrite)} out ${fmtTokens(u.tokens.output)}${u.aiCredits !== undefined ? ` ${fmtCredits(u.aiCredits)} credits${u.aiCreditsStatus === 'partial' ? ' (subtotal)' : ''}` : ''}`).join('; ')}` : '') +
    ']'
  )
}

const finishHarnessRun = async ($: $T, run: HarnessRun, card: AgentCard, code: number) => {
  run.isFinished = true
  if (run.parser === 'antigravity') void refreshAgyLimits($)
  const stderr = (await readText($, `${run.dir}/stderr.log`)) ?? ''
  const secrets = harnessSecrets(run.harness)
  const exitCode = Number.isNaN(code) ? undefined : code
  const isOk = code === 0 && !card.error
  if (card.status === 'running') {
    card.status = isOk ? 'done' : 'error'
    card.endedAt = await $.clock.now()
    card.isThinking = false
    if (!isOk) card.error = harnessFailure(run.name, exitCode, card.error, stderr, run.parser, secrets)
    schedule($)
  } else if (card.status === 'error') {
    const nextError = harnessFailure(run.name, exitCode, card.error, stderr, run.parser, secrets)
    if (nextError !== card.error) {
      card.error = nextError
      schedule($)
    }
  }
  run.finishedCard = { ...card }
  await deliverHarnessRun($, run, card)
}

/** What a report says of a run that was started before the conversation was cleared. */
const sinceClear = (run: { isFromBeforeClear?: boolean }) => (run.isFromBeforeClear ? ', started before /clear,' : '')

const deliverHarnessRun = async ($: $T, run: HarnessRun, card: AgentCard) => {
  if (run.sessionId !== sessionId) {
    run.isDelivered = true
    return
  }
  await recordRun($, card, { runId: run.id, isResumed: run.isResumed, isCumulative: run.isResumed }).catch(() => undefined)
  const isOk = card.status === 'done'
  const elapsed = fmtElapsed((card.endedAt ?? (await $.clock.now())) - run.startedAt)
  const report = harnessReport(run, card)
  const head = isOk
    ? `Background ${run.name} run ${run.id} ("${run.title}")${sinceClear(run)} finished after ${elapsed}. Its report:`
    : `Background ${run.name} run ${run.id} ("${run.title}")${sinceClear(run)} failed after ${elapsed}: ${card.error ?? 'unknown error'}${report ? '\n\nIts last output:' : ''}`
  const text = `[agent-deck] ${head}\n\n${report}\n\n${harnessFooter(run, card)}`.trim()
  run.isDelivered = await deliverReport(
    $,
    run.dir,
    `${run.name} run ${run.id}`,
    text,
    () => {
      run.isDelivered = true
    },
    deliveryRunKey('harness', run.id),
  )
}

let isPollingHarness = false

const pollHarnessRuns = async ($: $T) => {
  // A slow pass must not overlap the next tick.
  if (isPollingHarness) return
  isPollingHarness = true
  try {
    for (const run of hruns.values()) {
      if (run.isDelivered) continue
      const card = cards.get(harnessCardId(run.id))
      if (run.isFinished) {
        await deliverHarnessRun($, run, card ?? run.finishedCard ?? newHarnessCard(run))
        continue
      }
      if (!card) continue
      const exit = await readText($, `${run.dir}/exit.txt`)
      await readHarnessEvents($, run, card, exit !== undefined)
      if (exit !== undefined) {
        await finishHarnessRun($, run, card, Number.parseInt(exit.trim(), 10))
      } else {
        const now = await $.clock.now()
        if (run.lastPidCheckAt === undefined || now - run.lastPidCheckAt >= PID_CHECK_INTERVAL_MS) {
          run.lastPidCheckAt = now
          const pid = parseRunPid(await readText($, `${run.dir}/pid.txt`))
          if (pid !== undefined) {
            const isPidAlive = await checkPidAlive($, pid)
            if (isPidAlive === false) {
              // Re-check exit.txt in case the process exited normally right before writing it.
              const exitAfter = await readText($, `${run.dir}/exit.txt`)
              if (exitAfter !== undefined) {
                await readHarnessEvents($, run, card, true)
                await finishHarnessRun($, run, card, Number.parseInt(exitAfter.trim(), 10))
              } else {
                const deadReason = deadRunnerFailure({ hasExit: false, pid, isPidAlive })
                if (deadReason) {
                  await readHarnessEvents($, run, card, true)
                  run.isFinished = true
                  card.status = 'error'
                  card.endedAt = await $.clock.now()
                  card.isThinking = false
                  card.error = deadReason
                  run.finishedCard = { ...card }
                  schedule($)
                  await deliverHarnessRun($, run, card)
                }
              }
            }
          }
        }
      }
      schedule($)
    }
    if (![...hruns.values()].some(r => !r.isDelivered)) {
      harnessPoller?.cancel()
      harnessPoller = undefined
    }
  } finally {
    isPollingHarness = false
  }
}

const startHarnessPoller = ($: $T) => {
  if (harnessPoller) return
  harnessPoller = $.clock.every(1000, () => void pollHarnessRuns($))
}

/** Picks this session's harness runs back up after a reload: each card is rebuilt from its events file. */
const loadHarnessRuns = async ($: $T) => {
  const root = await harnessRunsRoot($)
  if (!root) return
  const entries = await $.fs.list(root).catch(() => [])
  const now = await $.clock.now()
  for (const entry of entries) {
    if (entry.kind !== 'dir' || hruns.has(entry.name)) continue
    const dir = `${root}/${entry.name}`
    let meta: HarnessRunMeta
    try {
      meta = JSON.parse((await readText($, `${dir}/meta.json`)) ?? '') as HarnessRunMeta
    } catch {
      continue
    }
    if (meta.sessionId !== sessionId || now - meta.startedAt > 3 * 86_400_000) continue
    const run: HarnessRun = { ...meta, dir, offset: 0, partial: '', final: '', isFinished: false }
    hruns.set(run.id, run)
    const old = cards.get(harnessCardId(run.id))
    cards.set(harnessCardId(run.id), { ...newHarnessCard(meta), ...(old?.status !== 'running' && old ? { status: old.status, endedAt: old.endedAt, error: old.error } : {}) })
  }
  startHarnessPoller($)
  startTicking($)
}

// ---------- pruning old finished run folders and stale codex-find files ----------

const KEY_RUNS_PRUNED_AT = 'runs-pruned-at'
let isPruningRuns = false

const activeRunIds = (): Set<string> => {
  const ids = new Set<string>()
  for (const id of runs.keys()) ids.add(id)
  for (const id of hruns.keys()) ids.add(id)
  for (const c of cards.values()) if (c.runId) ids.add(c.runId)
  return ids
}

/** Removes one run folder and its regular files using `$.fs.remove`, never following links or leaving the folder. */
const removeRunFolder = async ($: $T, dir: string): Promise<void> => {
  try {
    const st = await $.fs.stat(dir).catch(() => undefined)
    if (!st || st.isLink || st.kind !== 'dir') return
    const children = await $.fs.list(dir).catch(() => undefined)
    if (
      !children ||
      children.some(c => c.isLink || c.kind !== 'file' || !c.name || c.name === '.' || c.name === '..' || /[\\/]/.test(c.name))
    ) {
      return
    }
    for (const child of children) {
      await $.fs.remove(`${dir}/${child.name}`).catch(() => undefined)
    }
    await $.fs.remove(dir).catch(() => undefined)
  } catch {}
}

/**
 * Cleans up old finished run folders under `runs/` and `harness-runs/`, plus stale `codex-find-*.json` files.
 * Runs at most once per 24 h across sessions (gated in `$.store`) and caps each pass to 200 folders.
 * Safe when two sessions start and prune concurrently: missing files and per-folder errors are ignored.
 */
const pruneOldRuns = async ($: $T): Promise<void> => {
  if (isPruningRuns) return
  isPruningRuns = true
  try {
    const [runsDir, harnessDir] = await Promise.all([runsRoot($), harnessRunsRoot($)])
    if (!runsDir && !harnessDir) return
    const now = await $.clock.now()
    const lastPruneAt = await $.store.get(KEY_RUNS_PRUNED_AT).catch(() => undefined)
    if (!shouldRunPrune(lastPruneAt, now)) return
    await $.store.set(KEY_RUNS_PRUNED_AT, now).catch(() => undefined)

    const activeIds = activeRunIds()
    const [runEntries, harnessEntries] = await Promise.all([
      runsDir ? $.fs.list(runsDir).catch(() => []) : Promise.resolve([]),
      harnessDir ? $.fs.list(harnessDir).catch(() => []) : Promise.resolve([]),
    ])

    const codexFindFiles: PruneCodexFindCandidate[] = []
    if (runsDir) {
      for (const entry of runEntries) {
        if (entry.isLink || entry.kind !== 'file' || !isCodexFindFileName(entry.name)) continue
        let mtimeMs = entry.mtimeMs
        if (!Number.isFinite(mtimeMs) || mtimeMs <= 0) {
          const st = await $.fs.stat(`${runsDir}/${entry.name}`).catch(() => undefined)
          if (!st || st.isLink || st.kind !== 'file') continue
          mtimeMs = st.mtimeMs
        }
        codexFindFiles.push({ name: entry.name, kind: entry.kind, mtimeMs, isLink: entry.isLink })
      }
    }

    type DirEntry = { root: 'runs' | 'harness-runs'; base: string; name: string; kind: 'file' | 'dir' | 'other'; isLink: boolean }
    const dirEntries: DirEntry[] = []
    const collect = (root: 'runs' | 'harness-runs', base: string | undefined, list: typeof runEntries) => {
      if (!base) return
      for (const entry of list) {
        if (entry.isLink || entry.kind !== 'dir' || !isRunFolderName(entry.name) || activeIds.has(entry.name)) continue
        dirEntries.push({ root, base, name: entry.name, kind: entry.kind, isLink: entry.isLink })
      }
    }
    collect('runs', runsDir, runEntries)
    collect('harness-runs', harnessDir, harnessEntries)
    // Run ids begin with a base-36 start timestamp, so sorting by length then name visits the oldest folders first.
    dirEntries.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name) || a.root.localeCompare(b.root))

    const folders: PruneFolderCandidate[] = []
    let eligibleFound = 0
    for (const d of dirEntries) {
      const dir = `${d.base}/${d.name}`
      try {
        const children = await $.fs.list(dir).catch(() => undefined)
        if (!children || children.length === 0) continue
        if (children.some(c => c.isLink || c.kind !== 'file')) continue
        let newestMtime = 0
        for (const c of children) {
          if (Number.isFinite(c.mtimeMs) && c.mtimeMs > newestMtime) newestMtime = c.mtimeMs
        }
        if (newestMtime <= 0 || now - newestMtime <= RUN_PRUNE_AFTER_MS) continue

        const hasDelivered = children.some(c => c.name === 'delivered.txt')
        const deliveredText = hasDelivered ? await readText($, `${dir}/delivered.txt`) : undefined
        const hasExit = children.some(c => c.name === 'exit.txt')
        let pidText: string | undefined
        let isPidAlive: boolean | undefined
        if (!hasExit) {
          const canDeliverExpire =
            (hasDelivered && readDeliveryMark(deliveredText).state === 'delivered') || now - newestMtime > RUN_PRUNE_UNDELIVERED_MS
          if (canDeliverExpire && children.some(c => c.name === 'pid.txt')) {
            pidText = await readText($, `${dir}/pid.txt`)
            const pid = parseRunPid(pidText)
            if (pid !== undefined) isPidAlive = await checkPidAlive($, pid)
          }
        }
        const candidate: PruneFolderCandidate = {
          root: d.root,
          name: d.name,
          kind: d.kind,
          isLink: d.isLink,
          children,
          deliveredText,
          pidText,
          isPidAlive,
        }
        folders.push(candidate)
        if (evaluatePruneFolder(candidate, now, activeIds)) {
          eligibleFound++
          if (eligibleFound >= RUN_PRUNE_MAX_PER_PASS) break
        }
      } catch {}
    }

    const plan = planRunPrune({ now, folders, codexFindFiles, activeIds, maxFolders: RUN_PRUNE_MAX_PER_PASS })
    if (runsDir) {
      for (const name of plan.codexFindFiles) {
        if (!isCodexFindFileName(name)) continue
        await $.fs.remove(`${runsDir}/${name}`).catch(() => undefined)
      }
    }
    for (const item of plan.folders) {
      const base = item.root === 'runs' ? runsDir : harnessDir
      if (!base || !isRunFolderName(item.name) || activeRunIds().has(item.name)) continue
      await removeRunFolder($, `${base}/${item.name}`)
    }
  } finally {
    isPruningRuns = false
  }
}

const clearTempSecretFile = async ($: $T, file: string) => {
  try {
    if (await $.fs.exists(file)) await $.fs.write(file, '')
  } catch {
    throw new Error(`Could not clear the temporary credentials in ${file}. Remove the file before trying again.`)
  }
}

const launchHarnessRun = async ($: $T, h: Harness, input: AgentRunInput): Promise<HarnessRun> => {
  const root = await harnessRunsRoot($)
  if (!root) throw new Error('no home directory (USERPROFILE/HOME) to keep runs in')
  if (!sessionId) sessionId = await $.session.id()
  const id = await newRunId($)
  const cwd = input.cwd ?? (await $.session.cwd())
  const model = h.parser === 'copilot' && input.autoTier && !input.model ? 'auto' : (input.model ?? h.model)
  const meta: HarnessRunMeta = {
    id,
    harness: h.id,
    name: h.name,
    color: h.color,
    parser: h.parser,
    title: input.title ?? (input.resume ? `resume ${input.resume.slice(0, 8)}` : input.prompt.replace(/\s+/g, ' ').slice(0, 60)),
    cwd,
    sessionId,
    startedAt: await $.clock.now(),
    model,
    effort: input.effort,
    ...(cleanReason(input.reason) ? { reason: cleanReason(input.reason) } : {}),
    ...(cleanKind(input.kind) ? { kind: cleanKind(input.kind) } : {}),
    ...(input.resume ? { isResumed: true } : {}),
  }
  const dir = `${root}/${id}`
  const command = harnessCommand(h, { ...input, session: input.resume, cwd, usageFile: `${dir}/usage.json` })
  const argv = [h.command, ...command.args]
  await $.fs.write(`${dir}/prompt.txt`, input.prompt)
  await $.fs.write(`${dir}/meta.json`, JSON.stringify(meta, null, 2))
  const isolateProvider = h.parser === 'copilot' && !!h.provider?.baseUrl.trim()
  await $.fs.write(`${dir}/spec.json`, JSON.stringify({ argv, cwd, parser: h.parser, usageFile: command.usageFile, isolateProvider }, null, 2))
  // The runner reads and deletes env.json before the CLI starts, so a key does not stay in the run's folder.
  const env = providerEnv(h, model)
  const envFile = `${dir}/env.json`
  const hasEnv = Object.keys(env).length > 0
  try {
    if (hasEnv) await $.fs.write(envFile, JSON.stringify(env))
    const started = await $.process.run(['node', `${$.plugin.root}/bin/run.mjs`, dir], { timeoutMs: 20_000 })
    if (started.exitCode !== 0) throw new Error(started.stderr.trim() || `node exited ${started.exitCode} (agent_run needs Node.js on PATH)`)
  } catch (error) {
    if (hasEnv) await clearTempSecretFile($, envFile)
    throw error
  }
  const run: HarnessRun = { ...meta, dir, offset: 0, partial: '', final: '', isFinished: false, lastPidCheckAt: meta.startedAt }
  hruns.set(id, run)
  await addCard($, newHarnessCard(meta))
  startHarnessPoller($)
  return run
}

/** Runs bin/models.mjs for a harness. The query can hold a key, so it goes through a file the script deletes. */
const queryModels = async ($: $T, q: ModelQuery, h: Harness): Promise<{ models: HarnessModel[] } | { error: string }> => {
  const root = await harnessRunsRoot($)
  if (!root) return { error: 'no home directory (USERPROFILE/HOME)' }
  const file = `${root}/models-${await newRunId($)}.json`
  const isolateProvider = h.parser === 'copilot' && !!h.provider?.baseUrl.trim()
  try {
    let r
    try {
      await $.fs.write(file, JSON.stringify({ ...q, isolateProvider, env: { ...providerEnv(h, h.model), ...q.env } }))
      r = await $.process.run(['node', `${$.plugin.root}/bin/models.mjs`, file], { timeoutMs: 60_000 })
    } finally {
      await clearTempSecretFile($, file)
    }
    const found = parseModels(r.stdout || r.stderr)
    return 'models' in found ? { models: withFusion(h, found.models) } : found
  } catch (error) {
    return { error: String((error as Error)?.message ?? error) }
  }
}

type AgentRunInput = CopilotRunOptions & { harness: string; prompt: string; title?: string; cwd?: string; resume?: string; effort?: string; reason?: string; kind?: string }

// ---------- delegation: Claude starts agents by itself ----------

const KEY_DELEGATION = 'delegation'
/** The key of task routing, which delegation replaced: deleted at session start. */
const KEY_ROUTING = 'routing'
/** When ratings.json was last written, so other sessions read it again. */
const KEY_RATINGS_AT = 'ratings-at'
/** Artificial Analysis's API key. Never in an atom, a note, a file, argv or a log. */
const KEY_RATINGS_KEY = 'ratings-key'
const MAX_PAGES = 20

let delegation: Delegation = DEFAULT_DELEGATION
let ratings: Ratings = {}
let ratingsAt: unknown = null
let limitStates: LimitStates = {}
/** The note and the limits message the main thread has now; cleared by a compaction or /clear, so they are sent again. */
let sent: Sent = {}
/** What Claude was told or refused once. */
const memory = new Set<string>()
/** The limits last toasted, by plan. */
const toastedLimits = new Map<string, string>()

const ctxOf = (): Ctx => ({
  delegation,
  harnesses: harnessList,
  isCodexOn: codexOn,
  codexModels: codexFound?.chosen?.models ?? [],
  codexDefault: codexDefaults.model,
  rows: ratingRows(ratings),
})

/** Works the plans' states out from the latest readings, and says once when one changes. */
const syncLimits = async ($: $T, lim?: Limits) => {
  const cur = lim ?? (await read($, limits).catch(() => ({ codex: [], claude: [] }) as Limits))
  const now = await $.clock.now()
  const next = nextLimitStates(limitStates, cur, delegation.lowAt, now)
  const shape = (states: LimitStates) => JSON.stringify(Object.entries(states).map(([k, s]) => [k, s.level, s.window.resetsAt]).sort())
  const isChanged = shape(next) !== shape(limitStates)
  limitStates = next
  if (isChanged) await update($, limitStatesAtom, () => next)
  const standing = standingKeys(next)
  for (const key of memory) if (key.startsWith('told:') && !standing.has(key.split('|')[0]!)) memory.delete(key)
  // Once every plan has room, the next low plan asks about pay per use again.
  if (!standing.size) for (const key of memory) if (key.startsWith('paid:')) memory.delete(key)
  if (!delegation.isOn) {
    toastedLimits.clear()
    return
  }
  const ctx = ctxOf()
  const entries = catalogue(ctx).entries
  const plans = limitedPlans(ctx, entries, next, now)
  const lines = paneLimitLines(ctx, entries, next, now)
  plans.forEach((p, i) => {
    const key = `${p.pool}|${p.label}`
    if (toastedLimits.get(key) === p.level) return
    toastedLimits.set(key, p.level)
    $.ui.toast(`agent-deck: ${lines[i]}`)
  })
  for (const key of [...toastedLimits.keys()]) {
    const [pool, label] = key.split('|')
    if (plans.some(p => p.pool === pool && p.label === label)) continue
    toastedLimits.delete(key)
    $.ui.toast(`agent-deck: ${poolName(pool!, harnessList)}'s ${label} is no longer in the way.`)
  }
}

/** What Claude should have now: nothing while delegation is off. */
const delegationWant = async ($: $T): Promise<{ want: Sent; told: string[] }> => {
  if (!delegation.isOn) return { want: {}, told: [] }
  await syncLimits($)
  const ctx = ctxOf()
  const entries = catalogue(ctx).entries
  const now = await $.clock.now()
  return {
    want: { note: delegationNote(ctx, entries), limits: limitsMessage(ctx, entries, limitStates, now) },
    told: toldKeys(limitedPlans(ctx, entries, limitStates, now)),
  }
}

/** The checks at a start: the effort limit and the plan's limits. Nothing while delegation is off. */
const gate = async ($: $T, req: StartRequest) => {
  if (!delegation.isOn) return { deny: undefined, mention: undefined }
  await syncLimits($)
  const result = checkStart(req, ctxOf(), limitStates, await $.clock.now(), memory)
  for (const key of result.forget) memory.delete(key)
  for (const key of result.remember) memory.add(key)
  return result
}

/** An Agent tool call under way: its effort, which only the call carries, and what its spawn's check found. */
const agentCalls = new Map<string, { effort?: string; mention?: string }>()

const ratingsFile = async ($: $T): Promise<string | undefined> => {
  const home = await homeDir($)
  return home ? `${home}/.claude/agent-deck/ratings.json` : undefined
}

const showRatings = async ($: $T, patch: Partial<RatingsState> = {}) => {
  const hasKey = !!(await $.store.get(KEY_RATINGS_KEY).catch(() => undefined))
  await update($, ratingsAtom, cur => ({
    ...ratings,
    hasKey,
    ...(cur.errors ? { errors: cur.errors } : {}),
    ...(cur.isRefreshing ? { isRefreshing: true } : {}),
    ...patch,
  }))
}

const loadRatingsFile = async ($: $T) => {
  ratingsAt = await $.store.get(KEY_RATINGS_AT).catch(() => undefined)
  const file = await ratingsFile($)
  ratings = loadRatings(file ? await readText($, file) : undefined)
  await showRatings($)
}

/** Writes the ratings, and tells other sessions to read them again. */
const saveRatings = async ($: $T, next: Ratings) => {
  const file = await ratingsFile($)
  if (!file) throw new Error('no home directory (USERPROFILE/HOME) to keep the ratings in')
  await $.fs.write(file, JSON.stringify(next))
  ratings = next
  ratingsAt = await $.clock.now()
  await $.store.set(KEY_RATINGS_AT, ratingsAt)
}

const httpProblem = (status: number): string =>
  status === 401 || status === 403
    ? 'the key was refused'
    : status === 429
      ? 'the request limit is reached; try again later'
      : status >= 300 && status < 400
        ? 'it answered with a redirect, which is not followed with a key'
        : `it answered ${status}`

const fetchOpenRouter = async ($: $T): Promise<NonNullable<Ratings['openRouter']>> => {
  const rows: NonNullable<Ratings['openRouter']>['rows'] = []
  let url: string | undefined = OPENROUTER_URL
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const r: { ok: boolean; status: number; text: string } = await $.http.fetch(url)
    if (!r.ok) throw new Error(httpProblem(r.status))
    const parsed = parseOpenRouter(r.text)
    if ('error' in parsed) throw new Error(parsed.error)
    rows.push(...parsed.rows)
    url = parsed.next
  }
  if (!rows.some(r => r.int !== undefined || r.coding !== undefined)) throw new Error('unexpected answer: it has no scores')
  return { at: await $.clock.now(), rows }
}

const fetchAa = async ($: $T, key: string): Promise<NonNullable<Ratings['aa']>> => {
  const rows: NonNullable<Ratings['aa']>['rows'] = []
  let hasMore = true
  for (let page = 1; hasMore; page++) {
    if (page > MAX_PAGES) throw new Error('unexpected answer: too many pages')
    // The key goes to this one host: a redirect is not followed.
    const r = await $.http.fetch(`${AA_URL}?page=${page}`, { headers: { 'x-api-key': key }, redirect: 'manual' })
    if (!r.ok) throw new Error(httpProblem(r.status))
    const parsed = parseAa(r.text)
    if ('error' in parsed) throw new Error(parsed.error)
    rows.push(...parsed.rows)
    hasMore = parsed.hasMore
  }
  if (!rows.length) throw new Error('unexpected answer: it has no scores')
  return { at: await $.clock.now(), rows }
}

let ratingsRefresh: Promise<void> | undefined
let ratingsQueue: Promise<unknown> = Promise.resolve()

/** Changes ratings.json from what it holds now, one change at a time. */
const changeRatings = ($: $T, change: (current: Ratings) => Promise<Ratings | undefined>): Promise<void> => {
  const run = ratingsQueue.then(async () => {
    const file = await ratingsFile($)
    // Another session may have written newer rows meanwhile.
    const next = await change({ ...ratings, ...loadRatings(file ? await readText($, file) : undefined) })
    if (next) await saveRatings($, next)
  })
  ratingsQueue = run.catch(() => undefined)
  return run
}

/** Refresh: each source by itself, so one that fails keeps its old rows while the other updates. */
const refreshRatings = ($: $T): Promise<void> => {
  ratingsRefresh ??= (async () => {
    await showRatings($, { isRefreshing: true, errors: undefined })
    const stored = await $.store.get(KEY_RATINGS_KEY).catch(() => undefined)
    const key = typeof stored === 'string' ? stored : ''
    const errors: string[] = []
    const failed = (source: string) => (err: unknown) => {
      errors.push(`${source}: ${redactSecrets(String((err as Error)?.message ?? err), key ? [key] : undefined).slice(0, 200)}`)
      return undefined
    }
    const [openRouter, aa] = await Promise.all([
      fetchOpenRouter($).catch(failed('OpenRouter')),
      key ? fetchAa($, key).catch(failed('Artificial Analysis')) : Promise.resolve(undefined),
    ])
    if (openRouter || aa) {
      await changeRatings($, async current => {
        const next = { ...current, ...(openRouter ? { openRouter } : {}), ...(aa ? { aa } : {}) }
        // The key may have been removed while the figures were on their way: they go with it.
        if (!(await $.store.get(KEY_RATINGS_KEY))) delete next.aa
        return next
      }).catch(failed('ratings.json'))
    }
    await showRatings($, { isRefreshing: false, errors: errors.length ? errors : undefined })
  })().finally(() => {
    ratingsRefresh = undefined
  })
  return ratingsRefresh
}

/** Saves or removes Artificial Analysis's key; removing it drops its figures too. */
const setRatingsKey = async ($: $T, key: string) => {
  if (key) await $.store.set(KEY_RATINGS_KEY, key)
  else {
    await $.store.delete(KEY_RATINGS_KEY)
    await changeRatings($, async ({ aa, ...rest }) => (aa ? rest : undefined)).catch(() => undefined)
  }
  await update($, delegationUiAtom, ({ isReplacingKey: _k, ...rest }) => rest)
  await showRatings($, { errors: undefined })
}

/** Takes the stored settings when they differ from this module's copy. */
const takeDelegation = async ($: $T, stored: unknown): Promise<boolean> => {
  const next = loadDelegation(stored)
  if (JSON.stringify(next) === JSON.stringify(delegation)) return false
  delegation = next
  await update($, delegationAtom, () => next)
  return true
}

/**
 * Reads the settings again from the store, where every change is written first. This module's own
 * copies start at the defaults (delegation off, no harnesses) each time the mod loads, and
 * session.start fills them only after a moment; a tool call or prompt that comes in that moment,
 * as it can right after a reload, would otherwise be answered from the defaults while the pane,
 * drawn from state that outlives the reload, shows delegation on.
 */
async function syncSettings($: $T) {
  const [d, hs, cx, at] = await Promise.all([KEY_DELEGATION, KEY_HARNESSES, KEY_CODEX, KEY_RATINGS_AT].map(k => $.store.get(k)))
  let isChanged = await takeDelegation($, d)
  const nextHarnesses = storedHarnesses(hs)
  if (nextHarnesses && JSON.stringify(nextHarnesses) !== JSON.stringify(harnessList)) {
    harnessList = nextHarnesses
    isChanged = true
    await update($, harnessesAtom, () => nextHarnesses)
  }
  if (typeof cx === 'boolean' && cx !== codexOn) {
    codexOn = cx
    isChanged = true
    await update($, codexAtom, () => cx)
  }
  if (at !== ratingsAt) await loadRatingsFile($)
  if (isChanged) await registerAgentTools($)
}

let delegationQueue: Promise<unknown> = Promise.resolve()

/** Changes the stored settings, starting from what the store holds now, one change at a time. */
function changeDelegation($: $T, change: (d: Delegation) => Delegation): Promise<void> {
  const run = delegationQueue.then(async () => {
    delegation = loadDelegation(change(loadDelegation(await $.store.get(KEY_DELEGATION))))
    await $.store.set(KEY_DELEGATION, delegation)
    await update($, delegationAtom, () => delegation)
    await syncLimits($)
    await registerAgentTools($)
  })
  delegationQueue = run.catch(() => undefined)
  return run
}

/** When each harness's models were last asked for from the delegation settings. */
const modelsAskedAt = new Map<string, number>()
const MODELS_TTL_MS = 10 * 60_000

/**
 * Asks the enabled harnesses (or one, `only`) for their current models and saves them, so settings
 * and the note offer what the CLI has now, not the list saved when its form was last opened.
 * Codex's come from the Codex finder. `force` skips the ten-minute wait.
 */
async function refreshSourceModels($: $T, opts: { only?: string; force?: boolean } = {}) {
  const now = await $.clock.now()
  const targets = opts.only ? [opts.only] : ['codex', ...harnessList.filter(h => h.isEnabled).map(h => h.id)]
  if (targets.includes('codex') && codexOn) void findCodex($, { force: opts.force }).catch(() => undefined)
  for (const id of targets) {
    const h = harnessList.find(x => x.id === id)
    if (!h) continue
    if (!opts.force && now - (modelsAskedAt.get(id) ?? 0) < MODELS_TTL_MS) continue
    const how = modelQuery(h)
    if (!how || !('query' in how)) continue
    modelsAskedAt.set(id, now)
    const r = await queryModels($, how.query, h)
    if (!('models' in r)) continue
    // The query took a while: start from what the store holds now, so another session's edits stay.
    const latest = storedHarnesses(await $.store.get(KEY_HARNESSES)) ?? harnessList
    if (latest.some(x => x.id === id)) await saveHarnesses($, latest.map(x => (x.id === id ? { ...x, models: r.models } : x)))
  }
}

// ---------- the usage record: what ran and how far the limits moved, kept on this computer ----------

const KEY_USAGE = 'usage-record'
const USAGE_BATCH_MS = 30_000
const USAGE_QUEUE_MAX = 1000

/** A run's record is made when it is written, so that counts arriving after its end are in it. */
type QueuedUsage = UsageRecord | (() => UsageRecord)

let isUsageOn = true
let usageQueue: QueuedUsage[] = []
let usageTimer: { cancel: () => void } | undefined
let usageWrite: Promise<unknown> = Promise.resolve()
/** The last limit record per window. */
const lastLimitRecords = new Map<string, LimitRecord>()
/** Subagents that have a run record, so that a later turn of one is marked as resumed. */
const recordedAgents = new Set<string>()
/** Runs already queued: an undelivered run is looked at on every poll. */
const recordedRuns = new Set<string>()
/** The effort of the main conversation's last request. */
let mainEffort: string | undefined

const usageDir = async ($: $T): Promise<string | undefined> => {
  const home = await homeDir($)
  return home ? `${home}/.claude/agent-deck/usage` : undefined
}

/** Writes what is queued. A write that fails is tried again with the next batch. */
const flushUsage = ($: $T): Promise<unknown> => {
  usageTimer?.cancel()
  usageTimer = undefined
  usageWrite = usageWrite.then(async () => {
    const batch = usageQueue.splice(0)
    if (!batch.length) return
    let unwritten: QueuedUsage[] = batch
    try {
      if ((await $.store.get(KEY_USAGE)) === false) return
      const dir = await usageDir($)
      if (!dir) return
      const sid = sessionId || (await $.session.id())
      const files = new Map<string, UsageRecord[]>()
      for (const queued of batch) {
        const record = typeof queued === 'function' ? queued() : queued
        const file = `${dir}/${usageFileName(record.at, sid)}`
        files.set(file, [...(files.get(file) ?? []), record])
      }
      unwritten = [...files.values()].flat()
      for (const [file, records] of files) {
        // A file that is there but can't be read is left alone rather than written over.
        const existing = (await $.fs.exists(file)) ? await $.fs.read(file) : ''
        if (typeof existing !== 'string') throw new Error('unreadable')
        const text = mergeUsage(existing, records)
        if (text !== undefined) await $.fs.write(file, text)
        unwritten = unwritten.filter(r => !records.includes(r as UsageRecord))
      }
    } catch {
      usageQueue = [...unwritten, ...usageQueue].slice(-USAGE_QUEUE_MAX)
    }
  })
  return usageWrite
}

const queueUsage = ($: $T, records: QueuedUsage[]) => {
  if (!isUsageOn || !records.length) return
  usageQueue = [...usageQueue, ...records].slice(-USAGE_QUEUE_MAX)
  usageTimer ??= $.clock.after(USAGE_BATCH_MS, () => void flushUsage($))
}

/** A card's model id; a card whose CLI named none shows the CLI's own name instead. */
const usageModel = (card: AgentCard): string | undefined =>
  !card.model || card.model === card.providerName || card.model === 'codex' ? undefined : card.model

/** The account a card's run draws on. */
const usagePool = (card: AgentCard): string =>
  card.provider === 'harness' ? poolOf(card.harness ?? '', usageModel(card), harnessList) : card.provider

const usageSource = (card: AgentCard): string => (card.provider === 'harness' ? (card.harness ?? 'harness') : card.provider)

/** A card for an agent that has none (one agent-deck never saw start), for its record alone. */
const agentOnly = (id: string, model: string, at: number): AgentCard => ({ id, provider: 'claude', title: '', model, status: 'done', startedAt: at, output: '', isThinking: false, activity: [], tokens: emptyTokens() })

/** One record for a run that ended. `runId` lets a reader drop a run two sessions saw. */
const recordRun = async (
  $: $T,
  card: AgentCard,
  run: { runId: string; status?: string; tokens?: UsageTokens | null; startedAt?: number; endedAt?: number; isResumed?: boolean; isCumulative?: boolean; hasNoSteps?: boolean },
) => {
  if (!isUsageOn || recordedRuns.has(run.runId)) return
  recordedRuns.add(run.runId)
  const at = await $.clock.now()
  const sid = sessionId || (await $.session.id().catch(() => ''))
  queueUsage($, [() => {
    const now = cards.get(card.id) ?? card
    // null: none reported, and the card's own counts are another turn's too.
    const tokens = run.tokens === null ? undefined : (run.tokens ?? reportedTokens(now.tokens))
    const kind = cleanKind(now.kind)
    return {
      v: 1,
      at,
      type: 'run',
      runId: run.runId,
      sessionId: sid,
      pool: usagePool(now),
      source: usageSource(now),
      ...(usageModel(now) ? { model: usageModel(now) } : {}),
      ...(now.effort ? { effort: now.effort } : {}),
      ...(kind ? { kind } : {}),
      startedAt: run.startedAt ?? now.startedAt,
      endedAt: run.endedAt ?? now.endedAt ?? at,
      status: run.status ?? now.status,
      ...(tokens ? { tokens } : {}),
      ...(run.isResumed ? { resumed: true } : {}),
      ...(run.isCumulative ? { cumulative: true } : {}),
      ...(run.hasNoSteps ? {} : stepFigures(now.counts)),
    }
  }])
}

/** Limit records for a reading, and how far each running agent of a pool that moved has got. */
const recordLimits = async ($: $T, lim: Limits) => {
  if (!isUsageOn) return
  const at = await $.clock.now()
  const { records, moved } = limitRecords(lim, lastLimitRecords, at)
  if (!records.length) return
  const sid = sessionId || (await $.session.id().catch(() => ''))
  const progress = [...cards.values()].flatMap((card): UsageRecord[] => {
    if (card.status !== 'running' || card.provider === 'strata' || !moved.has(usagePool(card))) return []
    const tokens = reportedTokens(card.tokens)
    if (!tokens) return []
    const runId = card.runId ?? (card.provider === 'harness' ? card.id.replace(/^harness-/, '') : card.id)
    return [{ v: 1, at, type: 'progress', runId, sessionId: sid, pool: usagePool(card), source: usageSource(card), ...(usageModel(card) ? { model: usageModel(card) } : {}), tokens }]
  })
  queueUsage($, [...records, ...progress])
}

/** The main conversation's use of the Claude plan: a turn, or a keep-warm ping. */
const recordMain = async ($: $T, model: string, effort: string | undefined, tokens: UsageTokens, isPing = false) => {
  if (!isUsageOn) return
  const at = await $.clock.now()
  const sid = sessionId || (await $.session.id().catch(() => ''))
  queueUsage($, [{ v: 1, at, type: 'main', sessionId: sid, pool: 'claude', model, ...(effort ? { effort } : {}), tokens, ...(isPing ? { ping: true } : {}) }])
}

const showUsageRecord = async ($: $T, patch: Partial<UsageRecordState> = {}) => {
  const dir = await usageDir($)
  await update($, usageRecordAtom, () => ({ isOn: isUsageOn, ...(dir ? { dir } : {}), ...patch }))
}

/** At session start: the switch, and files older than 12 months go. */
const startUsageRecord = async ($: $T) => {
  isUsageOn = (await $.store.get(KEY_USAGE)) !== false
  await showUsageRecord($)
  const dir = await usageDir($)
  if (!dir) return
  const now = await $.clock.now()
  for (const entry of await $.fs.list(dir).catch(() => [])) {
    if (isOldUsageFile(entry.name, now)) await $.fs.remove(`${dir}/${entry.name}`).catch(() => undefined)
  }
}

const setUsageRecord = async ($: $T, isOn: boolean) => {
  await $.store.set(KEY_USAGE, isOn)
  isUsageOn = isOn
  if (!isOn) usageQueue = []
  await showUsageRecord($)
}

const deleteUsageRecord = async ($: $T) => {
  usageQueue = []
  lastLimitRecords.clear()
  let failed = 0
  usageWrite = usageWrite.then(async () => {
    const dir = await usageDir($)
    if (!dir) return
    for (const entry of await $.fs.list(dir).catch(() => [])) {
      if (isUsageFile(entry.name)) await $.fs.remove(`${dir}/${entry.name}`).catch(() => failed++)
    }
  })
  await usageWrite
  await showUsageRecord($, failed ? { error: `${failed} file(s) could not be deleted.` } : {})
}

// ---------- Copilot's AI credits, and which meters show ----------

const KEY_METERS = 'meters'
let copilotPoller: { cancel: () => void } | undefined

/** Reads Copilot's quota through the GitHub CLI; false where gh is missing, signed out or has no Copilot. */
const refreshCopilotLimits = async ($: $T): Promise<boolean> => {
  const r = await $.process.run(['gh', 'api', 'copilot_internal/user'], { timeoutMs: 20_000 }).catch(() => undefined)
  if (!r || r.exitCode !== 0) return false
  let reading: ReturnType<typeof copilotLimits>
  try {
    reading = copilotLimits(JSON.parse(r.stdout))
  } catch {
    return false
  }
  if (!reading) return false
  const { windows, plan } = reading
  const at = await $.clock.now()
  await setLimits($, l => ({ ...l, copilot: windows, copilotPlan: plan, readAt: { ...l.readAt, copilot: at } }))
  return true
}

const COPILOT_EVERY_MS = 5 * 60_000
const COPILOT_SLOWEST_MS = 60 * 60_000
/** Failed readings in a row after which a Copilot that never answered is left to Refresh. */
const COPILOT_GIVE_UP = 8
let copilotFails = 0
let hasReadCopilot = false
let isStartingCopilot = false

/** The next reading: every five minutes, slower while it fails, so no gh or no Copilot costs little. */
const scheduleCopilot = ($: $T, isRead: boolean) => {
  copilotPoller?.cancel()
  copilotPoller = undefined
  // A reading can come back after the session ended.
  if (isSessionOver) return
  copilotFails = isRead ? 0 : copilotFails + 1
  hasReadCopilot ||= isRead
  if (!hasReadCopilot && copilotFails >= COPILOT_GIVE_UP) return
  const wait = Math.min(COPILOT_SLOWEST_MS, COPILOT_EVERY_MS * 2 ** copilotFails)
  copilotPoller = $.clock.after(wait, async () => scheduleCopilot($, await refreshCopilotLimits($).catch(() => false)))
}

const startCopilotLimits = async ($: $T) => {
  if (copilotPoller || isStartingCopilot) return
  isStartingCopilot = true
  try {
    scheduleCopilot($, await refreshCopilotLimits($).catch(() => false))
  } finally {
    isStartingCopilot = false
  }
}

// ---------- Antigravity's limits: what `agy usage` reports (bin/agy-quota.mjs) ----------

let agyPoller: { cancel: () => void } | undefined
let agyCheck: Promise<boolean> | undefined

/** The Antigravity harness the meters read through: the first one switched on. */
const agyHarness = () => harnessList.find(h => h.isEnabled && h.parser === 'antigravity')

/** Asks agy for its limits; a check already under way is the answer, not a second agy. */
const refreshAgyLimits = ($: $T): Promise<boolean> => {
  const h = agyHarness()
  if (!h) return Promise.resolve(false)
  agyCheck ??= readAgyLimits($, h).finally(() => {
    agyCheck = undefined
  })
  return agyCheck
}

const readAgyLimits = async ($: $T, h: Harness): Promise<boolean> => {
  const r = await $.process.run(['node', `${$.plugin.root}/bin/agy-quota.mjs`, h.command], { timeoutMs: 60_000 }).catch(() => undefined)
  let answer: { quota?: unknown; error?: string } = {}
  try {
    answer = JSON.parse(r?.stdout ?? '')
  } catch {}
  const windows = answer.quota ? agyLimits(answer.quota) : []
  // Switched off while agy was asked: nothing of it shows any more.
  if (!agyHarness()) return false
  if (!windows.length) {
    const error = redactSecrets(answer.error ?? (answer.quota ? 'agy reported no limits' : 'no answer from agy'))
    await setLimits($, l => (l.antigravityError === error ? l : { ...l, antigravityError: error }))
    return false
  }
  const at = await $.clock.now()
  await setLimits($, l => ({ ...l, antigravity: windows, antigravityError: undefined, readAt: { ...l.readAt, antigravity: at } }))
  return true
}

const CODEX_LIMITS_DEADLINE_MS = 25_000
let codexLimitsPoller: { cancel: () => void } | undefined
let codexLimitsCheck: Promise<boolean> | undefined

/** The Codex CLI to ask for live limits without waiting on a slow discovery: override, else cached find, else `codex`. */
const codexLimitsCommand = async ($: $T): Promise<string> => {
  const override = await codexOverride($)
  if (override) return override
  if (codexFound?.chosen?.path) return codexFound.chosen.path
  void findCodex($).catch(() => undefined)
  return 'codex'
}

/** Reads Codex's limits live via `codex app-server` (bin/codex-limits.mjs), falling back to its newest session file. */
const refreshCodexLimits = ($: $T): Promise<boolean> => {
  codexLimitsCheck ??= (async () => {
    if (!codexOn && !(await read($, codexAtom))) return false
    return await readCodexLimits($)
  })().finally(() => {
    codexLimitsCheck = undefined
  })
  return codexLimitsCheck
}

const readCodexLimits = async ($: $T): Promise<boolean> => {
  let timedOut = false
  let timer: { cancel: () => void } | undefined
  const timeout = new Promise<'timeout'>(resolve => {
    timer = $.clock.after(CODEX_LIMITS_DEADLINE_MS, () => {
      timedOut = true
      resolve('timeout')
    })
  })
  const run = (async (): Promise<{ ok: boolean; error?: string }> => {
    const [home, command] = await Promise.all([codexHome($), codexLimitsCommand($)])
    if (timedOut) return { ok: false }
    let r: { exitCode: number; stdout: string; stderr: string } | undefined
    let runError: string | undefined
    try {
      r = await $.process.run(['node', `${$.plugin.root}/bin/codex-limits.mjs`, home ? `${home}/sessions` : '', command], { timeoutMs: 22_000 })
    } catch (err) {
      runError = codexLiveError(String((err as Error)?.message ?? err))
    }
    if (timedOut) return { ok: false }
    if (!r) return { ok: false, error: runError ?? 'could not read live' }
    const parsed = parseCodexLimitsOutput(r.stdout, r.exitCode, r.stderr)
    if (parsed.reading) {
      await setCodexLimits($, parsed.reading.ts, parsed.reading.limits, parsed.reading.source, parsed.liveError)
      return { ok: parsed.reading.source === 'live' }
    }
    return { ok: false, error: parsed.liveError ?? 'no answer from Codex' }
  })()
  const outcome = await Promise.race([run, timeout])
  timer?.cancel()
  if (outcome === 'timeout') {
    await setCodexError($, 'timed out')
    return false
  }
  if (!outcome.ok && outcome.error) await setCodexError($, outcome.error)
  return outcome.ok
}

/** Reads Codex's limits now and every ten minutes, while the built-in Codex is switched on. */
const startCodexLimits = ($: $T) => {
  if (!codexOn) {
    codexLimitsPoller?.cancel()
    codexLimitsPoller = undefined
    return
  }
  void refreshCodexLimits($)
  codexLimitsPoller ??= $.clock.every(10 * 60_000, () => void refreshCodexLimits($))
}

let isRefreshingLimits = false

/** The Refresh button: reads every provider's limits again now, and says so while it does. */
const refreshAllLimits = async ($: $T) => {
  if (isRefreshingLimits) return
  isRefreshingLimits = true
  await update($, limits, l => ({ ...l, isRefreshing: true }))
  try {
    await Promise.all(
      [
        refreshClaudeLimits($),
        refreshCopilotLimits($).then(isRead => {
          if (isRead) scheduleCopilot($, true)
        }),
        refreshAgyLimits($),
        refreshCodexLimits($),
      ].map(p => p.catch(() => undefined)),
    )
  } finally {
    isRefreshingLimits = false
    await update($, limits, l => ({ ...l, isRefreshing: false }))
  }
}

/** Reads the limits now and every ten minutes, while an Antigravity harness is switched on. */
const startAgyLimits = ($: $T) => {
  if (!agyHarness()) {
    agyPoller?.cancel()
    agyPoller = undefined
    void setLimits($, l => (l.antigravityError === undefined ? l : { ...l, antigravityError: undefined })).catch(() => undefined)
    return
  }
  void refreshAgyLimits($)
  agyPoller ??= $.clock.every(10 * 60_000, () => void refreshAgyLimits($))
}

async function loadMeters($: $T) {
  const stored = await $.store.get(KEY_METERS)
  const o = (stored && typeof stored === 'object' ? stored : {}) as Partial<MeterChoice>
  const mode = o.mode === 'session' || o.mode === 'selected' ? o.mode : 'all'
  const valid = METER_PROVIDERS.map(m => m.id)
  const selected = Array.isArray(o.selected) ? o.selected.filter(x => valid.includes(x)) : DEFAULT_METERS.selected
  const agyView = AGY_VIEWS.find(v => v.value === o.agyView)?.value
  await update($, metersAtom, () => ({ mode, selected, ...(o.isCollapsed === true ? { isCollapsed: true } : {}), ...(agyView ? { agyView } : {}) }))
}

async function saveMeters($: $T, choice: MeterChoice) {
  await $.store.set(KEY_METERS, choice)
  await update($, metersAtom, () => choice)
}

// ---------- the built-in Codex: on or off ----------

const KEY_CODEX = 'codex-enabled'
let codexOn = false

const registerCodexTools = async ($: $T) => {
  for (const spec of [CODEX_TOOL_SPEC, CODEX_RESULT_SPEC]) {
    await $.tool.register(spec).catch(err =>
      $.ui.toast(`agent-deck: ${spec.name} tool not registered: ${String((err as Error)?.message ?? err)}`),
    )
  }
}

/** Starts the live view of Codex's own session files: every Codex run, and its usage limits. */
const startCodexWatcher = async ($: $T) => {
  if (watcherActive || watcher) return
  // Reserve the slot synchronously before the first await so concurrent starts or shutdown cannot race.
  const myGen = ++watcherGen
  watcherWanted = true
  watcherActive = true
  watcherRestartTimer?.cancel()
  watcherRestartTimer = undefined
  const release = () => {
    if (myGen === watcherGen) watcherActive = false
  }
  const home = await codexHome($)
  const root = await runsRoot($)
  if (myGen !== watcherGen || !watcherWanted || !codexOn || !home || !root) {
    release()
    return
  }
  const since = (await $.clock.now()) - 30 * 60_000
  const offsets: Record<string, number> = {}
  for (const c of cards.values()) {
    if (c.provider === 'codex' && c.threadId && typeof c.rolloutOffset === 'number' && c.rolloutOffset > 0) {
      offsets[c.threadId] = Math.max(offsets[c.threadId] ?? 0, c.rolloutOffset)
    }
  }
  const [projRoot, cwd, info, sid, control] = await Promise.all([
    $.session.root().catch(() => ''),
    $.session.cwd().catch(() => ''),
    Promise.resolve().then(() => $.session.info()).catch(() => undefined),
    sessionId ? Promise.resolve(sessionId) : $.session.id().catch(() => ''),
    watchControlPath($),
  ])
  if (myGen !== watcherGen || !watcherWanted || !codexOn) {
    release()
    return
  }
  const roots = [...new Set([projRoot, cwd, info?.scratchpadDir ?? ''].filter(Boolean))]
  const ids = sid ? [sid] : []
  const scope = JSON.stringify({ roots, ids, ...(control ? { control } : {}) })
  const args = [`${home}/sessions`, root, scope, String(since)]
  if (Object.keys(offsets).length > 0) args.push(JSON.stringify(offsets))
  startWatcher($, args, myGen)
}

/** The stored switch; on first use, on when `codex` is on PATH. */
async function loadCodexEnabled($: $T) {
  const stored = await $.store.get(KEY_CODEX)
  const r = await $.process.run([(await isWindows($)) ? 'where' : 'which', 'codex'], { timeoutMs: 10_000 }).catch(() => undefined)
  const isFound = r?.exitCode === 0
  await update($, foundAtom, cur => ({ ...cur, codex: isFound }))
  codexOn = typeof stored === 'boolean' ? stored : isFound
  await update($, codexAtom, () => codexOn)
}

async function setCodexEnabled($: $T, on: boolean) {
  codexOn = on
  await $.store.set(KEY_CODEX, on)
  await update($, codexAtom, () => on)
  if (on) {
    await registerCodexTools($)
    await startCodexWatcher($)
    startCodexLimits($)
  } else {
    stopWatcher()
    await update($, foreignCodexAtom, () => [])
    startCodexLimits($)
    await setLimits($, l => ({ ...l, codex: [], codexPlan: undefined, codexSource: undefined, codexError: undefined, readAt: { ...l.readAt, codex: undefined } }))
  }
}

// ---------- Strata (the local model): one live card per request, read from its API monitor ----------

const STRATA_URL = 'http://127.0.0.1:8080'
const STRATA_ACCENT = '#8B5CF6'
let strataTimer: { cancel: () => void } | undefined
let isStrataPolling = false
let strataTicks = 0
let isStrataMonitorOff = false
let strataSince = 0

export type StrataRecord = {
  id: string
  path?: string
  model?: string
  started_at?: number
  finished_at?: number
  state?: string
  error?: unknown
  usage?: Record<string, number>
  input?: string
  output?: string
  reasoning?: string
}

const STRATA_API: Record<string, string> = {
  '/v1/messages': 'Anthropic API',
  '/v1/chat/completions': 'OpenAI API',
  '/v1/responses': 'Responses API',
  '/v1/completions': 'Completions API',
}

const textOf = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map(b => {
      const block = b as { type?: string; text?: unknown }
      return block && (block.type === 'text' || block.type === 'input_text') ? String(block.text ?? '') : ''
    })
    .join('\n')
}

/** The last thing the user asked in a request body (reminder tags dropped), for the card's title. */
export const strataTitle = (input: string | undefined): string => {
  let req: { messages?: { role?: string; content?: unknown }[]; input?: unknown; prompt?: unknown } = {}
  try {
    req = JSON.parse(input ?? '{}')
  } catch {}
  const asked = [
    ...(req.messages ?? []).filter(m => m.role === 'user').map(m => textOf(m.content)),
    Array.isArray(req.input)
      ? (req.input as { role?: string; content?: unknown }[]).filter(m => m.role === 'user').map(m => textOf(m.content)).join('\n')
      : textOf(req.input),
    textOf(req.prompt),
  ]
    .map(t => t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim())
    .filter(Boolean)
  const last = asked.pop()
  return last ? last.split('\n')[0]!.slice(0, 70) : 'Strata request'
}

export const strataTokens = (u: Record<string, number> | undefined): Tokens => ({
  input: u?.input_tokens ?? u?.prompt_tokens ?? 0,
  output: u?.output_tokens ?? u?.completion_tokens ?? 0,
  cacheRead: u?.cache_read_input_tokens ?? 0,
  cacheWrite: 0,
  reasoning: 0,
})

export const newStrataCard = (r: StrataRecord): AgentCard => ({
  id: `strata-${r.id}`,
  provider: 'strata',
  title: strataTitle(r.input),
  model: [r.model ?? 'strata', STRATA_API[r.path ?? ''] ?? r.path].filter(Boolean).join(' · '),
  status: 'running',
  startedAt: Math.round((r.started_at ?? 0) * 1000),
  output: '',
  isThinking: true,
  activity: [],
  tokens: emptyTokens(),
})

/** Folds Strata's record of a request (its output so far) into the card. */
export const applyStrataRecord = (card: AgentCard, r: StrataRecord) => {
  const isDone = r.finished_at !== undefined
  const reasoning = (r.reasoning ?? '').trim()
  const thought = reasoning ? `${reasoning.split('\n').slice(-12).map(l => `∴ ${l}`).join('\n')}\n` : ''
  card.output = (thought + (r.output ?? '')).slice(-MAX_OUTPUT)
  card.lastMessage = r.output ? r.output.slice(0, 4000) : undefined
  card.isMessageOpen = !isDone && !!r.output
  card.isThinking = !isDone && !r.output
  if (r.usage) card.tokens = strataTokens(r.usage)
  card.status = !isDone ? 'running' : r.state === 'error' ? 'error' : r.state === 'disconnected' ? 'aborted' : 'done'
  card.endedAt = isDone ? Math.round(r.finished_at! * 1000) : undefined
  const phase = r.state === 'generating' && !r.output && !reasoning ? 'reading the prompt' : r.state
  card.activity = !isDone && phase ? [{ id: 'state', label: phase, status: 'running' }] : []
  if (r.error) card.error = (typeof r.error === 'string' ? r.error : JSON.stringify(r.error)).slice(0, 300)
}

const fetchStrata = async ($: $T, path: string): Promise<{ status: number; body?: unknown }> => {
  try {
    const res = await $.http.fetch(`${STRATA_URL}${path}`)
    return { status: res.status, body: res.ok ? JSON.parse(res.text) : undefined }
  } catch {
    return { status: 0 }
  }
}

const pollStrata = async ($: $T) => {
  if (isStrataPolling) return
  const isLive = [...cards.values()].some(c => c.provider === 'strata' && c.status === 'running')
  strataTicks++
  if (strataTicks % (isStrataMonitorOff ? 30 : isLive ? 1 : 3) !== 0) return
  isStrataPolling = true
  try {
    const list = await fetchStrata($, '/api/requests')
    if (list.status === 404) {
      if (!isStrataMonitorOff) $.ui.log('agent-deck: Strata runs but its API monitor is off ("api_monitor": true in strata-<model>.json)', { to: 'debug' })
      isStrataMonitorOff = true
      return
    }
    if (list.status !== 200) return
    isStrataMonitorOff = false
    const records = ((list.body as { requests?: StrataRecord[] })?.requests ?? []).filter(
      r => (r.started_at ?? 0) * 1000 >= strataSince,
    )
    let isChanged = false
    for (const summary of records.slice(0, MAX_CARDS).reverse()) {
      const id = `strata-${summary.id}`
      const card = cards.get(id)
      if (card && card.status !== 'running') continue
      const detail = await fetchStrata($, `/api/requests?id=${encodeURIComponent(summary.id)}`)
      if (detail.status !== 200) continue
      const record = detail.body as StrataRecord
      const target = card ?? newStrataCard(record)
      const before = `${target.status}|${target.output.length}`
      applyStrataRecord(target, record)
      if (!card) {
        await addCard($, target)
        $.ui.log(`agent-deck: Strata card ${id} opened: ${target.title}`, { to: 'debug' })
      } else if (`${target.status}|${target.output.length}` !== before) {
        isChanged = true
        $.ui.log(`agent-deck: Strata card ${id} ${target.status}, ${target.output.length} chars`, { to: 'debug' })
      }
      if (target.status === 'running') startTicking($)
    }
    if (isChanged) schedule($)
  } finally {
    isStrataPolling = false
  }
}

// ---------- the engine side ----------

// The hook loader follows engine calls only within this module.
type On = Parameters<Register>[0]
type Timer = { cancel: () => void }
const HOUR = 60 * 60_000
const MIN_PING_MS = 60_000
const MAX_RETRIES = 3
const BIG_TOKENS = 50_000
const PING_PROMPT = 'Reply with the single word: warm'
const KEY_DEADLINE = 'keepwarm-deadline'
const KEY_GUARD = 'cache-guard'

async function resolveTtl($: $T): Promise<number> {
  const metered = await Promise.all([
    $.env.get('ANTHROPIC_API_KEY'),
    $.env.get('ANTHROPIC_AUTH_TOKEN'),
    $.env.get('CLAUDE_CODE_USE_BEDROCK'),
    $.env.get('CLAUDE_CODE_USE_VERTEX'),
    $.env.get('CLAUDE_CODE_USE_FOUNDRY'),
  ])
  // The desktop app sets the base URL to Anthropic's own API; only another host is a gateway.
  metered.push(isGatewayUrl(await $.env.get('ANTHROPIC_BASE_URL')) ? 'gateway' : undefined)
  const usage = await $.session.usage().catch(() => undefined)
  // Past a plan's limit the session draws on usage credits, which drop it to five minutes.
  const isOverPlan = usage?.rateLimits.some(r => r.percentUsed >= 100) ?? false
  return ttlFor({
    force5m: await $.env.get('FORCE_PROMPT_CACHING_5M'),
    envTtl: await $.env.get('CLAUDE_CODE_PROMPT_CACHE_TTL'),
    settingTtl: (await $.settings.read().catch(() => undefined))?.promptCacheTtl,
    enable1h: await $.env.get('ENABLE_PROMPT_CACHING_1H'),
    isMetered: metered.some(Boolean) || isOverPlan,
  })
}

// Prompts no person sent: refusing one would lose it, so the guard only logs the price.
const UNATTENDED = new Set(['task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'coordinator', 'observer', 'observer-activity'])


let s: CacheState = freshCache()
let pending: Timer | undefined
let isInFlight = false
let gen = 0
let cacheScheduleTick = 0
let retryReason = ''
let isColdWritePending = false

function save($: $T) {
  return update($, cacheAtom, () => ({ ...s, coldWrites: [...s.coldWrites] }))
}

const deadlineKey = () => `${KEY_DEADLINE}:${s.sid}`

async function ensureSid($: $T) {
  if (!s.sid) s.sid = await $.session.id()
}

/** Cancels the timer; the cacheScheduleTick tells a timer that already fired that the schedule changed. */
const disarm = () => {
  pending?.cancel()
  pending = undefined
  cacheScheduleTick++
}

const markReset = () => {
  s.isReset = true
  s.transcript = 0
  s.ackedAt = 0
  gen++
}

async function stopKeepWarm($: $T, why?: string) {
  s.deadline = 0
  s.every = 0
  s.stopped = why
  s.retries = 0
  gen++
  disarm()
  if (s.sid) await $.store.delete(deadlineKey())
  await save($)
}

async function arm($: $T): Promise<void> {
  disarm()
  s.retries = 0
  if (!s.deadline) {
    await save($)
    return
  }
  const now = await $.clock.now()
  // A timer set while the clock was read is replaced, never left beside this one.
  disarm()
  s.retries = 0
  if (now >= s.deadline) return stopKeepWarm($)
  if (s.lastRequestAt && !s.isReset && !isCold(s, now)) {
    const untilCold = s.lastRequestAt + s.ttlMs - now
    if (s.isWaitingForTurn) pending = $.clock.after(Math.min(s.deadline - now, untilCold), () => void arm($))
    else {
      const delay = Math.min(s.deadline - now, untilCold, Math.max(1000, s.lastRequestAt + pingEvery(s) - now))
      pending = $.clock.after(delay, () => void ping($))
    }
  } else {
    // Nothing warm to ping: wake at the deadline to close the window.
    pending = $.clock.after(s.deadline - now, () => void arm($))
  }
  await save($)
}

const afterRetries = (n: number) => (n ? ` after ${n} ${n === 1 ? 'retry' : 'retries'}` : '')

async function ping($: $T): Promise<void> {
  pending = undefined
  if (!s.deadline) return
  const t = cacheScheduleTick
  const now = await $.clock.now()
  if (cacheScheduleTick !== t) return pending || isInFlight ? undefined : arm($)
  if (isInFlight) return
  if (now >= s.deadline || isCold(s, now) || s.isReset || s.isWaitingForTurn || !s.lastRequestAt) return arm($)
  // A request since this timer was set moved the cache clock.
  if (now - s.lastRequestAt < pingEvery(s) - 1000) return arm($)
  if (s.retries && now >= s.lastRequestAt + s.ttlMs - MIN_PING_MS) return stopKeepWarm($, retryReason + afterRetries(s.retries))
  const sentGen = gen
  const sentAt = s.lastRequestAt
  isInFlight = true
  const sent = await $.model.fork({ prompt: PING_PROMPT }).then(
    reply => ({ reply }),
    (err: unknown) => ({ err }),
  )
  const at = await $.clock.now()
  isInFlight = false
  // A stop, /clear, compaction or a real request replaced what this ping was for.
  if (sentGen !== gen || s.lastRequestAt !== sentAt) return pending ? undefined : arm($)
  if ('err' in sent) return stopKeepWarm($, `the ping failed: ${sent.err instanceof Error ? sent.err.message : String(sent.err)}`)
  const reply = sent.reply
  if (!reply) return stopKeepWarm($, 'the engine did not send the ping')
  if (reply.isAnswered === false) {
    if (reply.reason === 'nothing-to-fork') {
      s.isWaitingForTurn = true
      return arm($)
    }
    const status = 'status' in reply ? reply.status : null
    const reason =
      reply.reason === 'api-error'
        ? `the API call failed${status === null || status === undefined ? '' : ` (${status})`}`
        : reply.reason === 'aborted'
          ? 'the ping was interrupted'
          : 'the ping returned no text'
    // A busy API is usually brief: retry while a ping can still land before the cache lapses.
    if (reply.reason === 'api-error' && (status == null || status === 429 || status >= 500)) {
      const wait = MIN_PING_MS * 2 ** s.retries
      if (s.retries < MAX_RETRIES && at + wait < Math.min(s.deadline, s.lastRequestAt + s.ttlMs - MIN_PING_MS)) {
        s.retries++
        retryReason = reason
        disarm()
        pending = $.clock.after(wait, () => void ping($))
        await save($)
        return
      }
    }
    return stopKeepWarm($, reason + afterRetries(s.retries))
  }
  const u = reply.usage
  const p = priceOf(s.model)
  await recordMain($, s.model ?? 'unknown', undefined, claudeTokens(u), true).catch(() => undefined)
  // A warm ping reads the prefix and writes only its own message.
  const isWarm = u.cache_read_input_tokens > 0 && u.cache_creation_input_tokens < 0.1 * u.cache_read_input_tokens
  const usd = p
    ? (u.cache_read_input_tokens * p.cacheRead +
        u.cache_creation_input_tokens * writeRate(p, s.ttlMs) +
        u.input_tokens * p.input +
        u.output_tokens * p.output) /
      1e6
    : undefined
  s.lastPing = { at: now, read: u.cache_read_input_tokens, write: u.cache_creation_input_tokens, usd, isWarm }
  s.pings++
  s.pingUsd += usd ?? 0
  if (!isWarm) {
    return stopKeepWarm($, `the ping read ${fmtTok(u.cache_read_input_tokens)} and wrote ${fmtTok(u.cache_creation_input_tokens)} tokens (${fmtUsd(usd)}): the cache was already gone`)
  }
  s.lastRequestAt = now
  await arm($)
}

/** Arms (or re-arms) a keep-warm window of `ms` from now. */
async function startKeepWarm($: $T, ms: number, every = 0) {
  await ensureSid($)
  const now = await $.clock.now()
  s.deadline = now + ms
  s.every = every
  s.stopped = undefined
  await $.store.set(deadlineKey(), s.deadline)
  await arm($)
}

async function setGuard($: $T, guard: CacheState['guard']) {
  s.guard = guard
  await $.store.set(KEY_GUARD, guard)
  await save($)
}

/** The band's Send anyway: submits the held cold send, which the guard lets through as a plugin's prompt. */
async function sendHeld($: $T) {
  const held = s.held
  if (!held) return
  s.held = undefined
  s.ackedAt = 0
  // The band says so at once: a cold re-write can take a while before any reply shows.
  s.sending = { text: held.text, at: await $.clock.now(), tokens: s.ctx }
  isColdWritePending = true
  await save($)
  $.ui.toast(`agent-deck: sent. Re-writing ${fmtTok(s.ctx)} tokens of cache first, so the reply can take a minute.`)
  const r = await $.prompt
    .submit({ text: held.text, asUser: true })
    .catch((err: unknown) => ({ drop: String((err as Error)?.message ?? err) }))
  if (r?.drop !== undefined) {
    isColdWritePending = false
    s.held = held
    s.sending = undefined
    await save($)
    $.ui.toast(`agent-deck: the held prompt was not sent: ${r.drop}`)
  }
}

async function discardHeld($: $T) {
  s.held = undefined
  s.ackedAt = 0
  await save($)
}

const guardText = (now: number) => {
  const p = priceOf(s.model)
  const rate = p ? `$${writeRate(p, s.ttlMs)}/MTok` : 'the cache-write rate'
  const warm = warmUsd(s)
  return (
    `the prompt cache went cold ${fmtDuration(now - s.lastRequestAt - s.ttlMs)} ago. Sending this re-writes up to ` +
    `${s.ctx.toLocaleString('en-US')} tokens at ${rate} = ${fmtUsd(coldUsd(s))}` +
    (warm === undefined ? '' : ` (a warm turn would have cost ${fmtUsd(warm)})`)
  )
}

/** The `/cache` card. */
const cacheCard = (now: number): string => {
  const v = cacheView(s, now)
  const lines = [
    `model       ${s.model ?? 'not seen yet'} · ${s.ttlMs >= HOUR ? '1h' : '5m'} cache`,
    `state       ${v.label}`,
    `context     ${s.ctx.toLocaleString('en-US')} tokens`,
    `cold cost   ${fmtUsd(v.coldUsd)} to re-write it (warm turn ${fmtUsd(v.warmUsd)})`,
    `keep-warm   ${v.keepwarm ? `on, ${fmtDuration(v.keepwarm.leftMs)} left, ${v.keepwarm.next}` : s.stopped ? `stopped: ${s.stopped}` : 'off (/keepwarm 2h to arm it)'}`,
    `pings       ${s.pings}${s.pings ? `, ${fmtUsd(s.pingUsd)}` : ''}${s.lastPing ? `; last read ${fmtTok(s.lastPing.read)} for ${fmtUsd(s.lastPing.usd)}` : ''}`,
    `guard       ${s.guard === 'refuse' ? 'refuse a cold send once' : s.guard === 'warn' ? 'warn only' : 'off'} (/cache guard refuse|warn|off)`,
    `cold writes ${s.coldWrites.length} this session, ${fmtUsd(v.paid)}`,
  ]
  return lines.join('\n')
}

/** session.start's part, run after the engine's start. */
async function cacheSessionStart($: $T) {
  const sid = await $.session.id()
  const prev = await read($, cacheAtom)
  // A reload keeps the session's figures; a new session starts fresh.
  s = prev.sid === sid ? { ...freshCache(sid), ...prev, coldWrites: [...prev.coldWrites] } : freshCache(sid)
  gen++
  s.model ??= await $.session.model()
  s.ttlMs = await resolveTtl($).catch(() => s.ttlMs)
  const usage = await $.session.usage().catch(() => undefined)
  if (usage?.context.tokens) s.ctx = usage.context.tokens
  const now = await $.clock.now()
  const saved = await $.store.get(deadlineKey())
  s.deadline = typeof saved === 'number' && saved > now ? saved : 0
  if (!s.deadline && saved !== undefined) await $.store.delete(deadlineKey())
  const guard = await $.store.get(KEY_GUARD)
  s.guard = guard === 'warn' || guard === 'off' ? guard : 'refuse'
  await $.command.register({
    name: 'keepwarm',
    description: 'Keep the prompt cache warm: a window such as 90m or 2h (bare: 2h), off, or status (agent-deck)',
    argumentHint: '[2h | 90m | off | status]',
    immediate: true,
  })
  await $.command.register({
    name: 'cache',
    description: 'Prompt cache state, cold re-write price and keep-warm; guard refuse|warn|off (agent-deck)',
    argumentHint: '[status | guard refuse | guard warn | guard off]',
    immediate: true,
  })
  await arm($)
}

const cacheSessionEnd = () => disarm()

/** A main-thread request is going out: it refreshes the cache clock. */
async function cacheBeforeStep($: $T, e: { messageCount: number; model?: string }) {
  await ensureSid($)
  // A request over fewer than half the last one's messages follows a compaction.
  if (e.messageCount * 2 < s.transcript) markReset()
  s.transcript = e.messageCount
  s.lastRequestAt = await $.clock.now()
  if (e.model) s.model = e.model
  void save($)
}

type TurnUsage = { model?: string; input_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }

/** A main-thread turn ended: re-reads the context, scores a cold write, re-arms keep-warm. */
async function cacheAfterTurn($: $T, e: { usage?: TurnUsage | null; isAborted?: boolean; durationMs: number }) {
  const now = await $.clock.now()
  if ((e.usage || !e.isAborted) && now - s.lastRequestAt > e.durationMs) s.lastRequestAt = now
  const wasReset = s.isReset
  s.isReset = false
  // Crossing a plan's limit mid-session changes the TTL of the next writes.
  s.ttlMs = await resolveTtl($).catch(() => s.ttlMs)
  s.isWaitingForTurn = false
  s.ackedAt = 0
  s.held = undefined
  s.sending = undefined
  const u = e.usage
  if (u) {
    if (u.model) s.model = u.model
    const prev = s.ctx
    const live = (await $.session.usage().catch(() => undefined))?.context.tokens
    s.ctx = live && live > 0 ? live : u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
    const written = wasReset ? 0 : u.cache_creation_input_tokens
    if ((prev > 20_000 && written >= 0.5 * prev) || (isColdWritePending && written > 0)) {
      const p = priceOf(s.model)
      const usd = p ? (written * writeRate(p, s.ttlMs)) / 1e6 : undefined
      s.coldWrites = [...s.coldWrites, { at: now, tokens: written, usd }].slice(-20)
      $.ui.log(`agent-deck: cold cache write of ${fmtTok(written)} tokens paid (${fmtUsd(usd)}). /keepwarm 2h keeps it warm through a break.`)
    }
  }
  isColdWritePending = false
  await arm($)
}

/** A compaction or /clear: Claude no longer has the note, nor what it was told. */
const forgetSent = () => {
  sent = {}
  for (const key of memory) if (key.startsWith('told:')) memory.delete(key)
}

const registerCache = (on: On) => {
  // /clear, a resume or a fork: the resume fields say how old the cache is.
  on('classic.SessionStart', async ($, e, next) => {
    const r = await next(e)
    await followSession($, e.source).catch(() => undefined)
    gen++
    if (e.source === 'clear' || e.source === 'compact') forgetSent()
    if (e.source === 'clear') {
      const keepGuard = s.guard
      disarm()
      if (s.sid) await $.store.delete(deadlineKey())
      s = { ...freshCache(), guard: keepGuard }
      await save($)
      return r
    }
    if (e.source === 'resume' || e.source === 'fork') {
      const sid = await $.session.id()
      if (s.sid && s.sid !== sid) {
        disarm()
        const saved = await $.store.get(`${KEY_DEADLINE}:${sid}`)
        const deadline = typeof saved === 'number' && saved > (await $.clock.now()) ? saved : 0
        s = { ...freshCache(sid), guard: s.guard, ttlMs: s.ttlMs, deadline }
      }
      if (typeof e.context_tokens === 'number' && e.context_tokens > 0) s.ctx = e.context_tokens
      if (typeof e.seconds_since_last_response === 'number') s.lastRequestAt = (await $.clock.now()) - e.seconds_since_last_response * 1000
      if (typeof e.model === 'string') s.model = e.model
      s.isReset = false
    }
    await arm($)
    return r
  })

  // A model switch forfeits the cache: the next request writes it afresh, and is never a "cold send".
  on('classic.PostModelSwitch', async ($, e, next) => {
    const r = await next(e)
    s.model = e.to_model
    s.ttlMs = e.cache_ttl === '5m' ? 5 * 60_000 : HOUR
    if (e.context_tokens) s.ctx = e.context_tokens
    markReset()
    await arm($)
    return r
  })

  on('command.run', { command: 'keepwarm' }, async ($, e) => {
    await ensureSid($)
    const words = String(e.args ?? '').trim().split(/\s+/).filter(Boolean)
    const now = await $.clock.now()
    if (words[0] === 'off') {
      await stopKeepWarm($)
      return { text: 'keep-warm is off' }
    }
    if (words[0] === 'status') return { text: cacheCard(now) }
    const ms = words.length ? parseDuration(words[0]!) : DEFAULT_WINDOW_MS
    if (!ms) return { text: 'keepwarm takes a window such as 2h or 90m, or off, or status' }
    let every = 0
    if (words[1] === 'every') {
      const period = parseDuration(words[2] ?? '')
      if (!period || period < MIN_PING_MS || period >= s.ttlMs) return { text: `every takes a period from 1m to under the cache's ${fmtDuration(s.ttlMs)}` }
      every = period
    }
    await startKeepWarm($, ms, every)
    const cold = isCold(s, now) ? ' The cache is cold now, so the first ping comes after the next turn.' : ''
    return { text: `keep-warm on for ${fmtDuration(ms)}: a ping ${fmtDuration(pingEvery(s))} after each idle stretch keeps the cache read, not re-written.${cold}` }
  })

  on('command.run', { command: 'cache' }, async ($, e) => {
    await ensureSid($)
    const words = String(e.args ?? '').trim().split(/\s+/).filter(Boolean)
    if (words[0] === 'guard') {
      const g = words[1]
      if (g !== 'refuse' && g !== 'warn' && g !== 'off') return { text: '/cache guard takes refuse, warn or off' }
      await setGuard($, g)
      return {
        text:
          g === 'refuse'
            ? 'cold guard: refuse once. A cold send is dropped with its price; sending it again goes through.'
            : g === 'warn'
              ? 'cold guard: warn. A cold send goes through with its price logged.'
              : 'cold guard: off.',
      }
    }
    return { text: cacheCard(await $.clock.now()) }
  })

  // The guard: only the first character of the prompt is read, for a slash.
  // A prompt that goes through also carries the delegation note and limits when the model doesn't have them yet.
  on('prompt.submit', async ($, e, next) => {
    // Should the new conversation's start go unheard, the first prompt takes the new id up.
    if (leftBy) await followSession($, leftBy).catch(() => undefined)
    const reportKey = e.origin.kind === 'plugin' ? reportRunKey(e.text) : undefined
    if (reportKey && (await isRunDelivered($, reportKey))) {
      return { drop: 'agent-deck: report already delivered' }
    }
    await syncSettings($).catch(() => undefined)
    const { want, told } = await delegationWant($).catch(() => ({ want: sent, told: [] as string[] }))
    const extra = delegationContext(want, sent)
    const pass = async () => {
      const r = extra.add.length ? await next({ ...e, context: [...(e.context ?? []), ...extra.add] }) : await next(e)
      if (!r.drop) {
        // A slash command may be answered without Claude reading what went with it, and nothing says which.
        // So what it carried is not counted as told: it goes again with the next typed prompt.
        if (!e.command) {
          sent = extra.sent
          for (const key of told) memory.add(key)
        }
        if (e.origin.kind === 'plugin') {
          if (reportKey) await markRunDelivered($, reportKey)
          for (const [dir, d] of deliveries) {
            if (d.isSending && d.sendingText === e.text && d.deliveredAt === undefined) {
              await writeDeliveredMark($, dir, d)
              break
            }
          }
        }
      }
      return r
    }
    if (e.origin.kind === 'plugin' || s.guard === 'off') return pass()
    if (typeof e.text !== 'string' || e.text.trimStart().startsWith('/')) return pass()
    const now = await $.clock.now()
    if (!isCold(s, now) || s.ctx < BIG_TOKENS) return pass()
    const isUnattended = UNATTENDED.has(e.origin.kind)
    const isAutoContinue = isLimitContinue(e.text)
    if (s.guard === 'warn' || isUnattended || isAutoContinue) {
      const why = isAutoContinue
        ? ', since Claude is continuing by itself after a usage limit reset'
        : isUnattended
          ? `, since this ${e.origin.kind} prompt cannot be sent again`
          : ''
      $.ui.log(`agent-deck: ${guardText(now)}. Sending anyway${why}.`)
      isColdWritePending = true
      return pass()
    }
    if (s.ackedAt === s.lastRequestAt) {
      s.ackedAt = 0
      s.held = undefined
      isColdWritePending = true
      await save($)
      return pass()
    }
    s.ackedAt = s.lastRequestAt
    // Attachments can't be sent again by a plugin, so a prompt with any is only refused.
    s.held = e.attachments?.length ? undefined : { text: e.text, usd: coldUsd(s) }
    await save($)
    const again = s.held ? 'Press Send anyway above the prompt, or send it again,' : 'Send it again'
    return { drop: `agent-deck: ${guardText(now)}. ${again} to pay it, or /clear and start from a note. /keepwarm keeps it warm through your next break.` }
  })

  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    if (!e.agentId) {
      forgetSent()
      markReset()
      s.ctx = 0
      await arm($)
    }
    return r
  })
}

/** Fills the pane's cards for this session: from the live atom after a reload, else from the store. */
const restoreCards = async ($: $T, isSameProcess: boolean, legacyCards?: unknown) => {
  const now = await $.clock.now()
  const fromAtom = isSameProcess ? await read($, agents) : []
  cards.clear()
  threadToCard.clear()
  restoredWatermark.clear()
  const perSessionRaw = isSameProcess ? undefined : await $.store.get(cardsKey(sessionId)).catch(() => undefined)
  const initial = isSameProcess
    ? fromAtom
    : perSessionRaw !== undefined
      ? loadSingleSessionCards(perSessionRaw, MAX_OUTPUT)
      : loadSessionCards(legacyCards, sessionId, MAX_OUTPUT)
  for (const raw of initial) {
    // On a hot reload (cards came from $.state), running Claude subagents are still alive;
    // on a fresh start (loaded from $.store), they aren't. Stale external Codex cards still stop.
    const c = restoreCard(raw, now, STALE_MS, isSameProcess)
    cards.set(c.id, c)
    if (c.threadId) threadToCard.set(c.threadId, c.id)
    // Keep a timestamp watermark only for restored Codex cards that had no saved byte offset.
    if (c.provider === 'codex' && c.rolloutOffset === undefined && c.lastEventAt !== undefined) {
      restoredWatermark.set(c.id, c.lastEventAt)
    }
  }
}

/**
 * /clear and resume end a session while the process goes on under another id, and no session.start
 * follows. session.end notes why; this takes the new id up and carries on, or loads the resumed one.
 */
let leftBy: 'clear' | 'resume' | undefined
let following: Promise<void> | undefined

const followSession = ($: $T, source: string): Promise<void> => {
  following ??= (async () => {
    if (!sessionId) return
    const sid = await $.session.id()
    const isResume = source === 'resume' || leftBy === 'resume'
    if (sid === sessionId && !leftBy) return
    leftBy = undefined
    const from = sessionId
    const oldControl = await watchControlPath($)
    sessionId = sid
    stopWatcher()
    lastLimitRecords.clear()
    memory.clear()
    sent = {}
    if (isResume) {
      // Another conversation: its own cards and runs.
      await restoreCards($, false)
      const root = await runsRoot($)
      if (root) await loadRuns($, root)
      await loadHarnessRuns($)
      await update($, foreignCodexAtom, () => [])
    } else if (from !== sid) {
      await carryRuns($, from, sid)
      const control = await watchControlPath($)
      const claims = oldControl ? await readText($, oldControl) : undefined
      if (control && claims && !(await $.fs.exists(control))) await $.fs.write(control, claims).catch(() => undefined)
    }
    await persist($, true)
    if (anyRunning()) startTicking($)
    if (codexOn) await startCodexWatcher($)
    // What the pane reads is written again, and the limits are read at once.
    await update($, delegationAtom, () => delegation)
    await update($, limitStatesAtom, () => limitStates)
    await loadMeters($).catch(() => undefined)
    await loadRatingsFile($).catch(() => undefined)
    await showUsageRecord($).catch(() => undefined)
    void refreshClaudeLimits($)
    void startCopilotLimits($)
    startAgyLimits($)
    startCodexLimits($)
  })().finally(() => {
    following = undefined
  })
  return following
}

/** Runs still to report when /clear came report to the conversation that follows it, and say so. */
const carryRuns = async ($: $T, from: string, to: string) => {
  for (const run of [...runs.values(), ...hruns.values()]) {
    if (run.sessionId !== from || run.isDelivered) continue
    run.sessionId = to
    run.isFromBeforeClear = true
    const file = `${run.dir}/meta.json`
    const raw = await readText($, file)
    if (!raw) continue
    await $.fs.write(file, JSON.stringify({ ...JSON.parse(raw), sessionId: to, isFromBeforeClear: true })).catch(() => undefined)
  }
}

/** `/agent-deck delegation [on | off | status | 1-5]`. */
async function delegationCommand($: $T, word: string | undefined): Promise<string> {
  await syncSettings($).catch(() => undefined)
  if (word === 'on' || word === 'off') await changeDelegation($, d => ({ ...d, isOn: word === 'on' }))
  else if (word && /^[1-5]$/.test(word)) await changeDelegation($, d => ({ ...d, priority: Number(word) as Priority }))
  else if (word && word !== 'status') return '/agent-deck delegation takes on, off, status or a priority from 1 to 5.'
  await syncLimits($).catch(() => undefined)
  const ctx = ctxOf()
  const { entries, missing, left } = catalogue(ctx)
  const head = `Delegation is ${delegation.isOn ? 'on' : 'off'}. Priority ${delegation.priority} (${PRIORITY_NAMES[delegation.priority].toLowerCase()}), work moves to another plan at ${delegation.lowAt}%, highest effort ${delegation.maxEffort}.`
  const when = delegation.isOn ? ' Claude hears changes with your next message.' : ''
  const models = sourcesOf(ctx).map(s => {
    const mine = entries.filter(e => e.source === s.id)
    return `  ${s.title}: ${mine.length ? mine.map(e => e.allIds.join(', ') || 'default model').join(', ') : 'only when you name one'}`
  })
  return [
    head + when,
    ...models,
    ...paneLimitLines(ctx, entries, limitStates, await $.clock.now()),
    ...(missing.length ? [`No longer listed by their CLI: ${missing.map(m => `${m.model} (${m.source})`).join(', ')}.`] : []),
    ...(left.length ? [`Left out of the note (${MAX_MODELS} models at most): ${left.map(e => e.model).join(', ')}.`] : []),
  ].join('\n')
}

// ---------- the module ----------

// ---------- settings: their own pane, or the main pane where a second one can't open ----------

const SETTINGS_PANE = 'agent-deck-settings'
const SETTINGS_TITLE = 'Agent Deck settings'

/** Opens settings in their own pane, beside the deck; where no second pane opens, the main pane draws them instead. */
const openSettings = async ($: $T) => {
  await update($, viewAtom, () => ({ mode: 'list' }))
  const opened = await $.ui.open({ id: SETTINGS_PANE, title: SETTINGS_TITLE, focus: true, closeOnEscape: true }).catch(() => undefined)
  const isPlaced = opened?.isPlaced === true
  // An open that waits undrawn would pop up later on its own: settings draw in the main pane now instead.
  if (!isPlaced) await $.ui.close({ id: SETTINGS_PANE }).catch(() => undefined)
  await update($, settingsInlineAtom, () => !isPlaced)
  if ((await read($, settingsSectionAtom)) === 'delegation') void refreshSourceModels($).catch(() => undefined)
  void checkHarnessVersions($).catch(() => undefined)
  void findCodex($).catch(() => undefined)
}

/** Done: back to the deck, closing the settings pane when they have one. */
const closeSettings = async ($: $T) => {
  const isInline = await read($, settingsInlineAtom)
  await update($, viewAtom, () => ({ mode: 'cards' }))
  await update($, modelPickerAtom, () => ({}))
  await update($, settingsInlineAtom, () => false)
  if (!isInline) await $.ui.close({ id: SETTINGS_PANE }).catch(() => undefined)
}

/** Which providers this session used, and which have a reading to show: Codex only while its built-in mode is on. */
const meterReadings = (list: readonly AgentCard[], hs: readonly Harness[], lim: Limits, isCodexOn: boolean) => {
  const used = new Set<MeterProvider>(['claude'])
  for (const c of list) {
    const h = hs.find(x => x.id === c.harness)
    if (c.provider === 'codex') used.add('codex')
    if (h && (h.preset === 'copilot' || h.parser === 'copilot') && !isByokHarness(h)) used.add('copilot')
    if (h?.parser === 'antigravity') used.add('antigravity')
  }
  const hasReading: Record<MeterProvider, boolean> = {
    claude: lim.claude.length > 0,
    codex: isCodexOn && lim.codex.length > 0,
    copilot: (lim.copilot ?? []).length > 0,
    antigravity: (lim.antigravity ?? []).length > 0,
  }
  return { used, hasReading }
}

const SETTINGS_TABS: readonly { value: SettingsSection; label: string }[] = [
  { value: 'harnesses', label: 'Harnesses' },
  { value: 'delegation', label: 'Delegation' },
  { value: 'meters', label: 'Usage meters' },
]

/** What each Antigravity view shows, under its picker in Usage meters. */
const AGY_VIEW_NOTES: Record<AgyView, string> = {
  basic: "Gemini's 5-hour and weekly limits.",
  gemini: "Gemini's limits and Gemini 4 Argon's.",
  all: 'Every Antigravity limit, Claude & GPT too.',
}

/** What the cost-or-intelligence slider draws from. */
const prioritySliderProps = (d: Delegation) => ({ priority: d.priority, names: PRIORITIES.map(p => PRIORITY_NAMES[p]), isOn: d.isOn })

/** A settings card: a quiet round border around one thing. */
const CARD = { flexDirection: 'column', borderStyle: 'round', borderColor: 'subtle', paddingX: 1 } as const

/**
 * Draws settings: a header with Done, a tab per section, and the section; or the form that adds or
 * edits a harness. `isInline`: drawn in the main pane, because a second pane could not open.
 */
const renderSettings = async ($: $T, e: RenderInput<'Pane'>, isInline: boolean): Promise<RenderElement> => {
  const ui = $.ui.resolve(e)
  const { Box, Text, Button } = ui
  // Mobile draws no Select or Input yet: it keeps the buttons.
  const Select = e.surface !== 'mobile' && 'Select' in ui ? ui.Select : undefined
  const Input = e.surface !== 'mobile' && 'Input' in ui ? ui.Input : undefined
  // Sliders draw in the terminal and the desktop app only; elsewhere step buttons stand in.
  const Client = (e.surface === 'terminal' || e.surface === 'desktop') && 'Client' in ui ? ui.Client : undefined
  // Never `agents`, `limits` or `tick` here: they change while agents work, and each redraw closes an open dropdown.
  const hasReading = await read($, limitReadingsAtom)
  const view = await read($, viewAtom)
  const rawSection = await read($, settingsSectionAtom)
  // An old settingsSection: 'codex' left in session state falls back to Harnesses.
  const section: SettingsSection = rawSection === 'delegation' || rawSection === 'meters' ? rawSection : 'harnesses'
  const hs = await read($, harnessesAtom)
  const found = await read($, foundAtom)
  const codexBin = await read($, codexBinAtom)
  const harnessVersions = await read($, harnessVersionsAtom)
  const harnessUpdates = await read($, harnessUpdatesAtom)
  const isCodexOn = await read($, codexAtom)
  const meters = await read($, metersAtom)
  // Read by the Delegation tab alone, so the others don't redraw for them.
  const isDelegation = section === 'delegation'
  const delegationState = isDelegation ? await read($, delegationAtom) : DEFAULT_DELEGATION
  const ratingsState = isDelegation ? await read($, ratingsAtom) : { hasKey: false }
  const states = isDelegation ? await read($, limitStatesAtom) : {}
  const delegationUi = isDelegation ? await read($, delegationUiAtom) : {}
  const usageState = section === 'meters' ? await read($, usageRecordAtom) : { isOn: true }
  const now = await $.clock.now()
  const modelPicker = await read($, modelPickerAtom)
  const cols = Math.max(24, e.props.bodyColumns || e.viewport?.columns || 60)
  // A field's least width: it wraps to the next line below that, and never asks for more than a card holds.
  const fieldMin = (n: number) => Math.max(8, Math.min(n, cols - 6))

  const setView = (v: HarnessView) => update($, viewAtom, () => v)
  const showSection = async (s: SettingsSection) => {
    await update($, settingsSectionAtom, () => s)
    if (s === 'delegation') void refreshSourceModels($).catch(() => undefined)
    await setView({ mode: 'list' })
  }
  const backToHarnesses = () => showSection('harnesses')
  /** Re-checks installed and latest CLI versions for enabled harnesses and built-in Codex (for a "Check versions" button). */
  const refreshVersions = () => void refreshHarnessVersions($).catch(() => undefined)

  /** A section's title, a short line on what it is for, and a control at the right of the title. */
  const sectionHead = (title: string, help: string, right?: RenderElement | false) => (
    <Box flexDirection="column">
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
        <Text bold>{title}</Text>
        {right}
      </Box>
      <Text dimColor wrap="wrap">
        {help}
      </Text>
    </Box>
  )

  /** A labelled field: the label above its control, a dim note under it. */
  const fieldBox = (key: string, label: string, minWidth: number, control: RenderElement | false | undefined, note?: string) => (
    <Box key={key} flexDirection="column" flexGrow={1} flexShrink={1} minWidth={fieldMin(minWidth)}>
      <Text dimColor>{label}</Text>
      {control}
      {note && (
        <Text dimColor wrap="truncate-end">
          {note}
        </Text>
      )}
    </Box>
  )

  const frame = (body: RenderElement, hasTabs: boolean) => (
    <Box flexDirection="column" gap={1}>
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
        <Text bold>Settings</Text>
        <Button key="h-done" label="Done" onPress={() => void closeSettings($)} />
      </Box>
      {hasTabs && (
        <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={0}>
          {SETTINGS_TABS.map(t => (
            <Button
              key={`s-tab-${t.value}`}
              label={t.label}
              variant={t.value === section ? 'primary' : undefined}
              dimColor={t.value !== section}
              onPress={() => void showSection(t.value)}
            />
          ))}
        </Box>
      )}
      {body}
    </Box>
  )

  // ---- harnesses: the list, and the form that adds or edits one ----

  const patchDraft = (fn: (d: Harness) => Harness) =>
    update($, viewAtom, cur => (cur.mode === 'edit' ? { ...cur, draft: fn(cur.draft), error: undefined } : cur))
  const showArgs = (words: string[]) => words.map(w => (/\s/.test(w) || !w ? `"${w}"` : w)).join(' ')

  /**
   * One harness card, the same for Codex and the rest: the name in its colour (a dim tag beside it),
   * then the CLI's version and the model, then a note when a newer version is out.
   */
  const rowBody = (o: { title: string; color: string; tag?: string; details: string; updateNote?: string; warning?: string }) => (
    <Box flexDirection="column" flexShrink={1} minWidth={0}>
      <Text wrap="truncate-end">
        <Text bold color={o.color}>
          ● {o.title}
        </Text>
        {o.tag && <Text dimColor> {o.tag}</Text>}
      </Text>
      {o.details && (
        <Text dimColor wrap="truncate-end">
          {o.details}
        </Text>
      )}
      {o.updateNote && (
        <Text color="warning" wrap="wrap">
          {o.updateNote}
        </Text>
      )}
      {o.warning && <Text color="warning">{o.warning}</Text>}
    </Box>
  )

  /**
   * The update line under a card, the same for Codex and the rest (`id`: harness id or 'codex').
   * A newer version with a command we can run: "<latest> is out" and Update. Update shows the exact
   * command with Confirm and Cancel; Confirm runs it (Updating…, then Checking the version…).
   * A failure stays, with Retry and Dismiss. A manual install keeps its note in rowBody, with no button.
   */
  const updateArea = (o: { id: string; keyFor: (part?: string) => string; action: HarnessUpdateAction | undefined; latest?: string }) => {
    const entry = harnessUpdates[o.id]
    const runnable = o.action && o.action.kind !== 'manual' ? o.action : undefined
    const buttons = (children: RenderElement[]) => (
      <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={0}>
        {children}
      </Box>
    )
    if (!entry) {
      if (!runnable || !o.latest) return undefined
      return (
        <Box flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1} rowGap={0}>
          <Text color="warning">{o.latest} is out</Text>
          <Button key={o.keyFor()} label="Update" onPress={() => void askHarnessUpdate($, o.id)} />
        </Box>
      )
    }
    if (entry.phase === 'updating') return <Text color="warning">Updating…</Text>
    if (entry.phase === 'checking') return <Text color="warning">Checking the version…</Text>
    if (entry.phase === 'confirm') {
      return (
        <Box flexDirection="column">
          <Text dimColor wrap="wrap">
            {entry.target ? `Update to ${entry.target}: this runs on your computer` : 'This runs on your computer'}
          </Text>
          <Text mono wrap="wrap">
            {entry.display}
          </Text>
          {buttons([
            <Button key={o.keyFor('confirm')} label="Confirm" variant="primary" onPress={() => void confirmHarnessUpdate($, o.id)} />,
            <Button key={o.keyFor('cancel')} label="Cancel" onPress={() => void cancelHarnessUpdate($, o.id)} />,
          ])}
        </Box>
      )
    }
    return (
      <Box flexDirection="column">
        <Text color="warning" wrap="wrap">
          Update failed: {entry.error || 'no reason given.'}
        </Text>
        {buttons([
          ...(runnable ? [<Button key={o.keyFor('retry')} label="Retry" onPress={() => void confirmHarnessUpdate($, o.id)} />] : []),
          <Button key={o.keyFor('dismiss')} label="Dismiss" dimColor onPress={() => void cancelHarnessUpdate($, o.id)} />,
        ])}
      </Box>
    )
  }

  const harnessRow = (hr: Harness) => {
    const { title, product } = harnessTitle(hr)
    const idHint = harnessIdHint(hr)
    const v = harnessVersions.results[hr.id]
    const version = cliVersionLabel(hr.command, v?.version, hr.isEnabled && harnessVersions.isChecking)
    const action = hr.isEnabled ? harnessUpdateAction(hr, v) : undefined
    const keyFor = (part?: string) => (part ? `h-update-${part}-${hr.id}` : `h-update-${hr.id}`)
    return (
      <Box key={`h-${hr.id}`} {...CARD}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
          {rowBody({
            title,
            color: hr.color,
            tag: [product, idHint && `(id ${idHint})`].filter(Boolean).join(' '),
            details: [version, hr.model ?? '', hr.provider ? `API ${hr.provider.baseUrl}` : '', hr.isEnabled ? '' : 'off'].filter(Boolean).join(' · '),
            updateNote: action?.kind === 'manual' && !harnessUpdates[hr.id] ? action.note : undefined,
            warning: found[hr.id] === false ? `${hr.command} is not on PATH` : undefined,
          })}
          <Box flexDirection="row" gap={1} flexShrink={0}>
            <Button
              key={`h-toggle-${hr.id}`}
              label={hr.isEnabled ? 'On' : 'Off'}
              variant={hr.isEnabled ? 'primary' : undefined}
              onPress={() => void saveHarnesses($, hs.map(x => (x.id === hr.id ? { ...x, isEnabled: !x.isEnabled } : x)))}
            />
            {Input && <Button key={`h-edit-${hr.id}`} label="Edit" onPress={() => void openEdit({ ...hr }, hr.id)} />}
          </Box>
        </Box>
        {updateArea({ id: hr.id, keyFor, action, latest: v?.latest })}
      </Box>
    )
  }

  const codexAction = codexUpdateAction(codexBin.chosen, codexBin.latest)
  const codexRow = (
    <Box key="h-codex" {...CARD}>
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
        {rowBody({
          title: productName({ preset: 'codex-builtin' }),
          color: CODEX_ACCENT,
          tag: 'built in',
          details: [cliVersionLabel('codex', codexBin.chosen?.version, codexBin.isChecking), codexDefaults.model ?? '', isCodexOn ? '' : 'off']
            .filter(Boolean)
            .join(' · '),
          updateNote: codexAction?.kind === 'manual' && !harnessUpdates.codex ? codexAction.note : undefined,
          warning: found.codex === false ? 'codex is not on PATH' : undefined,
        })}
        <Box flexDirection="row" gap={1} flexShrink={0}>
          <Button
            key="cx-toggle"
            label={isCodexOn ? 'On' : 'Off'}
            variant={isCodexOn ? 'primary' : undefined}
            onPress={() => void setCodexEnabled($, !isCodexOn)}
          />
          <Button key="cx-edit" label="Edit" onPress={() => void setView({ mode: 'codex' })} />
        </Box>
      </Box>
      {updateArea({
        id: 'codex',
        keyFor: part => (part ? `cx-card-update-${part}` : 'cx-card-update'),
        action: codexAction,
        latest: codexBin.latest,
      })}
    </Box>
  )

  const isCheckingVersions = !!(harnessVersions.isChecking || codexBin.isChecking)
  const checkVersionsButton = (
    <Button
      key="h-check-versions"
      label={isCheckingVersions ? 'Checking…' : 'Check versions'}
      dimColor
      onPress={() => {
        if (!isCheckingVersions) refreshVersions()
      }}
    />
  )

  const harnessesSection = () => (
    <Box flexDirection="column" gap={1}>
      {sectionHead('Harnesses', 'Coding agents Claude can start in the background with agent_run. Each run gets a live card in the deck.', checkVersionsButton)}
      {codexRow}
      {hs.map(harnessRow)}
      {hs.length === 0 && <Text dimColor>No other harness yet.</Text>}
      {Select && Input ? (
        <Box flexDirection="column">
          <Select
            key="h-add"
            label="Add a harness"
            options={[{ value: '', label: 'Choose a preset…' }, ...PRESETS.map(p => ({ value: p.id, label: p.name }))]}
            value=""
            onSelect={v => {
              const p = PRESETS.find(x => x.id === v)
              if (p) void openEdit(fromPreset(p, hs.map(h => h.id)))
            }}
          />
          <Text dimColor wrap="wrap">
            Edit a harness to pick its model from the ones it reports. Copilot and Claude Code can also run on your own API
            key (BYOK): Edit → Model API, or add the Copilot (own API) preset.
          </Text>
        </Box>
      ) : (
        <Text dimColor wrap="wrap">
          Adding and editing harnesses needs the desktop app or the terminal.
        </Text>
      )}
    </Box>
  )

  const field = (key: string, label: string, value: string, set: (d: Harness, v: string) => Harness) =>
    Input && (
      <Input
        key={key}
        label={label}
        value={value}
        submitLabel="keep"
        onInput={v => void patchDraft(d => set(d, v))}
        onSubmit={v => void patchDraft(d => set(d, v))}
      />
    )

  /** Where the CLI sends its model calls: its own service, or an API set here (BYOK). */
  const providerSection = (d: Harness) => {
    const types = providerTypesFor(d.parser)
    if (!types.length || !Select) return undefined
    const p = d.provider
    const setP = (x: Harness, patch: Partial<HarnessProvider>): Harness => ({
      ...x,
      provider: { type: x.provider?.type ?? types[0]!, baseUrl: x.provider?.baseUrl ?? '', ...x.provider, ...patch },
      // Another endpoint serves other models.
      models: 'baseUrl' in patch || 'type' in patch ? undefined : x.models,
    })
    return (
      <Box key="h-provider" flexDirection="column" gap={1}>
        <Select
          key="h-provider-type"
          label="Model API"
          options={[{ value: '', label: "The CLI's own service" }, ...PROVIDER_TYPES.filter(t => types.includes(t.value))]}
          value={p?.type ?? ''}
          onSelect={s =>
            void patchDraft(x => (s ? setP(x, { type: s as HarnessProvider['type'] }) : { ...x, provider: undefined, models: undefined }))
          }
        />
        {p && field('h-provider-url', 'API base URL', p.baseUrl, (x, s) => setP(x, { baseUrl: s }))}
        {p && field('h-provider-key', 'API key', p.apiKey ?? '', (x, s) => setP(x, { apiKey: s }))}
        {p && p.type !== 'anthropic' && d.parser === 'copilot' && (
          <Select
            key="h-provider-wire"
            label="Wire format"
            options={[
              { value: 'completions', label: 'Chat Completions' },
              { value: 'responses', label: 'Responses (GPT-5 series)' },
            ]}
            value={p.wireApi ?? 'completions'}
            onSelect={s => void patchDraft(x => setP(x, { wireApi: s as HarnessProvider['wireApi'] }))}
          />
        )}
        {p && d.parser === 'copilot' && (
          <Box flexDirection="column" gap={1}>
            {p.type === 'anthropic' && <Text dimColor wrap="wrap">Use the API root or its /v1 URL; Copilot adds /v1 to requests.</Text>}
            {field('h-provider-model-id', 'Base model id (optional)', p.modelId ?? '', (x, s) => setP(x, { modelId: s }))}
            {field('h-provider-wire-model', 'Deployment / wire model (optional)', p.wireModel ?? '', (x, s) => setP(x, { wireModel: s }))}
            {p.type !== 'anthropic' && p.wireApi === 'responses' && (
              <Select
                key="h-provider-transport"
                label="Responses transport"
                options={[{ value: 'http', label: 'HTTP' }, { value: 'websockets', label: 'WebSockets' }]}
                value={p.transport ?? 'http'}
                onSelect={s => void patchDraft(x => setP(x, { transport: s as HarnessProvider['transport'] }))}
              />
            )}
            <Text dimColor wrap="wrap">Leave these empty to use the selected model for both. For Azure or a fine-tune, give a known base model and the deployment name your API expects.</Text>
          </Box>
        )}
        {p && (
          <Text dimColor wrap="wrap">
            {`The key is kept in agent-deck's settings as plain text and handed to the CLI as ${
              d.parser === 'copilot' ? 'COPILOT_PROVIDER_API_KEY' : 'ANTHROPIC_API_KEY'
            }; it is not written into run files.`}
          </Text>
        )}
      </Box>
    )
  }

  /** Asks the harness for its models; a fixed list fills in at once. */
  const loadModels = async (d: Harness) => {
    const how = modelQuery(d)
    if (!how) return
    // An answer that comes back after the form moved on to another harness or endpoint is dropped.
    const isSame = (x: Harness) => x.parser === d.parser && x.command === d.command && x.provider?.baseUrl === d.provider?.baseUrl
    const patchEdit = (fn: (cur: Extract<HarnessView, { mode: 'edit' }>) => HarnessView) =>
      update($, viewAtom, cur => (cur.mode === 'edit' && isSame(cur.draft) ? fn(cur) : cur))
    if ('models' in how) return patchEdit(cur => ({ ...cur, modelsState: undefined, draft: { ...cur.draft, models: how.models } }))
    await patchEdit(cur => ({ ...cur, modelsState: 'loading' }))
    const r = await queryModels($, how.query, d)
    await patchEdit(cur =>
      'error' in r
        ? { ...cur, modelsState: { error: r.error } }
        : { ...cur, modelsState: undefined, draft: { ...cur.draft, models: r.models } },
    )
  }

  /** Opens the edit form, asking for the harness's models right away when it has none yet. */
  const openEdit = async (draft: Harness, originalId?: string) => {
    await update($, modelPickerAtom, cur => {
      if (!('h' in cur)) return cur
      const { h: _h, ...rest } = cur
      return rest
    })
    await setView({ mode: 'edit', draft, originalId })
    if (!draft.models?.length) await loadModels(draft)
  }

  const OTHER_MODEL = '__other__'

  /**
   * Shared model picker used by both the harness edit view and the Delegation tab.
   * Under 64 models it draws one Select; above it, draws a Search models input and
   * prefix/run group Selects so every model is reachable within 64 options per Select.
   */
  const modelPickerControl = (opts: {
    pickerId: string
    selectKey: string
    models: readonly HarnessModel[]
    selected: string | undefined
    defaultLabel: string
    isTyping: boolean
    hasOther: boolean
    showLabels: boolean
    labelOf?: (model: HarnessModel, prefix: string) => string
    right?: RenderElement | false
    onSelectModel: (value: string) => void
    customInput?: RenderElement | false
  }) => {
    if (!Select) return undefined
    const saved = modelPicker[opts.pickerId] ?? {}
    const filter = saved.filter ?? ''
    const state = pickerLevels(opts.models, {
      selected: opts.selected,
      group: saved.group,
      filter,
      defaultLabel: opts.defaultLabel,
      hasOther: opts.hasOther,
      otherValue: OTHER_MODEL,
      isTyping: opts.isTyping,
      labelOf: opts.labelOf,
    })
    const setFilter = (text: string) =>
      void update($, modelPickerAtom, cur => ({ ...cur, [opts.pickerId]: { ...cur[opts.pickerId], filter: text, group: undefined } }))
    const setGroup = (depth: number, value: string) =>
      void update($, modelPickerAtom, cur => ({
        ...cur,
        [opts.pickerId]: { ...cur[opts.pickerId], group: [...state.group.slice(0, depth), value] },
      }))
    const groupLevels = state.levels.filter((l): l is Extract<PickerLevel, { kind: 'group' }> => l.kind === 'group')
    const modelLevel = state.levels.find((l): l is Extract<PickerLevel, { kind: 'model' }> => l.kind === 'model')!
    const isMulti = state.showSearch || groupLevels.length > 0
    const modelSelect = (
      <Select
        key={opts.selectKey}
        label={opts.showLabels || isMulti ? modelLevel.label : undefined}
        options={modelLevel.options}
        value={modelLevel.value}
        onSelect={v => {
          if (v && v !== OTHER_MODEL) {
            void update($, modelPickerAtom, cur =>
              cur[opts.pickerId]?.group ? { ...cur, [opts.pickerId]: { ...cur[opts.pickerId], group: undefined } } : cur,
            )
          }
          opts.onSelectModel(v)
        }}
      />
    )
    return (
      <Box flexDirection="column" gap={opts.showLabels ? 1 : 0}>
        {state.showSearch && Input && (
          <Input
            key={`${opts.selectKey}-search`}
            label="Search models"
            placeholder="id or name"
            value={filter}
            submitLabel="filter"
            onInput={setFilter}
            onSubmit={setFilter}
          />
        )}
        {state.narrowHint && (
          <Text dimColor wrap="wrap">
            {state.narrowHint}
          </Text>
        )}
        {filter.trim() && state.matchCount === 0 && (
          <Text dimColor wrap="wrap">
            {opts.hasOther ? 'No matching models · pick Other… to type any id' : 'No matching models'}
          </Text>
        )}
        {groupLevels.map(g => (
          <Select
            key={`${opts.selectKey}-g-${g.depth}`}
            label={g.label}
            options={g.options}
            value={g.value}
            onSelect={v => setGroup(g.depth, v)}
          />
        ))}
        <Box flexDirection="row" columnGap={1} alignItems="center" flexWrap={opts.showLabels ? 'wrap' : undefined}>
          {opts.showLabels ? (
            modelSelect
          ) : (
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              {modelSelect}
            </Box>
          )}
          {opts.right}
        </Box>
        {opts.isTyping && opts.customInput}
      </Box>
    )
  }

  /**
   * The model, as one control: a dropdown (or grouped dropdowns + search for large lists) of what
   * the harness reports (its default first, Other… last), or a text field where it reports nothing.
   */
  const modelSection = (v: Extract<HarnessView, { mode: 'edit' }>) => {
    const d = v.draft
    const how = modelQuery(d)
    const known: HarnessModel[] = d.models ?? []
    const st = v.modelsState
    const isLoading = st === 'loading'
    const isCustom = !!d.model && !known.some(m => m.id === d.model)
    const typed = (label: string) => field('h-model', label, d.model ?? '', (x, s) => ({ ...x, model: s }))
    const refresh = (label: string) => (
      <Button key="h-models-list" label={label} onPress={() => void loadModels(d)} />
    )
    if (known.length && Select) {
      const isTyping = v.isTypingModel || isCustom
      return (
        <Box key="h-models" flexDirection="column" gap={1}>
          {modelPickerControl({
            pickerId: 'h',
            selectKey: 'h-model-pick',
            models: known,
            selected: d.model,
            defaultLabel: "Default (the CLI's choice)",
            isTyping,
            hasOther: true,
            showLabels: true,
            right: isLoading ? <Text dimColor>refreshing…</Text> : refresh('↻'),
            onSelectModel: s =>
              void update($, viewAtom, cur =>
                cur.mode !== 'edit'
                  ? cur
                  : s === OTHER_MODEL
                    ? { ...cur, isTypingModel: true }
                    : { ...cur, isTypingModel: false, error: undefined, draft: { ...cur.draft, model: s || undefined, autoTier: s === 'auto' || !s ? cur.draft.autoTier : undefined } },
              ),
            customInput: typed('Model id'),
          })}
          {st && st !== 'loading' && (
            <Text color="error" wrap="wrap">
              {`Could not refresh the models: ${st.error}`}
            </Text>
          )}
        </Box>
      )
    }
    return (
      <Box key="h-models" flexDirection="column" gap={1}>
        {isLoading ? (
          <Text>
            Model <Text dimColor>· asking {d.provider?.baseUrl ? 'the API' : d.command || 'the CLI'} which models it has…</Text>
          </Text>
        ) : (
          typed('Model')
        )}
        {!how && <Text dimColor wrap="wrap">This CLI can't list its models: type the id it takes, or leave it empty for its default.</Text>}
        {how && st && st !== 'loading' && (
          <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
            <Text color="error" wrap="wrap">
              {`Could not list models: ${st.error}`}
            </Text>
            {refresh('Try again')}
          </Box>
        )}
        {how && !st && refresh('List models')}
      </Box>
    )
  }

  const editView = (v: Extract<HarnessView, { mode: 'edit' }>) => {
    const d = v.draft
    const preset = PRESETS.find(p => p.id === d.preset)
    const others = hs.filter(h => h.id !== v.originalId)
    const save = async () => {
      const clean: Harness = {
        ...d,
        id: d.id.trim(),
        name: d.name.trim(),
        command: d.command.trim(),
        args: d.args.trim(),
        color: d.color.trim() || '#14B8A6',
        model: d.model?.trim() || undefined,
        autoTier: d.parser === 'copilot' && !d.provider ? d.autoTier?.trim() || undefined : undefined,
        maxAiCredits: d.parser === 'copilot' ? d.maxAiCredits : undefined,
        provider: d.provider && {
          type: d.provider.type,
          baseUrl: d.provider.baseUrl.trim().replace(/\/+$/, ''),
          apiKey: d.provider.apiKey?.trim() || undefined,
          wireApi: d.provider.type !== 'anthropic' && d.parser === 'copilot' ? d.provider.wireApi : undefined,
          transport: d.provider.type !== 'anthropic' && d.parser === 'copilot' && d.provider.wireApi === 'responses' ? d.provider.transport : undefined,
          modelId: d.parser === 'copilot' ? d.provider.modelId?.trim() || undefined : undefined,
          wireModel: d.parser === 'copilot' ? d.provider.wireModel?.trim() || undefined : undefined,
        },
      }
      const error = harnessError(clean, others)
      if (error) return setView({ ...v, error })
      await saveHarnesses($, v.originalId ? hs.map(h => (h.id === v.originalId ? clean : h)) : [...hs, clean])
      return backToHarnesses()
    }
    return (
      <Box flexDirection="column" gap={1}>
        <Text bold>
          {v.originalId ? 'Edit' : 'Add'} <Text color={d.color}>● {d.name || 'harness'}</Text>
        </Text>
        {preset && (
          <Text dimColor wrap="wrap">
            {preset.note}
          </Text>
        )}
        {field('h-name', 'Name', d.name, (x, s) => ({
          ...x,
          name: s,
          // A new harness's id follows its name until the id is edited.
          id: !v.originalId && (x.id === slugId(x.name) || !x.id) ? slugId(s) : x.id,
        }))}
        {field('h-id', 'Id', d.id, (x, s) => ({ ...x, id: s }))}
        {field('h-command', 'Command', d.command, (x, s) => ({ ...x, command: s }))}
        {field('h-args', 'Arguments', d.args, (x, s) => ({ ...x, args: s }))}
        {Select && (
          <Select
            key="h-parser"
            label="Output"
            options={PARSERS}
            value={d.parser}
            onSelect={s => void patchDraft(x => ({ ...x, parser: s as HarnessParser, models: undefined }))}
          />
        )}
        {providerSection(d)}
        {modelSection(v)}
        {d.parser === 'copilot' && (
          <Box key="h-copilot" flexDirection="column" gap={1}>
            {!d.provider && Select && (
              <Select
                key="h-auto-tier"
                label="Auto routing profile"
                options={[
                  { value: '', label: "CLI's default" },
                  { value: 'efficiency', label: 'Efficiency' },
                  { value: 'balance', label: 'Balance' },
                  { value: 'intelligence', label: 'Intelligence' },
                  { value: 'hydrafusion', label: 'Copilot Fusion Standard (preview)' },
                  { value: 'hydrafusion-max', label: 'Copilot Fusion Max (preview)' },
                  ...(d.autoTier && !['efficiency', 'balance', 'intelligence', 'hydrafusion', 'hydrafusion-max'].includes(d.autoTier) ? [{ value: d.autoTier, label: d.autoTier }] : []),
                ]}
                value={d.autoTier ?? ''}
                onSelect={s => void patchDraft(x => ({ ...x, autoTier: s || undefined, model: s ? 'auto' : x.model }))}
              />
            )}
            {field('h-max-credits', 'AI credit limit (optional, minimum 30)', d.maxAiCredits === undefined ? '' : String(d.maxAiCredits), (x, s) => ({ ...x, maxAiCredits: s.trim() ? Number(s) : undefined }))}
            <Text dimColor wrap="wrap">Fusion availability depends on your CLI and account. Limits include subagents and may be exceeded by the final response; BYOK provider charges are separate.</Text>
          </Box>
        )}
        {field('h-color', 'Color', d.color, (x, s) => ({ ...x, color: s }))}
        <Text dimColor wrap="wrap">
          {'{prompt} {model} {session} {cwd} are filled in; a flag whose value is empty is left out.'}
        </Text>
        <Text dimColor wrap="wrap">
          runs: <Text>{copilotOptionsError(d) ?? `${d.command} ${showArgs(harnessArgs(d, { prompt: '<task>', usageFile: '<run usage file>' }))}`}</Text>
          {d.provider?.baseUrl.trim() ? ` against ${d.provider.baseUrl.trim()}` : ''}
        </Text>
        {v.error && (
          <Text color="error" wrap="wrap">
            {v.error}
          </Text>
        )}
        <Box flexDirection="row" gap={1} flexWrap="wrap">
          <Button key="h-save" label="Save" variant="primary" onPress={() => void save()} />
          <Button key="h-cancel" label="Cancel" onPress={() => void backToHarnesses()} />
          {v.originalId && (
            <Button
              key="h-delete"
              label="Delete"
              onPress={() => {
                void saveHarnesses($, hs.filter(h => h.id !== v.originalId)).then(() => backToHarnesses())
              }}
            />
          )}
        </Box>
      </Box>
    )
  }

  // ---- delegation: the switch, how Claude chooses, a card per source, rules, scores. Finer settings open on demand. ----

  const PRIORITY_HELP: Record<Priority, string> = {
    1: 'The cheapest model likely to manage, at low or medium effort. No second opinions.',
    2: 'Cheap models first, mid-range ones for real coding, at medium effort.',
    3: 'The model matched to the difficulty. Risky changes get a second opinion.',
    4: 'Strong models by default, and a second opinion on important work.',
    5: 'The strongest suitable model, and a second opinion on costly decisions.',
  }

  const delegationSection = () => {
    const d = delegationState
    const ctx: Ctx = { delegation: d, harnesses: hs, isCodexOn, codexModels: codexBin.chosen?.models ?? [], codexDefault: codexDefaults.model, rows: ratingRows(ratingsState) }
    const cat = catalogue(ctx)
    const sources = sourcesOf(ctx)
    const hasRatings = ctx.rows.length > 0
    const set = (change: (cur: Delegation) => Delegation) => void changeDelegation($, change)
    const setUi = (change: (u: DelegationUi) => DelegationUi) => void update($, delegationUiAtom, change)

    /** A row of step buttons, the current one highlighted. */
    const steps = <T extends string | number>(prefix: string, values: readonly T[], current: T | undefined, label: (v: T) => string, press: (v: T) => void) => (
      <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
        {values.map(v => (
          <Button key={`${prefix}-${v}`} label={label(v)} variant={v === current ? 'primary' : undefined} onPress={() => press(v)} />
        ))}
      </Box>
    )

    // ---- how Claude chooses: the slider, when a plan is low, the highest effort ----

    const chooseCard = () => {
      const own = sources.filter(s => d.maxEffortFor?.[s.id] && d.maxEffortFor[s.id] !== d.maxEffort)
      return (
        <Box key="d-priority" {...CARD} rowGap="sm">
          {Client ? (
            <Text bold>Cost or intelligence</Text>
          ) : (
            <Text wrap="wrap">
              <Text bold>Cost or intelligence: </Text>
              <Text bold color={d.isOn ? 'success' : undefined}>
                {PRIORITY_NAMES[d.priority]}
              </Text>
            </Text>
          )}
          {Client ? (
            <Box flexDirection="row">
              <Client
                key="d-priority-slider"
                module="./priority-slider.tsx"
                width={Math.min(20, cols - 4)}
                height={priorityLayout(cols - 4).hasEnds ? 2 : 1}
                flexGrow={1}
                props={prioritySliderProps(d)}
              />
            </Box>
          ) : (
            steps('d-priority', PRIORITIES, d.priority, v => `${v}`, v => set(c => ({ ...c, priority: v })))
          )}
          <Text key="d-priority-help" dimColor wrap="wrap">
            {`${Client ? '' : '1 is lowest cost, 5 most intelligent. '}${PRIORITY_HELP[d.priority]}`}
          </Text>
          <Box flexDirection="row" flexWrap="wrap" columnGap={2} marginTop={1}>
            {fieldBox('d-f-low', 'A plan counts as low at', 24, steps('d-low', LOW_AT_OPTIONS, d.lowAt, v => `${v}%`, v => set(c => ({ ...c, lowAt: v }))))}
            {fieldBox(
              'd-f-effort',
              'Highest effort',
              18,
              Select ? (
                <Select
                  key="d-effort"
                  options={EFFORTS.map(l => ({ value: l, label: effortLabel(l) }))}
                  value={d.maxEffort}
                  onSelect={v => set(c => ({ ...c, maxEffort: v as Effort }))}
                />
              ) : (
                steps('d-effort', EFFORTS, d.maxEffort, effortLabel, v => set(c => ({ ...c, maxEffort: v })))
              ),
            )}
          </Box>
          {own.length > 0 && <Text wrap="wrap">{`Highest effort for ${own.map(s => `${s.title}: ${effortLabel(d.maxEffortFor![s.id]!).toLowerCase()}`).join(', ')}.`}</Text>}
          <Text dimColor wrap="wrap">
            When a plan is low, Claude moves work to a similar model on another plan. It goes above the highest effort only when you ask for
            more in chat.
          </Text>
        </Box>
      )
    }

    // ---- a source: its models, and behind Options its billing and own highest effort ----

    /** A source's own highest effort: a picker, or a button that steps through the levels. */
    const sourceEffort = (s: Source) => {
      const levels = EFFORTS.filter(l => sourceEfforts(s.id, hs).includes(l))
      if (!levels.length) return null
      const own = d.maxEffortFor?.[s.id]
      const save = (v: string) =>
        set(c => {
          const { [s.id]: _old, ...rest } = c.maxEffortFor ?? {}
          return { ...c, maxEffortFor: v ? { ...rest, [s.id]: v as Effort } : rest }
        })
      const same = `Same as above (${effortLabel(d.maxEffort).toLowerCase()})`
      return Select ? (
        <Select key={`d-effort-for-${s.id}`} label="Highest effort" options={[{ value: '', label: same }, ...levels.map(l => ({ value: l, label: effortLabel(l) }))]} value={own ?? ''} onSelect={save} />
      ) : (
        <Box flexDirection="column">
          <Text dimColor>Highest effort (press to step through)</Text>
          <Box flexDirection="row">
            <Button key={`d-effort-for-${s.id}`} label={own ? effortLabel(own) : same} onPress={() => save(own ? (levels[levels.indexOf(own) + 1] ?? '') : levels[0]!)} />
          </Box>
        </Box>
      )
    }

    /** How a source is paid for, in a few words. */
    const billingWords = (s: Source, mine: readonly Entry[]): string => {
      const own = d.billing?.[s.id]
      if (own) return own === 'plan' ? 'plan' : 'pay per use'
      const kinds = new Set(mine.map(e => e.billing))
      if (kinds.size > 1) return 'plan and pay per use'
      const [only] = kinds.size ? kinds : [billingOf(d, s.id, s.defaultModel || undefined, hs)]
      return only === 'plan' ? 'plan' : only === 'api' ? 'pay per use' : 'billing not known'
    }

    const billingRow = (s: Source, mine: readonly Entry[]) => {
      const own = d.billing?.[s.id]
      const save = (b: 'plan' | 'api') =>
        set(c => {
          const { [s.id]: old, ...rest } = c.billing ?? {}
          return { ...c, billing: old === b ? rest : { ...rest, [s.id]: b } }
        })
      return (
        <Box flexDirection="column">
          <Text dimColor>{`Billing: ${billingWords(s, mine)}${own ? ', set by you' : ''}`}</Text>
          <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
            <Button key={`d-bill-${s.id}-plan`} label="Plan" variant={own === 'plan' ? 'primary' : undefined} onPress={() => save('plan')} />
            <Button key={`d-bill-${s.id}-api`} label="Pay per use" variant={own === 'api' ? 'primary' : undefined} onPress={() => save('api')} />
          </Box>
          <Text dimColor wrap="wrap">
            {own ? 'Press it again to let agent-deck decide.' : 'Choose Plan if these models cost you nothing extra. Not known counts as pay per use.'}
          </Text>
        </Box>
      )
    }

    /** The ticked ids of a source, without the "default model" placeholder. */
    const ticked = (cur: Delegation, s: Source) => (cur.picks[s.id] ?? (s.id === 'claude' ? SUBAGENT_MODELS.map(m => m.id) : [s.defaultModel])).filter(Boolean)
    const addModel = (s: Source, id: string) => {
      const model = id.trim()
      if (model) set(c => ({ ...c, picks: { ...c.picks, [s.id]: [...new Set([...ticked(c, s), model])] } }))
    }
    const removeModels = (s: Source, ids: readonly string[]) =>
      set(c => ({ ...c, picks: { ...c.picks, [s.id]: ticked(c, s).filter(id => !ids.includes(id)) } }))

    /** "gemini-4-neon-high on Antigravity": a model as the person knows it. */
    const placed = (e: Entry) => (e.source === 'claude' ? `${e.name ?? e.model} as a Claude subagent` : `${e.model || 'the default model'} on ${sources.find(s => s.id === e.source)?.title ?? e.source}`)

    /** A row's name. Antigravity's effort variants share one: "gemini-4-neon (low, high)". */
    const modelName = (e: Entry): string => {
      if (e.source === 'claude') return e.name ?? e.model
      const efforts = e.allIds.map(effortOfId)
      if (e.allIds.length > 1 && efforts.every(Boolean)) return `${e.allIds[0]!.replace(/[-_][^-_]+$/, '')} (${efforts.map(x => effortLabel(x!).toLowerCase()).join(', ')})`
      return e.allIds.join(', ') || 'its default model'
    }


    /** Scores and price in words. The line above the cards says what they measure. */
    const scoreWords = (e: Entry): string => {
      const overall = e.efforts.length
        ? e.efforts.map(f => `${effortLabel(f.effort).toLowerCase()} ${f.int === undefined ? 'not rated' : Math.round(f.int)}${f.cost === undefined ? '' : ` ($${f.cost.toFixed(2)})`}`)
        : e.int === undefined
          ? []
          : [`overall ${Math.round(e.int)}${e.rating?.aaInt !== undefined ? ' (effort not stated)' : ''}`]
      const scores = [...overall, ...(e.coding === undefined ? [] : [`coding ${Math.round(e.coding)}${e.isCodingYours ? ' (yours)' : ''}`])]
      const price = e.priceIn !== undefined && e.priceOut !== undefined ? `${fmtPrice(e.priceIn)}/${fmtPrice(e.priceOut)}` : e.priceWord
      return [...(scores.length ? scores : hasRatings ? ['not rated'] : []), price].filter(Boolean).join(' · ')
    }

    /** What an open model shows: every stand-in, the note for Claude, the coding score and the match. */
    const modelDetails = (s: Source, e: Entry) => {
      const id = `${s.id}-${e.allIds[0]}`
      const own = d.models[e.key] ?? {}
      const save = (patch: (m: NonNullable<Delegation['models'][string]>) => Delegation['models'][string]) =>
        set(c => {
          const { [e.key]: old, ...rest } = c.models
          const next = patch(old ?? {})
          return { ...c, models: next && Object.keys(next).length ? { ...rest, [e.key]: next } : rest }
        })
      const listed = standInsFor(ctx, e, cat.entries, states, now).standIns
      const unticked = allEntries(ctx).filter(x => !cat.entries.some(c => c.source === x.source && c.allIds.some(i => x.allIds.includes(i))))
      const more = standInsFor(ctx, e, unticked, states, now).standIns
      const match = own.ratingId === null ? 'none, set by you' : e.rating ? `${e.rating.name}${own.ratingId ? ', set by you' : ''}` : 'none found'
      return (
        <Box key={`d-details-${id}`} flexDirection="column" paddingLeft={2} paddingBottom={1} rowGap={1}>
          {e.billing === 'plan' && (
            <Box flexDirection="column">
              <Text dimColor wrap="wrap">
                {listed.length ? `When its plan is low: ${listed.map(placed).join(', or ')}.` : `When its plan is low: ${hasScore(e) ? 'nothing similar among the models listed here' : 'no score to compare, so Claude judges by name and your notes'}.`}
              </Text>
              {more.length > 0 && <Text dimColor wrap="wrap">{`Also similar, if you add it: ${more.map(placed).join(', ')}.`}</Text>}
            </Box>
          )}
          {e.allIds.length > 1 && (
            <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
              {e.allIds.map(x => (
                <Button key={`d-rm-one-${s.id}-${x}`} label={`Remove ${effortOfId(x) ? effortLabel(effortOfId(x)!).toLowerCase() : x}`} dimColor onPress={() => removeModels(s, [x])} />
              ))}
            </Box>
          )}
          {Input ? (
            <Box flexDirection="column">
              <Input
                key={`d-note-${id}`}
                label="Your note for Claude"
                placeholder="for example: good at UI work"
                value={own.note ?? ''}
                submitLabel="save"
                onSubmit={v => save(({ note: _n, ...m }) => (v.trim() ? { ...m, note: v.trim() } : m))}
              />
              <Input
                key={`d-coding-${id}`}
                label="Your coding score, 0-100"
                placeholder="empty: the fetched one"
                value={own.coding === undefined ? '' : String(own.coding)}
                submitLabel="save"
                onSubmit={v => {
                  const n = Number(v.trim())
                  if (v.trim() && !(n >= 0 && n <= 100)) return $.ui.toast(`agent-deck: a coding score for ${modelName(e)} is a number from 0 to 100.`)
                  save(({ coding: _c, ...m }) => (v.trim() ? { ...m, coding: n } : m))
                }}
              />
            </Box>
          ) : (
            <Text dimColor wrap="wrap">{own.note ? `Your note: ${own.note}. To change it` : 'To add a note'}, a coding score or another match, use the desktop app or the terminal.</Text>
          )}
          <Box flexDirection="column">
            <Text wrap="wrap">
              <Text dimColor>Scores and price from: </Text>
              {match}
            </Text>
            <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
              {Select && ctx.rows.length > 0 && (
                <Button key={`d-rematch-${id}`} label={delegationUi.isMatching ? 'Done' : 'Change match'} onPress={() => setUi(u => ({ ...u, isMatching: !u.isMatching }))} />
              )}
              <Button key={`d-nomatch-${id}`} label={own.ratingId === null ? 'Match automatically' : 'No match'} onPress={() => save(({ ratingId, ...m }) => (ratingId === null ? m : { ...m, ratingId: null }))} />
            </Box>
          </Box>
          {delegationUi.isMatching &&
            ctx.rows.length > 0 &&
            modelPickerControl({
              pickerId: `m-${e.key}`,
              selectKey: `d-match-${id}`,
              models: ctx.rows.map(r => ({ id: r.id, name: r.name })),
              selected: own.ratingId ?? undefined,
              defaultLabel: 'Match automatically',
              isTyping: false,
              hasOther: false,
              showLabels: true,
              onSelectModel: v => save(({ ratingId: _r, ...m }) => (v ? { ...m, ratingId: v } : m)),
            })}
        </Box>
      )
    }

    /** Where a model's work goes when its plan is low, or now that it is; the source's own line carries the colour. */
    const standInLine = (e: Entry) => {
      const limit = limitFor(states, e.source, e.model || undefined, hs, now)
      if (e.isAbove || (!limit && e.billing !== 'plan')) return null
      const { standIns, paid } = standInsFor(ctx, e, cat.entries, states, now)
      const to = standIns[0]
        ? placed(standIns[0])
        : paid
          ? `asks you before ${placed(paid)}, which is pay per use`
          : !limit
            ? ''
            : hasScore(e)
              ? 'nothing similar is free on another plan'
              : 'no score to compare, so Claude judges by name and your notes'
      if (!to) return null
      const when = !limit ? 'If low' : limit.level === 'low' ? 'Low now' : 'Used up'
      return (
        <Text size="footnote" dimColor={!limit} wrap="wrap">
          {`${when}: ${to}`}
        </Text>
      )
    }

    const modelRow = (s: Source, e: Entry) => {
      const id = `${s.id}-${e.allIds[0]}`
      const name = modelName(e)
      const openKey = `${s.id}|${e.allIds[0]}`
      const isOpen = delegationUi.open === openKey
      const words = scoreWords(e)
      const above = e.allIds.filter(i => !e.ids.includes(i))
      return (
        <Box key={`d-model-${id}`} flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between" alignItems="flex-start" columnGap={1}>
            <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
              <Text wrap="wrap">
                <Text bold>{name}</Text>
                {words && <Text dimColor>{`  ${words}`}</Text>}
              </Text>
              {standInLine(e)}
              {above.length > 0 && (
                <Text size="footnote" color="warning" wrap="wrap">
                  {`${e.isAbove ? 'Not used' : `${above.map(i => effortLabel(effortOfId(i) ?? i)).join(', ')} not used`}: above the highest effort (${effortLabel(e.limit).toLowerCase()}).`}
                </Text>
              )}
            </Box>
            <Box flexDirection="row" columnGap={1} flexShrink={0}>
              {e.allIds[0] && (
                <Button key={`d-open-${id}`} label={`${isOpen ? 'Close' : 'Open'} ${name}`} plain onPress={() => setUi(u => ({ ...u, open: isOpen ? undefined : openKey, isMatching: undefined }))}>
                  <Text>{isOpen ? '▾' : '▸'}</Text>
                </Button>
              )}
              <Button key={`d-rm-${id}`} label={`Remove ${name}`} plain dimColor onPress={() => removeModels(s, e.allIds)}>
                <Text>×</Text>
              </Button>
            </Box>
          </Box>
          {isOpen && modelDetails(s, e)}
        </Box>
      )
    }

    const addControl = (s: Source, mine: readonly Entry[]) => {
      const taken = new Set(mine.flatMap(e => e.allIds))
      const rest = s.known.filter(m => !taken.has(m.id) && (s.id !== 'claude' || SUBAGENT_MODELS.some(x => x.id === m.id)))
      const isPicker = !!Select && !!Input
      if (!s.known.length) {
        return Input ? (
          <Input key={`d-add-${s.id}`} label="Add a model by its id" value="" submitLabel="add" onSubmit={v => addModel(s, v)} />
        ) : (
          <Text dimColor wrap="wrap">To add a model, use the desktop app or the terminal.</Text>
        )
      }
      if (!rest.length) return null
      if (!isPicker && s.known.length > MAX_MODELS) return <Text dimColor wrap="wrap">{`To add one of its ${s.known.length} models, use the desktop app or the terminal.`}</Text>
      // A long list needs a search and several dropdowns, or many buttons: they wait behind one button.
      const isLong = isPicker ? rest.length >= MAX_SELECT_OPTIONS - 2 : rest.length > 4
      const isAdding = !isLong || delegationUi.adding === s.id
      return (
        <Box flexDirection="column">
          {isAdding &&
            (isPicker ? (
              modelPickerControl({
                pickerId: `d-${s.id}`,
                selectKey: `d-add-${s.id}`,
                models: rest,
                selected: undefined,
                defaultLabel: 'Add a model…',
                isTyping: false,
                hasOther: false,
                showLabels: false,
                onSelectModel: v => addModel(s, v),
              })
            ) : (
              <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
                {rest.map(m => (
                  <Button key={`d-addb-${s.id}-${m.id}`} label={`Add ${m.id}`} onPress={() => addModel(s, m.id)} />
                ))}
              </Box>
            ))}
          {isLong && (
            <Box flexDirection="row">
              <Button key={`d-adding-${s.id}`} label={isAdding ? 'Done adding' : 'Add a model…'} onPress={() => setUi(u => ({ ...u, adding: isAdding ? undefined : s.id }))} />
            </Box>
          )}
        </Box>
      )
    }

    /** The limits that touch a source now, one line each. */
    const sourceLimits = (s: Source, mine: readonly Entry[]) => {
      const found = new Map<string, { level: 'low' | 'usedUp'; resetsAt?: number }>()
      const add = (limit: ReturnType<typeof limitFor>, group = '') => limit && found.set(`${group}${limit.label}`, limit)
      if (s.id === 'claude') add(limitFor(states, 'claude', undefined, hs, now))
      for (const e of mine) add(limitFor(states, s.id, e.model || undefined, hs, now), e.pool.startsWith('antigravity:') ? `${poolName(e.pool, hs).replace('Antigravity ', '')} ` : '')
      return [...found].map(([label, l]) => (
        <Text key={`d-src-limit-${s.id}-${label}`} color={l.level === 'low' ? 'warning' : 'error'} wrap="wrap">
          {`⚠ ${label[0]!.toUpperCase()}${label.slice(1)} ${l.level === 'low' ? 'low' : 'used up'}${l.resetsAt !== undefined && l.resetsAt > now ? ` · resets in ${fmtSpan(l.resetsAt - now)}` : ''}`}
        </Text>
      ))
    }

    const sourceCard = (s: Source) => {
      const mine = [...cat.entries, ...cat.left].filter(e => e.source === s.id)
      const gone = cat.missing.filter(m => m.source === s.id)
      const isMore = delegationUi.more === s.id
      const ownEffort = d.maxEffortFor?.[s.id]
      return (
        <Box key={`d-src-${s.id}`} {...CARD} rowGap="sm">
          <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
            <Box flexShrink={1} minWidth={0}>
              <Text wrap="wrap">
                <Text bold color={s.id === 'claude' ? 'claude' : s.id === 'codex' ? CODEX_ACCENT : s.harness?.color}>
                  ● {s.title}
                </Text>
                <Text dimColor>{` · ${billingWords(s, mine)}${ownEffort ? ` · up to ${effortLabel(ownEffort).toLowerCase()} effort` : ''}`}</Text>
              </Text>
            </Box>
            <Box flexShrink={0}>
              <Button key={`d-more-${s.id}`} label={isMore ? 'Close' : 'Options'} dimColor onPress={() => setUi(u => ({ ...u, more: isMore ? undefined : s.id }))} />
            </Box>
          </Box>
          {sourceLimits(s, mine)}
          {isMore && (
            <Box key={`d-options-${s.id}`} flexDirection="column" rowGap={1} paddingLeft={2} paddingY={1}>
              {sourceEffort(s)}
              {billingRow(s, mine)}
              {d.picks[s.id] !== undefined && (
                <Box flexDirection="row">
                  <Button
                    key={`d-reset-${s.id}`}
                    label={s.id === 'claude' ? 'Back to all families' : 'Back to its default model only'}
                    onPress={() =>
                      set(c => {
                        const { [s.id]: _p, ...picks } = c.picks
                        return { ...c, picks }
                      })
                    }
                  />
                </Box>
              )}
            </Box>
          )}
          {mine.map(e => modelRow(s, e))}
          {mine.length === 0 && <Text dimColor wrap="wrap">No models: Claude uses one from here only when you name it in chat.</Text>}
          {gone.length > 0 && (
            <Box flexDirection="column">
              <Text color="warning" wrap="wrap">{`Not used, because the CLI no longer lists ${gone.length === 1 ? 'it' : 'them'}: ${gone.map(m => m.model).join(', ')}.`}</Text>
              <Box flexDirection="row">
                <Button key={`d-drop-${s.id}`} label={gone.length === 1 ? 'Remove it' : 'Remove them'} onPress={() => removeModels(s, gone.map(m => m.model))} />
              </Box>
            </Box>
          )}
          {addControl(s, mine)}
        </Box>
      )
    }

    // ---- the models' heading: how many, and what the figures mean ----

    const modelsHead = () => {
      const count = cat.entries.length + cat.left.length
      const meaning = !hasRatings
        ? 'No scores or prices yet: press Refresh under Scores and prices. Delegation works without them too.'
        : `${
            cat.entries.some(e => e.efforts.length)
              ? 'A score beside an effort is for that effort, with what one benchmark task costs in brackets. Overall and coding scores are at highest effort.'
              : "Overall and coding scores are at each model's highest effort, so expect less at a lower one."
          } Not rated doesn't mean weak. Prices are the API's, in US$ per million tokens in/out.`
      return (
        <Box key="d-models" flexDirection="column">
          <Text>
            <Text bold>Models Claude may use</Text>
            <Text dimColor>{` ${count}`}</Text>
          </Text>
          <Text key="d-meaning" dimColor wrap="wrap">
            {meaning}
          </Text>
          {cat.entries.length > WARN_MODELS && !cat.left.length && (
            <Text color="warning" wrap="wrap">{`Above ${WARN_MODELS} models, what Claude reads gets long. Remove the ones you don't need.`}</Text>
          )}
          {cat.left.length > 0 && (
            <Text color="warning" wrap="wrap">{`Claude is told about ${MAX_MODELS} models at most. Left out: ${cat.left.map(e => e.model).join(', ')}.`}</Text>
          )}
        </Box>
      )
    }

    const rulesCard = () => (
      <Box key="d-rules" {...CARD}>
        <Text bold>Your rules</Text>
        <Text dimColor wrap="wrap">
          {d.rules.length ? "They come before Claude's own choice." : "Plain sentences that come before Claude's own choice, for example: Images always go to Codex."}
        </Text>
        {d.rules.map((rule, i) => (
          <Box key={`d-rule-${i}`} flexDirection="row" justifyContent="space-between" alignItems="flex-start" columnGap={1}>
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              <Text wrap="wrap">{rule}</Text>
            </Box>
            <Box flexShrink={0}>
              <Button key={`d-rule-rm-${i}`} label={`Remove rule: ${rule}`} plain dimColor onPress={() => set(c => ({ ...c, rules: c.rules.filter(r => r !== rule) }))}>
                <Text>×</Text>
              </Button>
            </Box>
          </Box>
        ))}
        {Input ? (
          <Input
            key="d-rule-add"
            label="Add a rule"
            value=""
            submitLabel="add"
            onSubmit={v => {
              const rule = v.replace(/\s+/g, ' ').trim()
              if (rule) set(c => ({ ...c, rules: [...c.rules.filter(r => r !== rule), rule] }))
            }}
          />
        ) : (
          <Text dimColor wrap="wrap">To add a rule, use the desktop app or the terminal.</Text>
        )}
      </Box>
    )

    // ---- scores and prices: where they come from, Refresh, and the optional key ----

    const day = (at: number) => new Date(at).toISOString().slice(0, 10)
    const ratingsCard = () => {
      // A match the person switched off is no gap to report.
      const unmatched = cat.entries.filter(e => !e.rating && e.allIds[0] && d.models[e.key]?.ratingId !== null)
      const { openRouter, aa, hasKey, isRefreshing, errors } = ratingsState
      const isAsking = delegationUi.isReplacingKey === true
      const toggleAsking = () => setUi(u => ({ ...u, isReplacingKey: !u.isReplacingKey }))
      return (
        <Box key="d-ratings" {...CARD}>
          <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
            <Text bold>Scores and prices</Text>
            <Button key="d-refresh" label={isRefreshing ? 'Refreshing…' : 'Refresh'} onPress={() => void refreshRatings($)} />
          </Box>
          <Text dimColor wrap="wrap">
            {openRouter ? `From Artificial Analysis via OpenRouter, fetched ${day(openRouter.at)}.` : 'From Artificial Analysis via OpenRouter. Nothing is fetched until you press Refresh.'}
          </Text>
          {aa && <Text dimColor wrap="wrap">{`From Artificial Analysis with your key, fetched ${day(aa.at)}: overall score and cost per task for each effort.`}</Text>}
          {(errors ?? []).map((error, i) => (
            <Text key={`d-ratings-error-${i}`} color="error" wrap="wrap">{`Refresh failed for ${error}. The earlier figures stay.`}</Text>
          ))}
          {unmatched.length > 0 && openRouter && (
            <Text dimColor wrap="wrap">{`No scores found for ${unmatched.map(placed).join(', ')}. Open a model above to match it by hand.`}</Text>
          )}
          <Box key="d-key-area" flexDirection="column" marginTop={1}>
            {hasKey ? (
              <Box flexDirection="column">
                <Text dimColor>Artificial Analysis key</Text>
                <Box flexDirection="row" flexWrap="wrap" columnGap={1} alignItems="center">
                  <Text color="success">Key saved</Text>
                  {Input && <Button key="d-key-replace" label={isAsking ? 'Cancel' : 'Replace'} onPress={toggleAsking} />}
                  <Button key="d-key-remove" label="Remove" onPress={() => void setRatingsKey($, '')} />
                </Box>
                {!aa && !isRefreshing && <Text dimColor wrap="wrap">Press Refresh to fetch scores and cost for each effort.</Text>}
              </Box>
            ) : (
              <Box flexDirection="column">
                <Text dimColor wrap="wrap">Optional: with an Artificial Analysis API key, Refresh also gets scores and cost per task for each effort.</Text>
                {Input && (
                  <Box flexDirection="row">
                    <Button key="d-key-add" label={isAsking ? 'Cancel' : 'Add a key'} onPress={toggleAsking} />
                  </Box>
                )}
              </Box>
            )}
            {Input && isAsking && <Input key="d-key" label={hasKey ? 'New key' : 'API key'} value="" submitLabel="save" onSubmit={v => (v.trim() ? void setRatingsKey($, v.trim()) : undefined)} />}
            {!Input && <Text dimColor wrap="wrap">{`To ${hasKey ? 'replace the' : 'enter a'} key, use the desktop app or the terminal.`}</Text>}
          </Box>
        </Box>
      )
    }

    const toldCard = () => {
      const isOpen = d.isOn && delegationUi.isToldOpen === true
      return (
        <Box key="d-told" {...CARD}>
          <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
            <Text bold>What Claude is told</Text>
            {d.isOn && <Button key="d-told-toggle" label={isOpen ? 'Hide' : 'Show'} dimColor onPress={() => setUi(u => ({ ...u, isToldOpen: !u.isToldOpen }))} />}
          </Box>
          {!isOpen && (
            <Text dimColor wrap="wrap">
              {d.isOn ? 'A note with these settings, and a list of low plans. Changes reach Claude with your next message.' : 'Nothing while delegation is off.'}
            </Text>
          )}
          {isOpen && (
            <Box flexDirection="column" gap={1}>
              <Text key="d-told-limits" dimColor wrap="wrap">{limitsMessage(ctx, cat.entries, states, now) ?? 'No plan with a reading is low, so there is no list of low plans.'}</Text>
              <Text key="d-told-note" dimColor wrap="wrap">{delegationNote(ctx, cat.entries)}</Text>
            </Box>
          )}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        {sectionHead(
          'Delegation',
          'On: Claude may start agents by itself and choose any model listed here, up to the highest effort you set. That includes pay-per-use models when they suit the work. It asks you before using one because a plan is running low.',
          <Button key="d-toggle" label={d.isOn ? 'On' : 'Off'} variant={d.isOn ? 'primary' : undefined} onPress={() => set(c => ({ ...c, isOn: !d.isOn }))} />,
        )}
        {chooseCard()}
        {modelsHead()}
        {sources.map(sourceCard)}
        {rulesCard()}
        {ratingsCard()}
        {toldCard()}
      </Box>
    )
  }

  // ---- usage meters: which providers show, and how many Antigravity windows ----

  const METER_MODES: { value: MeterChoice['mode']; label: string }[] = [
    { value: 'all', label: 'All connected' },
    { value: 'session', label: 'Used in this session' },
    { value: 'selected', label: 'Selected' },
  ]
  const meterNote = (id: MeterProvider): string => {
    if (id === 'claude') return 'this session.'
    if (id === 'antigravity') return hasReading.antigravity ? 'read from agy, as /usage shows them.' : 'needs an Antigravity harness switched on, and agy signed in.'
    if (id === 'codex') return isCodexOn ? 'read live from the Codex CLI, falling back to its last session file.' : 'needs the built-in Codex on.'
    return hasReading.copilot ? 'AI credits via gh.' : 'needs the GitHub CLI (gh) signed in to an account with Copilot.'
  }
  const agyView = meters.agyView ?? 'basic'

  const usageCard = () => (
    <Box key="u-record" {...CARD}>
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
        <Text bold>Keep a usage record</Text>
        <Button key="u-toggle" label={usageState.isOn ? 'On' : 'Off'} variant={usageState.isOn ? 'primary' : undefined} onPress={() => void setUsageRecord($, !usageState.isOn)} />
      </Box>
      <Text dimColor wrap="wrap">
        {usageState.isOn
          ? 'Tokens, times and limit readings of each run, so a later version can estimate what work costs you. Never prompts, reports or file names. It stays on this computer.'
          : 'Off: nothing new is kept. Earlier files stay until you delete them.'}
      </Text>
      {usageState.dir && (
        <Text key="u-dir" size="footnote" dimColor wrap="wrap">
          {usageState.dir}
        </Text>
      )}
      {usageState.error && <Text color="error" wrap="wrap">{usageState.error}</Text>}
      {usageState.isConfirming ? (
        <Box flexDirection="column">
          <Text color="warning" wrap="wrap">
            Delete the record of every session? This can't be undone.
          </Text>
          <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
            <Button key="u-delete-yes" label="Delete" onPress={() => void deleteUsageRecord($)} />
            <Button key="u-delete-no" label="Cancel" onPress={() => void showUsageRecord($)} />
          </Box>
        </Box>
      ) : (
        <Box flexDirection="row">
          <Button key="u-delete" label="Delete the record" dimColor onPress={() => void showUsageRecord($, { isConfirming: true })} />
        </Box>
      )}
    </Box>
  )

  const metersSection = () => (
    <Box flexDirection="column" gap={1}>
      {sectionHead('Usage meters', "Which providers' limits show in the deck, and how many of Antigravity's.")}
      <Box {...CARD}>
        <Box flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={0}>
          {fieldBox(
            'm-f-mode',
            'Show',
            20,
            Select ? (
              <Select key="m-mode" options={METER_MODES} value={meters.mode} onSelect={v => void saveMeters($, { ...meters, mode: v as MeterChoice['mode'] })} />
            ) : (
              <Text>{METER_MODES.find(m => m.value === meters.mode)?.label ?? meters.mode}</Text>
            ),
          )}
          {fieldBox(
            'm-f-agy',
            'Antigravity',
            20,
            Select ? (
              <Select key="m-agy-view" options={AGY_VIEWS} value={agyView} onSelect={v => void saveMeters($, { ...meters, agyView: v as AgyView })} />
            ) : (
              <Text>{AGY_VIEWS.find(v => v.value === agyView)?.label ?? agyView}</Text>
            ),
            AGY_VIEW_NOTES[agyView],
          )}
        </Box>
        {meters.mode === 'selected' && (
          <Box flexDirection="row" gap={1} flexWrap="wrap" marginTop={1}>
            {METER_PROVIDERS.map(({ id: x, name }) => {
              const isOn = meters.selected.includes(x)
              return (
                <Button
                  key={`m-${x}`}
                  label={`${name} ${isOn ? '✓' : '·'}`}
                  variant={isOn ? 'primary' : undefined}
                  onPress={() => void saveMeters($, { ...meters, selected: isOn ? meters.selected.filter(y => y !== x) : [...meters.selected, x] })}
                />
              )
            })}
          </Box>
        )}
      </Box>
      <Box {...CARD}>
        {METER_PROVIDERS.map(({ id, name }) => (
          <Text key={`m-note-${id}`} wrap="wrap">
            <Text bold>{name}</Text>
            <Text dimColor>{`: ${meterNote(id)}`}</Text>
          </Text>
        ))}
      </Box>
      <Text dimColor wrap="wrap">
        The Usage limits header in the deck switches between these views too, folds the meters into one line, and refreshes
        them. The Antigravity title there switches its view.
      </Text>
      {usageCard()}
    </Box>
  )

  // ---- Codex: on or off, and which CLI runs start with ----

  /** Which Codex CLI runs start with: the newest found, or a path set here or in CODEX_PATH. */
  const codexBinSection = () => {
    const b = codexBin
    const cxUpdate = harnessUpdates.codex
    const isCodexUpdating = !!(b.isUpdating || cxUpdate?.phase === 'updating' || cxUpdate?.phase === 'checking')
    const updateErr = cxUpdate?.phase === 'failed' ? cxUpdate.error : b.updateError
    const note = codexUpdateNote(b.chosen, b.latest)
    const others = (b.candidates ?? []).filter(c => c.path !== b.chosen?.path)
    return (
      <Box flexDirection="column">
        <Text bold>Codex CLI</Text>
        {b.at === undefined && !b.isChecking && <Text dimColor>Not checked yet. Look for Codex to see which one runs start with.</Text>}
        {b.chosen && (
          <Text wrap="wrap">
            Runs start with codex-cli {b.chosen.version} · {b.chosen.path}
            {b.override ? ' (set by hand)' : ' (the newest found)'}
          </Text>
        )}
        {b.at !== undefined && !b.chosen && (
          <Text color="error" wrap="wrap">
            {b.override
              ? `The Codex set by hand (${b.override}) does not run: ${b.candidates?.[0]?.error ?? 'unknown error'}`
              : `No Codex CLI found. Install it with: ${CODEX_UPDATE_COMMAND}`}
          </Text>
        )}
        {note && (
          <Text color="warning" wrap="wrap">
            {note}
          </Text>
        )}
        {b.latest && !note && b.chosen && <Text dimColor>That is the newest published version.</Text>}
        {updateErr && (
          <Text color="error" wrap="wrap">
            The update failed: {updateErr}
          </Text>
        )}
        {others.map(c => (
          <Text key={`cx-c-${c.path}`} dimColor wrap="truncate-end">
            also: {c.version ? `codex-cli ${c.version}` : c.error} · {c.path}
          </Text>
        ))}
        {Input && (
          <Input
            key="cx-path"
            label="Codex path (blank: the newest found; CODEX_PATH wins)"
            value={b.override && !b.isEnvOverride ? b.override : ''}
            submitLabel="save"
            onSubmit={v =>
              void (async () => {
                await $.store.set(KEY_CODEX_PATH, v.trim())
                await findCodex($, { force: true })
              })()
            }
          />
        )}
        <Box flexDirection="row" gap={1}>
          <Button key="cx-find" label={b.isChecking && !isCodexUpdating ? 'Looking…' : 'Look again'} onPress={() => void findCodex($, { force: true })} />
          <Button
            key="cx-update"
            label={isCodexUpdating ? 'Updating…' : 'Update Codex (npm)'}
            variant={note ? 'primary' : undefined}
            onPress={() => void updateCodexViaNpm($)}
          />
        </Box>
      </Box>
    )
  }

  const codexEditView = () => (
    <Box flexDirection="column" gap={1}>
      <Text bold>
        Edit <Text color={CODEX_ACCENT}>● Codex</Text>
      </Text>
      <Text dimColor wrap="wrap">
        Turn the built-in Codex on or off, and pick which Codex CLI it starts.
      </Text>
      <Box {...CARD}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
          <Text bold>Built-in Codex</Text>
          <Button
            key="cx-toggle"
            label={isCodexOn ? 'On' : 'Off'}
            variant={isCodexOn ? 'primary' : undefined}
            onPress={() => void setCodexEnabled($, !isCodexOn)}
          />
        </Box>
        <Text dimColor wrap="wrap">
          On: the codex tool (model, effort, sandbox, resume), a live card for every Codex run including ones started in a
          terminal or the Codex app, and Codex usage meters.
        </Text>
      </Box>
      <Box {...CARD}>{codexBinSection()}</Box>
      <Box flexDirection="row" gap={1} flexWrap="wrap">
        <Button key="cx-done" label="Done" variant="primary" onPress={() => void backToHarnesses()} />
      </Box>
    </Box>
  )

  // A settings view that fails to draw says why and keeps a way back, not a blank pane.
  const orBack = (draw: () => RenderElement): RenderElement => {
    try {
      return draw()
    } catch (err) {
      return (
        <Box flexDirection="column" gap={1}>
          <Text color="error" wrap="wrap">{`agent-deck could not draw this view: ${String((err as Error)?.message ?? err)}`}</Text>
          <Button key="h-recover" label="Back to agents" onPress={() => void closeSettings($)} />
        </Box>
      )
    }
  }
  if (view.mode === 'edit') return orBack(() => frame(editView(view), false))
  if (view.mode === 'codex') {
    if (codexBin.at === undefined && !codexBin.isChecking) void findCodex($).catch(() => undefined)
    return orBack(() => frame(codexEditView(), false))
  }
  if (section === 'harnesses') {
    if (codexBin.at === undefined && !codexBin.isChecking) void findCodex($).catch(() => undefined)
    if (harnessVersions.at === undefined && !harnessVersions.isChecking) void checkHarnessVersions($).catch(() => undefined)
  }
  return orBack(() =>
    frame(section === 'delegation' ? delegationSection() : section === 'meters' ? metersSection() : harnessesSection(), true),
  )
}


export const register: Register = on => {
  // ---- the main conversation's prompt cache ----

  registerCache(on)

  on('tool.describe', async (_$, e, next) => {
    const result = await next(e)
    return [TOOL, RESULT_TOOL, AGENT_TOOL, AGENT_RESULT_TOOL].includes(e.tool) ? { ...result, isDeferred: false } : result
  })

  // ---- session ----

  on('session.start', async ($, e, next) => {
    // Registered before next(e) so the tools are listed from the first turn.
    // Delegation first: it is a store read, while the Codex check starts a process.
    await $.store.delete(KEY_ROUTING).catch(() => undefined)
    await takeDelegation($, await $.store.get(KEY_DELEGATION).catch(() => undefined)).catch(() => undefined)
    agentSpecSig = ''
    await loadCodexEnabled($).catch(() => undefined)
    if (codexOn) await registerCodexTools($)
    sent = {}
    memory.clear()
    await loadHarnesses($).catch(err => $.ui.toast(`agent-deck: harnesses not loaded: ${String((err as Error)?.message ?? err)}`))
    const started = await next(e)
    sessionId = await $.session.id()
    const now = await $.clock.now()
    hasLoggedCardSaveError = false
    isSessionOver = false
    cards.clear()
    threadToCard.clear()
    restoredWatermark.clear()
    const fromAtom = await read($, agents)
    const isSameProcess = fromAtom.length > 0
    // Migrate legacy shared `cards` key once into per-session `cards:<sid>` + `cards-index`.
    const legacyCards = await $.store.get(KEY_CARDS).catch(() => undefined)
    if (legacyCards !== undefined) {
      try {
        const existingIndex = await $.store.get(KEY_CARDS_INDEX).catch(() => undefined)
        const { sessions, index } = migrateLegacyCards(legacyCards, existingIndex, now, {
          maxCards: MAX_CARDS,
          maxOutput: MAX_OUTPUT,
          maxBytes: CARD_MAX_BYTES,
        })
        for (const [sid, entry] of Object.entries(sessions)) {
          await $.store.set(cardsKey(sid), entry)
        }
        if (Object.keys(index).length > 0 || Object.keys(sessions).length > 0) {
          await $.store.set(KEY_CARDS_INDEX, index)
        }
        await $.store.delete(KEY_CARDS)
      } catch {}
    }
    await restoreCards($, isSameProcess, legacyCards)
    await $.command.register({
      name: 'agent-deck',
      description: 'Open the Agents pane; delegation on|off|status|1-5 sets delegation (agent-deck)',
      argumentHint: '[delegation on | off | status | 1-5]',
    })
    const home = await codexHome($)
    if (home) {
      const toml = await readText($, `${home}/config.toml`)
      if (toml) codexDefaults = parseCodexConfig(toml)
    }
    // A session started again in this copy of the module polls afresh.
    runPoller?.cancel()
    runPoller = undefined
    harnessPoller?.cancel()
    harnessPoller = undefined
    isPollingRuns = false
    isPollingHarness = false
    const root = await runsRoot($)
    if (root) await loadRuns($, root)
    await loadHarnessRuns($)
    void pruneOldRuns($).catch(() => undefined)
    if (anyRunning()) startTicking($)
    await persist($, true)
    if (codexOn) await startCodexWatcher($)
    if (!isSameProcess) await update($, foreignCodexAtom, () => [])
    // The plans' states outlive a reload, as the limits do.
    limitStates = await read($, limitStatesAtom).catch(() => ({}))
    await loadRatingsFile($).catch(() => undefined)
    lastLimitRecords.clear()
    await startUsageRecord($).catch(() => undefined)
    await update($, ratingsAtom, ({ isRefreshing: _r, ...rest }) => rest).catch(() => undefined)
    copilotFails = 0
    hasReadCopilot = false
    // A reload can cut a refresh or update short: the limits outlive it, in-flight runs don't.
    await update($, limits, l => (l.isRefreshing ? { ...l, isRefreshing: false } : l))
    await syncLimitReadings($, await read($, limits)).catch(() => undefined)
    if (inFlightUpdates.size === 0) {
      await update($, harnessUpdatesAtom, cur => {
        const entries = Object.entries(cur)
        if (!entries.some(([, v]) => v.phase === 'updating' || v.phase === 'checking')) return cur
        return Object.fromEntries(entries.filter(([, v]) => v.phase !== 'updating' && v.phase !== 'checking'))
      })
    }
    void refreshClaudeLimits($)
    poller = $.clock.every(60_000, () => void refreshClaudeLimits($))
    await loadMeters($).catch(() => undefined)
    void startCopilotLimits($)
    startAgyLimits($)
    startCodexLimits($)
    openPane($)
    strataSince = (await $.clock.now()) - 5000
    strataTimer = $.clock.every(1000, () => void pollStrata($))
    await cacheSessionStart($)
    // Redraws the cache countdown while nothing else ticks.
    cacheTicker = $.clock.every(30_000, () => {
      if (!ticker) void update($, tick, n => n + 1)
    })
    return started
  })

  on('session.end', async ($, e, next) => {
    // /clear and resume leave the process running: its pollers and watcher stay on.
    const goesOn = e.reason === 'clear' || e.reason === 'resume'
    if (!goesOn) isSessionOver = true
    if (flushPending || cardSaveTimer) await persist($, true)
    else await cardSavePromise?.catch(() => undefined)
    cardSaveTimer?.cancel()
    cardSaveTimer = undefined
    await releaseUnsentClaims($).catch(() => undefined)
    await flushUsage($).catch(() => undefined)
    if (goesOn) {
      leftBy = e.reason as 'clear' | 'resume'
      cacheSessionEnd()
      // The left conversation's runs wait for it: they are picked up again when it is resumed.
      if (e.reason === 'resume') {
        for (const map of [runs, hruns]) for (const [id, run] of map) if (run.sessionId === e.sessionId) map.delete(id)
      }
      return next(e)
    }
    stopWatcher()
    cacheTicker?.cancel()
    cacheSessionEnd()
    strataTimer?.cancel()
    poller?.cancel()
    ticker?.cancel()
    ticker = undefined
    runPoller?.cancel()
    runPoller = undefined
    harnessPoller?.cancel()
    harnessPoller = undefined
    copilotPoller?.cancel()
    copilotPoller = undefined
    agyPoller?.cancel()
    agyPoller = undefined
    codexLimitsPoller?.cancel()
    codexLimitsPoller = undefined
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const attached = await next(e)
    openPane($)
    return attached
  })

  on('ui.message', async ($, e, next) => {
    if (e.element === 'kw-slider' && e.data && typeof e.data === 'object' && 'hours' in e.data) {
      const raw = (e.data as { hours?: unknown }).hours
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        const hours = clampKeepWarmHours(raw)
        await setKeepWarmHours($, hours)
        const now = await $.clock.now()
        const cv = cacheView(s, now)
        return { props: { hours, leftText: cv.keepwarm ? fmtDuration(cv.keepwarm.leftMs) : '' } }
      }
    }
    if (e.element === 'd-priority-slider' && e.data && typeof e.data === 'object' && 'priority' in e.data) {
      const priority = PRIORITIES.find(p => p === (e.data as { priority?: unknown }).priority)
      if (priority) {
        await changeDelegation($, d => ({ ...d, priority }))
        return { props: prioritySliderProps(delegation) }
      }
    }
    return next(e)
  })

  on('command.run', { command: 'agent-deck' }, async ($, e) => {
    const words = String(e.args ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (words[0] === 'delegation') return { text: await delegationCommand($, words[1]) }
    await $.ui.open({ id: PANE, title: await paneTitle($) })
    return { text: 'Agent Deck pane opened.' }
  }).catch(() => ({ text: 'agent-deck: could not open the pane.' }))


  on('turn.complete', async ($, e, next) => {
    const card = e.agentId ? cards.get(e.agentId) : undefined
    const wasEnded = !!card && card.status !== 'running' && card.status !== 'aborted'
    if (card && (card.status === 'running' || (card.provider === 'claude' && card.status === 'aborted'))) {
      card.status = e.isAborted ? 'aborted' : e.reason === 'error' ? 'error' : 'done'
      card.endedAt = await $.clock.now()
      card.isThinking = false
      schedule($)
    }
    if (e.agentId) {
      // Each turn of a subagent counts its own tokens, so a resumed one is recorded by itself.
      const status = e.isAborted ? 'aborted' : e.reason === 'error' ? 'error' : 'done'
      const tokens = e.usage ? claudeTokens(e.usage) : undefined
      const isResumed = wasEnded || recordedAgents.has(e.agentId)
      const at = await $.clock.now()
      const counted = card ?? (e.usage ? agentOnly(e.agentId, e.usage.model, at) : undefined)
      if (counted) {
        recordedAgents.add(e.agentId)
        await recordRun($, counted, {
          runId: `${e.agentId}:${e.turnId}`,
          status,
          tokens: tokens ?? (isResumed ? null : undefined),
          startedAt: at - e.durationMs,
          endedAt: at,
          isResumed,
          hasNoSteps: isResumed,
        }).catch(() => undefined)
      }
      return next(e)
    }
    if (e.usage) await recordMain($, e.usage.model, mainEffort, claudeTokens(e.usage)).catch(() => undefined)
    void refreshClaudeLimits($)
    const done = await next(e)
    await cacheAfterTurn($, e)
    return done
  })

  // ---- Claude subagents ----

  // Forks, workflow agents, resumed agents and teammates keep what they have: they are not checked.
  on('agent.spawn', async ($, e, next) => {
    if (!e.fork && !e.workflow && !e.resume && !e.isTeammate) {
      await syncSettings($).catch(() => undefined)
      const call = agentCalls.get(e.tool_use_id)
      const check = await gate($, { source: 'claude', model: e.model ?? e.parentModel, isInherited: !e.model, effort: call?.effort }).catch(() => undefined)
      if (check?.deny) return { deny: `agent-deck: ${check.deny}` }
      if (call) call.mention = check?.mention
    }
    const spawned = await next(e)
    if (spawned.agentId) {
      const reason = spawnReason(e.prompt)
      const kind = spawnKind(e.prompt)
      await addCard($, {
        id: spawned.agentId,
        provider: 'claude',
        title: `${e.subagentType} · ${e.description}`,
        model: spawned.model,
        ...(reason ? { reason } : {}),
        ...(kind ? { kind } : {}),
        status: 'running',
        startedAt: await $.clock.now(),
        output: '',
        isThinking: false,
        activity: [],
        tokens: emptyTokens(),
      })
    }
    return spawned
  }).catch(($, e, next) => next(e))

  // The Agent tool call alone carries a subagent's effort. It is noted here and checked at the spawn, which
  // knows the parent's model and whether this is a fork, a resumed agent or a teammate.
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const call: { effort?: string; mention?: string } = { effort: (e as unknown as { effort?: string }).effort }
    agentCalls.set(e.tool_use_id, call)
    try {
      const ran = await next(e)
      if (!call.mention || ran.deny !== undefined) return ran
      return { ...ran, context: [...(ran.context ?? []), `agent-deck: ${call.mention}`] }
    } finally {
      agentCalls.delete(e.tool_use_id)
    }
  }).catch(($, e, next) => next(e))

  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) {
      mainEffort = e.effort === undefined ? undefined : String(e.effort)
      await cacheBeforeStep($, e)
    }
    const card = e.agentId ? cards.get(e.agentId) : undefined
    if (!card) return yield* next(e)

    reviveClaudeCard($, card)
    card.model = e.model
    if (e.effort !== undefined) card.effort = String(e.effort)
    if (card.output && !card.output.endsWith('\n')) appendOutput(card, '\n')
    endMessage(card)
    schedule($)

    const stream = next(e)
    while (true) {
      const step = await stream.next()
      if (step.done) return step.value
      const c = step.value
      if (c.kind === 'text') {
        card.isThinking = false
        appendOutput(card, c.text)
        noteMessage(card, c.text, true)
      } else if (c.kind === 'thinking') {
        endMessage(card)
        card.isThinking = true
      } else if (c.kind === 'tool') {
        endMessage(card)
        card.isThinking = false
        recordStep(card, { id: c.id, label: c.name, status: 'running' })
      } else if (c.kind === 'stop') {
        endMessage(card)
      }
      if (c.kind === 'stop' && c.usage) {
        const u = c.usage
        const t = card.tokens
        t.input += u.input_tokens
        t.output += u.output_tokens
        t.cacheRead += u.cache_read_input_tokens
        t.cacheWrite += u.cache_creation_input_tokens
        const cost = costOf(u.model, {
          input: u.input_tokens,
          output: u.output_tokens,
          cacheRead: u.cache_read_input_tokens,
          cacheWrite: u.cache_creation_input_tokens,
        })
        if (cost !== undefined) card.costUsd = (card.costUsd ?? 0) + cost
        card.model = u.model
      }
      schedule($)
      yield c
    }
  })

  on('tool.call', async ($, e, next) => {
    const card = e.agentId ? cards.get(e.agentId) : undefined
    if (!card) return next(e)
    reviveClaudeCard($, card)
    const mark = (status: Activity['status'], label?: string) => {
      if (card.activity.some(a => a.id === e.tool_use_id)) recordStep(card, { id: e.tool_use_id, label, status })
      schedule($)
    }
    const input = e as unknown as Record<string, unknown>
    // agent-deck's own runs have cards of their own: here they keep the tool's name alone.
    mark('running', [TOOL, RESULT_TOOL, AGENT_TOOL, AGENT_RESULT_TOOL].includes(e.tool) ? undefined : summarizeInput(e.tool, input))
    const ran = await next(e)
    const isFailed = ran.deny !== undefined || !!ran.isError
    // A subagent may hand its report in through a tool rather than write it as text: that is its result.
    if (!isFailed && String(e.tool) === 'SubagentHandback' && typeof input.message === 'string' && input.message.trim()) {
      if (card.output && !card.output.endsWith('\n')) appendOutput(card, '\n')
      appendOutput(card, `${input.message.trimEnd()}\n`)
      noteMessage(card, input.message)
    }
    mark(isFailed ? 'error' : 'done')
    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const trackedId = await stagePendingShellClaim($, e.tool_use_id, e.command).catch(() => '')
    const res = await next(e)
    if (trackedId) {
      if (res.deny !== undefined) pendingShellClaims.delete(trackedId)
      else await commitPendingShellClaim($, trackedId).catch(() => undefined)
    }
    return res
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'PowerShell' }, async ($, e, next) => {
    const trackedId = await stagePendingShellClaim($, e.tool_use_id, e.command).catch(() => '')
    const res = await next(e)
    if (trackedId) {
      if (res.deny !== undefined) pendingShellClaims.delete(trackedId)
      else await commitPendingShellClaim($, trackedId).catch(() => undefined)
    }
    return res
  }).catch(($, e, next) => next(e))

  on('classic.PostToolUse', async ($, e, next) => {
    if (codexOn && (e.tool_name === 'Bash' || e.tool_name === 'PowerShell') && e.tool_use_id) {
      await commitPendingShellClaim($, e.tool_use_id).catch(() => undefined)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.PostToolUseFailure', async ($, e, next) => {
    if (codexOn && (e.tool_name === 'Bash' || e.tool_name === 'PowerShell') && e.tool_use_id) {
      await commitPendingShellClaim($, e.tool_use_id).catch(() => undefined)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // ---- Codex ----

  on('tool.call', { tool: 'mcp__agent-deck__codex' }, async ($, e) => {
    const input = e as unknown as {
      prompt: string
      title?: string
      model?: string
      effort?: string
      sandbox?: string
      cwd?: string
      resume?: string
      reason?: string
      kind?: string
    }
    await syncSettings($).catch(() => undefined)
    if (!codexOn) return { deny: 'agent-deck: the built-in Codex is switched off under ⚙ Settings in the Agents pane.' }
    const root = await runsRoot($)
    if (!root) return { deny: 'agent-deck: no home directory (USERPROFILE/HOME) to keep Codex runs in.' }
    if (!sessionId) sessionId = await $.session.id()

    const found = await findCodex($)
    let chosen = found.chosen
    if (!chosen) {
      const why = found.find.override
        ? `the Codex set by hand (${found.find.override}) did not answer --version: ${found.find.candidates[0]?.error ?? 'unknown error'}`
        : `no Codex CLI found${found.find.error ? ` (${found.find.error})` : ''}. Install it with: ${CODEX_UPDATE_COMMAND}`
      return { deny: `agent-deck: ${why}` }
    }
    const model = input.model ?? codexDefaults.model
    let problem = codexModelProblem(model, found.find, chosen, codexDefaults.provider)
    if (problem) {
      // The list may be ten minutes old: look again once before refusing.
      const fresh = await findCodex($, { force: true })
      chosen = fresh.chosen ?? chosen
      problem = codexModelProblem(model, fresh.find, chosen, codexDefaults.provider)
      if (problem) return { deny: `agent-deck: not started. ${problem}` }
    }
    const note = codexUpdateNote(chosen, (codexFound ?? found).find.latest)
    if (note && codexNoteShown !== note) {
      codexNoteShown = note
      $.ui.toast(`agent-deck: ${note}`)
    }

    const check = await gate($, {
      source: 'codex',
      // As given: with none, the check takes the default and says so.
      model: input.model,
      effort: input.effort,
      isResume: !!input.resume,
    })
    if (check.deny) return { deny: `agent-deck: ${check.deny}` }
    // config.toml's own effort above the limit: the limit goes instead.
    const effort =
      input.effort ??
      (delegation.isOn ? effortToPass(input.effort, codexDefaults.effort, CODEX_EFFORTS, effortLimit(delegation, 'codex')) : undefined)
    const reason = cleanReason(input.reason)
    const kind = cleanKind(input.kind)

    const id = await newRunId($)
    const meta: RunMeta = {
      id,
      title: input.title ?? (input.resume ? `resume ${input.resume.slice(0, 8)}` : input.prompt.replace(/\s+/g, ' ').slice(0, 60)),
      cwd: input.cwd ?? (await $.session.cwd()),
      sessionId,
      startedAt: await $.clock.now(),
      model: input.model,
      effort,
      ...(reason ? { reason } : {}),
      ...(kind ? { kind } : {}),
      sandbox: input.sandbox,
      resume: input.resume,
      codexPath: chosen.path,
      codexVersion: chosen.version,
    }
    const run: Run = { ...meta, dir: `${root}/${id}`, threadId: input.resume, isFinished: false }

    await launchRun($, meta, input.prompt, run.dir)
    runs.set(id, run)
    await addCard(
      $,
      newCodexCard(`codex-run-${id}`, meta.title, meta.startedAt, {
        runId: id,
        model: input.model ?? codexDefaults.model ?? 'codex',
        effort: effort ?? codexDefaults.effort,
        ...(reason ? { reason } : {}),
        ...(kind ? { kind } : {}),
        binary: codexBinaryLabel(chosen.path, chosen.version),
      }),
    )
    startRunPoller($)

    return {
      result:
        `Codex run ${id} started in the background (model ${input.model ?? codexDefaults.model ?? 'default'}, ${codexBinaryLabel(chosen.path, chosen.version)}). ` +
        (check.mention ? `${check.mention} ` : '') +
        (note ? `Note: ${note}. ` : '') +
        `Its report will arrive as a new message when it finishes; don't wait or poll for it. ` +
        `Continue with other work, or end your turn if there is nothing else to do. codex_result with id "${id}" shows its progress.`,
    }
  }).catch(($, e, next) => ({ deny: `agent-deck: could not start Codex: ${String(next.error?.message ?? 'unknown error')}` }))

  on('tool.call', { tool: 'mcp__agent-deck__codex_result' }, async ($, e) => {
    const { id } = e as unknown as { id?: string }
    if (!id) {
      const mine = [...runs.values()].filter(r => r.sessionId === sessionId)
      if (mine.length === 0) return { result: 'No Codex runs in this session.' }
      const lines = await Promise.all(
        mine.map(async r => `${r.id} · ${(await outcomeOf($, r)).status} · ${r.title}`),
      )
      return { result: lines.join('\n') }
    }
    const run = runs.get(id)
    if (!run) {
      const [root, now] = await Promise.all([runsRoot($), $.clock.now()])
      const dirExists = root && isRunFolderName(id) ? await $.fs.exists(`${root}/${id}`).catch(() => undefined) : undefined
      return { result: missingRunResultMessage({ kind: 'codex', id, now, dirExists }) }
    }
    const outcome = await outcomeOf($, run)
    const card = cards.get(`codex-run-${id}`)
    if (outcome.status === 'running') {
      const now = await $.clock.now()
      if (run.isFinished && (await $.fs.exists(run.dir).catch(() => undefined)) === false) {
        return { result: missingRunResultMessage({ kind: 'codex', id, now, dirExists: false }) }
      }
      const elapsed = fmtElapsed(now - run.startedAt)
      return { result: `Codex run ${id} is still running (${elapsed}).\n\n${progressOf(card)}\n\n${footerOf(run, card)}` }
    }
    if (!run.isFinished) await finishRun($, run, outcome)
    const head = outcome.status === 'done' ? `Codex run ${id} finished. Report:` : `Codex run ${id} failed: ${outcome.error ?? ''}`
    return { result: `${head}\n\n${outcome.report}\n\n${footerOf(run, card)}` }
  }).catch(() => ({ deny: 'agent-deck: could not read that Codex run.' }))

  // ---- other harnesses ----

  on('tool.call', { tool: 'mcp__agent-deck__agent_run' }, async ($, e) => {
    await syncSettings($).catch(() => undefined)
    const input: AgentRunInput = { ...(e as unknown as AgentRunInput) }
    const h = harnessList.find(x => x.id === input.harness)
    if (!h) {
      const ids = harnessList.filter(x => x.isEnabled).map(x => x.id)
      return { deny: `agent-deck: no harness "${input.harness}". ${ids.length ? `Enabled: ${ids.join(', ')}.` : 'None is enabled: add one under ⚙ Settings in the Agents pane.'}` }
    }
    if (!h.isEnabled) return { deny: `agent-deck: the ${h.name} harness is switched off in the Agents pane.` }
    // An Antigravity id that ends in an effort is how that effort is chosen: no separate one goes with it.
    let byId: string | undefined
    const named = input.model ?? h.model
    const own = isAgy(h) && named ? effortOfId(named) : undefined
    if (own && named) {
      const asked = input.effort
      delete input.effort
      if (!input.resume && asked && asked !== own) {
        const runs = agyModelFor(named, asked, (h.models ?? []).map(m => m.id), delegation.isOn ? effortLimit(delegation, h.id) : undefined)
        input.model = runs
        byId = runs === named ? `${named} sets its own effort, so it runs at ${own}, not ${asked}.` : `${runs} runs, not ${named}: that model's name sets the effort.`
      }
    }
    const effortError = effortProblem(h, input.effort)
    if (effortError) return { deny: `agent-deck: not started. ${effortError}` }
    const asked = input.model ?? (input.autoTier && h.parser === 'copilot' ? 'auto' : undefined)
    const model = asked ?? h.model
    const check = await gate($, {
      source: h.id,
      model: asked,
      effort: input.effort,
      isResume: !!input.resume,
    })
    if (check.deny) return { deny: `agent-deck: ${check.deny}` }
    // The harness's arguments ask for more effort than allowed: the limit goes instead. Fusion keeps its CLI's own.
    if (delegation.isOn && !own && !input.effort && !(h.parser === 'copilot' && isFusionModel(model))) {
      input.effort = effortToPass(input.effort, argsEffort(h), harnessEfforts(h), effortLimit(delegation, h.id))
    }
    const run = await launchHarnessRun($, h, input)
    return {
      result:
        `${h.name} run ${run.id} started in the background (model ${run.model ?? 'default'}${run.effort ? `, effort ${run.effort}` : ''}). ` +
        (byId ? `${byId} ` : '') +
        (check.mention ? `${check.mention} ` : '') +
        `Its report will arrive as a new message when it finishes; don't wait or poll for it. ` +
        `Continue with other work, or end your turn if there is nothing else to do. agent_result with id "${run.id}" shows its progress.`,
    }
  }).catch(($, e, next) => ({ deny: `agent-deck: could not start the run: ${String(next.error?.message ?? 'unknown error')}` }))

  on('tool.call', { tool: 'mcp__agent-deck__agent_result' }, async ($, e) => {
    const { id } = e as unknown as { id?: string }
    if (!id) {
      const mine = [...hruns.values()].filter(r => r.sessionId === sessionId)
      if (mine.length === 0) return { result: 'No agent_run runs in this session.' }
      return {
        result: mine.map(r => `${r.id} · ${r.name} · ${cards.get(harnessCardId(r.id))?.status ?? 'unknown'} · ${r.title}`).join('\n'),
      }
    }
    const run = hruns.get(id)
    if (!run) {
      const [root, now] = await Promise.all([harnessRunsRoot($), $.clock.now()])
      const dirExists = root && isRunFolderName(id) ? await $.fs.exists(`${root}/${id}`).catch(() => undefined) : undefined
      return { result: missingRunResultMessage({ kind: 'harness', id, now, dirExists }) }
    }
    const card = cards.get(harnessCardId(id))
    if (!run.isFinished) {
      const elapsed = fmtElapsed((await $.clock.now()) - run.startedAt)
      return { result: `${run.name} run ${id} is still running (${elapsed}).\n\n${progressOf(card)}\n\n${harnessFooter(run, card)}` }
    }
    const head = card?.status === 'done' ? `${run.name} run ${id} finished. Report:` : `${run.name} run ${id} failed: ${card?.error ?? ''}`
    return { result: `${head}\n\n${harnessReport(run, card)}\n\n${harnessFooter(run, card)}` }
  }).catch(() => ({ deny: 'agent-deck: could not read that run.' }))

  // ---- the band above the prompt: opens the pane, shows the cache ----

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const list = await read($, agents)
    const n = await read($, tick)
    const cache = await read($, cacheAtom)
    const cv = cacheView(cache, await $.clock.now())
    const running = list.filter(c => c.status === 'running')
    const codex = running.filter(c => c.provider === 'codex').length
    const strata = running.filter(c => c.provider === 'strata').length
    const others = new Map<string, number>()
    for (const c of running) if (c.provider === 'harness') others.set(c.providerName ?? 'agent', (others.get(c.providerName ?? 'agent') ?? 0) + 1)
    const claude = running.filter(c => c.provider === 'claude').length
    const parts = [
      codex ? `${codex} Codex` : '',
      claude ? `${claude} Claude` : '',
      strata ? `${strata} Strata` : '',
      ...[...others].map(([name, count]) => `${count} ${name}`),
    ].filter(Boolean)
    const hasCache = cv.tone !== 'unknown' || cv.keepwarm !== undefined
    const held = cache.held
    const heldPreview = held ? held.text.replace(/\s+/g, ' ').trim() : ''
    const heldRow = held && (
      <Box flexDirection="row" gap={1} flexWrap="wrap" alignItems="center">
        <Text color="warning" wrap="truncate-end">
          ⚠ Held: “{heldPreview.length > 40 ? `${heldPreview.slice(0, 40)}…` : heldPreview}” · cold cache, {fmtUsd(held.usd)} to re-write
        </Text>
        <Button key="held-send" label="Send anyway" variant="primary" onPress={() => void sendHeld($)} />
        <Button key="held-discard" label="Discard" onPress={() => void discardHeld($)} />
      </Box>
    )
    const band = (
      <Box flexDirection="row" gap={1} flexWrap="wrap">
        <Button key="agent-deck-open" label="Agents" plain onPress={() => openPane($)} />
        {running.length > 0 ? (
          <Text color={CODEX_ACCENT}>
            {SPIN[n % SPIN.length]} {parts.join(' · ')} running
          </Text>
        ) : (
          <Text dimColor>no agents running</Text>
        )}
        {hasCache && <Text dimColor>│</Text>}
        {hasCache && (
          <Text>
            <Text dimColor>cache </Text>
            <Text bold color={toneColor(cv.tone)}>
              ● {cv.tone}
            </Text>
            {cv.tone === 'warm' && <Text dimColor> {fmtDuration(cv.leftMs)}</Text>}
          </Text>
        )}
        {cv.keepwarm && <Text color="success">♨ {fmtDuration(cv.keepwarm.leftMs)}</Text>}
      </Box>
    )
    const sending = cache.sending
    const sendingPreview = sending ? sending.text.replace(/\s+/g, ' ').trim() : ''
    const sendingRow = sending && !held && (
      <Text color="success" wrap="truncate-end">
        ✓ Sent “{sendingPreview.length > 40 ? `${sendingPreview.slice(0, 40)}…` : sendingPreview}” · re-writing {fmtTok(sending.tokens)} tokens of
        cache first, so the reply can take a minute
      </Text>
    )
    if (!heldRow && !sendingRow) return band
    return (
      <Box flexDirection="column">
        {heldRow}
        {sendingRow}
        {band}
      </Box>
    )
  })

  // ---- the pane ----

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text, Button, Markdown } = ui
    // Mobile draws no Select yet: it keeps the buttons. Client exists on terminal and desktop only.
    const Select = e.surface !== 'mobile' && 'Select' in ui ? ui.Select : undefined
    const Client = (e.surface === 'terminal' || e.surface === 'desktop') && 'Client' in ui ? ui.Client : undefined
    const view = await read($, viewAtom)
    // Where settings could not open a pane of their own, this pane draws them until Done. Before the
    // reads below, so running agents don't redraw settings.
    if (view.mode !== 'cards' && (await read($, settingsInlineAtom))) return renderSettings($, e, true)
    const list = await read($, agents)
    const lim = await read($, limits)
    const cache = await read($, cacheAtom)
    const open = new Set(await read($, expanded))
    const fullOut = new Set(await read($, fullOutputAtom))
    const detailed = new Set(await read($, detailsAtom))
    const n = await read($, tick)
    const now = await $.clock.now()
    const hs = await read($, harnessesAtom)
    const isCodexOn = await read($, codexAtom)
    const meters = await read($, metersAtom)
    const delegationState = await read($, delegationAtom)
    const states = await read($, limitStatesAtom)
    const foreignCodex = await read($, foreignCodexAtom)
    // Surfaces that draw SVG get thick bars; the terminal keeps its text meters.
    const Svg = e.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined
    // The body's own width: the viewport is the whole window, wider than a docked pane.
    const cols = Math.max(24, e.props.bodyColumns || e.viewport?.columns || 60)
    // Outside the terminal the font is proportional and '━' draws about two columns wide.
    const glyph = e.surface === 'terminal' ? 1 : 2
    const meterWidth = Math.max(4, Math.min(10, Math.floor((cols - 22) / glyph)))
    const spinner = SPIN[n % SPIN.length]

    const meter = (key: string, percent: number, color: string) => {
      const filled = filledCells(percent, meterWidth)
      return (
        <Text key={key}>
          <Text color={color}>{'━'.repeat(filled)}</Text>
          <Text dimColor>{'━'.repeat(meterWidth - filled)}</Text>
        </Text>
      )
    }

    // ---- rate limits: a provider's windows side by side when they surely fit, else one per row ----

    const windowCols = 2 + 1 + meterWidth * glyph + 1 + 5 + 1 + 4
    const maxWindows = Math.max(1, lim.codex.length, lim.claude.length)
    const isSideBySide = glyph === 1 && cols >= 7 + maxWindows * windowCols + (maxWindows - 1) * 2 + 2

    const limitWindow = (name: string, w: LimitWindow) => {
      const isPast = isResetPast(w, now)
      const shownPercent = isPast ? 0 : w.percent
      return (
        <Box key={`${name}-${w.label}`} flexDirection="row" gap={1} flexShrink={0}>
          <Box width={Math.max(2, w.label.length)} flexShrink={0}>
            <Text dimColor>{w.label}</Text>
          </Box>
          {meter(`${name}-${w.label}-m`, shownPercent, limitColor(shownPercent))}
          <Box width={5} flexShrink={0} justifyContent="flex-end">
            <Text bold={!isPast} color={isPast ? undefined : limitColor(shownPercent)} dimColor={isPast}>
              {`${Math.round(shownPercent)}%`}
            </Text>
          </Box>
          {w.resetsAt !== undefined && <Text dimColor>{isPast ? 'reset since this reading' : `↻${fmtSpan(w.resetsAt - now)}`}</Text>}
        </Box>
      )
    }

    // A fixed-width name column keeps the meters aligned in a proportional font too.
    const nameCell = (name: string, color: string, isShown: boolean) => (
      <Box width={shown.has('antigravity') ? 11 : 7} flexShrink={0}>
        {isShown && (
          <Text bold color={color}>
            {name}
          </Text>
        )}
      </Box>
    )

    const bar = (key: string, percent: number, fill: string) =>
      Svg && <Svg key={key} source={barSvg(percent, fill)} alt={`${Math.round(percent)}% used`} height={6} />

    const limitBars = (name: string, color: string, ws: LimitWindow[], extra?: string, control?: RenderElement, empty = 'no reading yet') => {
      const title = (
        <Text wrap="wrap">
          <Text bold color={color}>
            {name}
          </Text>
          {extra && <Text dimColor> · {extra}</Text>}
        </Text>
      )
      return (
        <Box key={`lim-${name}`} flexDirection="column">
          {control ? (
            <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
              <Box flexShrink={1} minWidth={0}>
                {title}
              </Box>
              <Box flexShrink={0}>{control}</Box>
            </Box>
          ) : (
            title
          )}
          {ws.length === 0 && empty && <Text dimColor>{empty}</Text>}
          {ws.map(w => {
            const isPast = isResetPast(w, now)
            const shownPercent = isPast ? 0 : w.percent
            return (
              <Box key={`${name}-${w.label}`} flexDirection="column">
                <Box flexDirection="row" justifyContent="space-between" columnGap={1}>
                  <Text wrap="truncate-end">{windowName(w)}</Text>
                  <Box flexDirection="row" columnGap={1} flexShrink={0}>
                    {w.resetsAt !== undefined && <Text dimColor>{resetNote(w, now)}</Text>}
                    <Text bold={!isPast} color={isPast ? undefined : limitColor(shownPercent)} dimColor={isPast}>
                      {`${Math.round(shownPercent)}%`}
                    </Text>
                  </Box>
                </Box>
                {bar(`${name}-${w.label}-bar`, shownPercent, isPast ? '#8B949E' : SVG_COLORS[limitColor(shownPercent)])}
              </Box>
            )
          })}
        </Box>
      )
    }

    /** A provider's meters, with how old the reading is once that matters. */
    const limitRow = (p: MeterProvider, name: string, color: string, ws: LimitWindow[], plan?: string, control?: RenderElement, empty?: string) => {
      const hasPast = ws.some(w => isResetPast(w, now))
      const error = p === 'codex' ? lim.codexError : p === 'antigravity' ? lim.antigravityError : undefined
      const retry =
        p === 'antigravity' ? (
          <Button key="lim-agy-retry" label="Retry" plain dimColor onPress={() => void refreshAgyLimits($)} />
        ) : (
          <Button key="lim-codex-retry" label="Retry" plain dimColor onPress={() => void refreshCodexLimits($)} />
        )
      const rowControl = p === 'codex' && ws.length === 0 && !error ? retry : control
      const rowEmpty = ws.length === 0 && error ? '' : empty
      const extra = [plan, readingAge(lim.readAt?.[p], now, hasPast)].filter(Boolean).join(' · ') || undefined
      return (
        <Box key={`lim-row-${p}`} flexDirection="column" marginBottom={Svg ? 1 : 0}>
          {Svg ? limitBars(name, color, ws, extra, rowControl, rowEmpty) : limitText(name, color, ws, extra, rowControl, rowEmpty)}
          {error && (
            <Box key={p === 'antigravity' ? 'lim-agy-err' : 'lim-codex-err'} flexDirection="row" alignItems="center" columnGap={1} flexWrap="wrap">
              <Text dimColor wrap="wrap">{`Live reading failed: ${error}`}</Text>
              {retry}
            </Box>
          )}
        </Box>
      )
    }

    const limitText = (name: string, color: string, ws: LimitWindow[], extra?: string, control?: RenderElement, empty = 'no reading yet') =>
      (isSideBySide && ws.length <= maxWindows) || ws.length === 0 ? (
        <Box key={`lim-${name}`} flexDirection="row" columnGap={2}>
          {nameCell(name, color, true)}
          {ws.length === 0 && empty && <Text dimColor>{empty}</Text>}
          {ws.map(w => limitWindow(name, w))}
          {extra && <Text dimColor>{extra}</Text>}
          {control}
        </Box>
      ) : (
        <Box key={`lim-${name}`} flexDirection="column">
          {ws.map((w, i) => (
            <Box key={`${name}-row-${w.label}`} flexDirection="row" columnGap={1}>
              {nameCell(name, color, i === 0)}
              {limitWindow(name, w)}
              {i === ws.length - 1 && extra && <Text dimColor>{extra}</Text>}
              {i === 0 && control}
            </Box>
          ))}
        </Box>
      )

    // ---- the main conversation's prompt cache ----

    const cv = cacheView(cache, now)
    const tone = toneColor(cv.tone)
    const kw = cv.keepwarm
    const cacheBox = (
      <Box
        key="cache"
        flexDirection="column"
        borderStyle="round"
        borderColor={cv.tone === 'cold' ? 'error' : kw ? 'success' : 'subtle'}
        paddingX={1}
      >
        <Box flexDirection="row" justifyContent="space-between" gap={1}>
          <Box flexDirection="row" gap={1} flexShrink={1} minWidth={0} overflow="hidden">
            <Text bold>Prompt cache</Text>
            <Text bold color={tone} dimColor={cv.tone === 'unknown'} wrap="truncate-end">
              ● {cv.label}
            </Text>
          </Box>
          {cv.tone === 'warm' && !Svg && <Box flexShrink={0}>{meter('ttl', cv.ttlPercent, 'success')}</Box>}
        </Box>
        {cv.tone === 'warm' && bar('ttl-bar', cv.ttlPercent, SVG_COLORS.success)}
        {cv.tone === 'unknown' && (
          <Text dimColor wrap="wrap">
            {cache.isReset
              ? 'Compacted, cleared or switched model: the next turn writes a fresh cache.'
              : 'Shows once this session has sent a request.'}
          </Text>
        )}
        {cache.ctx > 0 && (
          <Box flexDirection="row" columnGap={2} flexWrap="wrap">
            <Text>
              <Text dimColor>context </Text>
              <Text bold>{fmtTokens(cache.ctx)}</Text>
            </Text>
            <Text>
              <Text dimColor>cold re-write </Text>
              <Text bold color={cv.tone === 'cold' ? 'error' : 'warning'}>
                {fmtUsd(cv.coldUsd)}
              </Text>
            </Text>
            <Text>
              <Text dimColor>warm turn </Text>
              <Text bold color="success">
                {fmtUsd(cv.warmUsd)}
              </Text>
            </Text>
          </Box>
        )}
        {kw ? (
          <Text wrap="wrap">
            <Text bold color="success">
              {ICON.keepWarm} keep-warm {fmtDuration(kw.leftMs)}
            </Text>
            <Text dimColor> · {kw.next}</Text>
          </Text>
        ) : (
          <Text dimColor wrap="wrap">
            keep-warm off · {Client ? `drag the ${ICON.keepWarm} slider above` : `press + by ${ICON.keepWarm} above to start it`}
          </Text>
        )}
        {cache.stopped && (
          <Text color="warning" wrap="wrap">
            keep-warm stopped: {cache.stopped}
          </Text>
        )}
        {(cache.pings > 0 || cache.coldWrites.length > 0) && (
          <Text dimColor wrap="wrap">
            {[
              cache.pings ? `${cache.pings} ping${cache.pings === 1 ? '' : 's'} ${fmtUsd(cache.pingUsd)}` : '',
              cache.lastPing ? `last read ${fmtTokens(cache.lastPing.read)}` : '',
              cache.coldWrites.length ? `${cache.coldWrites.length} cold write${cache.coldWrites.length === 1 ? '' : 's'} ${fmtUsd(cv.paid)}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        )}
      </Box>
    )

    // ---- the top row: keep-warm, delegation, settings ----

    // The keep-warm control shares one row with Delegation and Settings: the slider takes the
    // room the buttons leave (from a 10-cell minimum), and the words "Keep warm" show only
    // where the pane is wide; ♨ alone labels it in a narrow one.
    const kwHours = keepWarmHoursOf(kw?.leftMs)
    const kwLabel = cols >= KEEP_WARM_WORDS_FROM ? `${ICON.keepWarm} Keep warm` : ICON.keepWarm
    const keepWarmControls = Client
      ? [
          <Box key="kw-wrap" flexDirection="row" alignItems="center" columnGap={1} flexGrow={1}>
            <Text bold color={kwHours > 0 ? 'success' : undefined}>
              {kwLabel}
            </Text>
            <Client
              key="kw-slider"
              module="./keepwarm-slider.tsx"
              height={1}
              width={SLIDER_MIN_TRACK_COLS + 1 + SLIDER_SHORT_LABEL_COLS}
              flexGrow={1}
              props={{ hours: kwHours, leftText: kw ? fmtDuration(kw.leftMs) : '' }}
            />
          </Box>,
        ]
      : [
          <Box key="kw-fallback" flexDirection="row" alignItems="center" columnGap={1} flexGrow={1}>
            <Text bold color={kwHours > 0 ? 'success' : undefined}>
              {kwLabel}
            </Text>
            <Button key="kw-dec" label="−" onPress={() => void setKeepWarmHours($, kwHours - 1)} />
            <Box minWidth={3} justifyContent="center">
              <Text key="kw-value" bold color={kwHours > 0 ? 'success' : undefined}>
                {kwHours === 0 ? 'Off' : `${kwHours}h`}
              </Text>
            </Box>
            <Button key="kw-inc" label="+" onPress={() => void setKeepWarmHours($, kwHours + 1)} />
            {kwHours > 0 && <Button key="kw-off" label="Off" onPress={() => void setKeepWarmHours($, 0)} />}
          </Box>,
        ]

    // ---- agent cards ----

    const toggle = (id: string) =>
      update($, expanded, ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))
    const toggleFull = (id: string) =>
      update($, fullOutputAtom, ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))
    const toggleDetails = (id: string) =>
      update($, detailsAtom, ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))

    const providerOf = (c: AgentCard) => c.providerName ?? (c.provider === 'codex' ? 'Codex' : c.provider === 'claude' ? 'Claude' : c.provider === 'strata' ? 'Strata' : 'Agent')
    /** Characters a one-line text may have: a phone wraps what others cut at the edge, so there it is cut to fit first. */
    const lineMax = (taken: number) => (e.surface === 'mobile' ? Math.max(12, cols - taken) : cols * 2)
    /** A section's label: small, dim and the same everywhere, so the content under it stands out. */
    const caption = (text: string) => (
      <Text dimColor size="footnote">
        {text}
      </Text>
    )

    /** One step: a mark, the verb in a column of its own, and what it was about on the rest of the line. */
    const stepRow = (key: string, mark: string, markColor: string | undefined, verb: string, target: string, isLive: boolean, extra?: string) => (
      <Box key={key} flexDirection="row">
        <Box width={2} flexShrink={0}>
          <Text color={markColor} dimColor={!markColor}>
            {mark}
          </Text>
        </Box>
        <Box width={10} flexShrink={0}>
          <Text bold={isLive} dimColor={!isLive && markColor !== 'error'} color={markColor === 'error' ? 'error' : undefined} wrap="truncate-end">
            {verb}
          </Text>
        </Box>
        <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
          <Text wrap="truncate-end">{clip(target, lineMax(18))}</Text>
        </Box>
        {extra && (
          <Box flexShrink={0} marginLeft={1}>
            <Text dimColor>{extra}</Text>
          </Box>
        )}
      </Box>
    )

    const card = (c: AgentCard) => {
      const accent = c.accent ?? (c.provider === 'codex' ? CODEX_ACCENT : c.provider === 'strata' ? STRATA_ACCENT : 'claude')
      const isRunning = c.status === 'running'
      const isOpen = isRunning || open.has(c.id)
      const elapsed = fmtElapsed((c.endedAt ?? now) - c.startedAt)
      const glyph = isRunning ? spinner : c.status === 'done' ? '✓' : c.status === 'aborted' ? '■' : '✗'
      const glyphColor = isRunning ? accent : c.status === 'done' ? 'success' : c.status === 'aborted' ? 'warning' : 'error'
      const badWord = c.status === 'error' ? 'Failed' : c.status === 'aborted' ? 'Stopped' : ''
      const provider = providerOf(c)
      const modelText = cardModelName(c, hs)
      const model = modelText.toLowerCase() === provider.toLowerCase() ? '' : modelText
      // A Claude subagent's title is its type and its task: the task is the title, the type goes with who it is.
      const typed = c.provider === 'claude' ? /^(\S+) · (.+)$/s.exec(c.title) : null
      const title = typed?.[2] ?? c.title
      const agentType = typed?.[1] ?? ''

      const head = (line2: RenderElement) => (
        <Box flexDirection="row">
          <Box width={2} flexShrink={0}>
            <Text color={glyphColor}>{glyph}</Text>
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            <Box flexDirection="row" justifyContent="space-between" alignItems="flex-start" columnGap={1}>
              <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
                <Text bold wrap={isOpen ? 'wrap' : 'truncate-end'}>
                  {isOpen ? title : clip(title, lineMax(14))}
                </Text>
              </Box>
              <Box flexDirection="row" columnGap={1} flexShrink={0}>
                <Text dimColor tabular>
                  {elapsed}
                </Text>
                {!isRunning && <Button key={`t-${c.id}`} label={isOpen ? '▾' : '▸'} plain onPress={() => toggle(c.id)} />}
              </Box>
            </Box>
            {line2}
          </Box>
        </Box>
      )
      const who = (
        <Text>
          {badWord && <Text color={glyphColor}>{badWord}</Text>}
          {badWord && <Text dimColor> · </Text>}
          <Text color={accent}>{provider}</Text>
        </Text>
      )

      if (!isOpen) {
        const outcome = clip(cardOutcome(c), lineMax(provider.length + 10))
        return (
          <Box key={c.id} flexDirection="column" paddingX={1}>
            {head(
              <Text wrap="truncate-end">
                {who}
                {model && !(outcome && cols < OUTCOME_ONLY_BELOW) && <Text dimColor>{` · ${model}`}</Text>}
                {outcome && <Text dimColor> · </Text>}
                {outcome && (
                  <Text dimColor={c.status !== 'error'} color={c.status === 'error' ? 'error' : undefined}>
                    {outcome}
                  </Text>
                )}
              </Text>,
            )}
          </Box>
        )
      }

      // ---- now: the one thing a running agent is on ----

      const stale = staleFor(c, now)
      const step = isRunning && c.provider !== 'strata' ? currentStep(c) : undefined
      const phase = c.provider === 'strata' ? c.activity.find(a => a.status === 'running')?.label : undefined
      const thought = isRunning && !step && c.isThinking ? latestThought(c.output) : ''
      const nowWord = c.isMessageOpen
        ? 'Writing its answer'
        : phase && phase !== 'generating'
          ? `${phase[0]!.toUpperCase()}${phase.slice(1)}`
          : c.isThinking
            ? 'Thinking…'
            : c.output || c.activity.length > 0
              ? 'Working…'
              : 'Starting…'
      const nowBlock = isRunning && (
        <Box key={`now-${c.id}`} flexDirection="column">
          {caption('Now')}
          {step ? (
            stepRow(`${c.id}-now`, '›', accent, step.now, step.target, true, step.others > 0 ? `+${step.others} more` : undefined)
          ) : (
            <Box flexDirection="row">
              <Box width={2} flexShrink={0}>
                <Text color={accent}>›</Text>
              </Box>
              <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
                <Text wrap="truncate-end">
                  <Text bold>{nowWord}</Text>
                  {thought && (
                    <Text dimColor italic>
                      {`  ${clip(thought, lineMax(18))}`}
                    </Text>
                  )}
                </Text>
              </Box>
            </Box>
          )}
          {stale && (
            <Box flexDirection="row">
              <Box width={2} flexShrink={0}>
                <Text color="warning">⚠</Text>
              </Box>
              <Box flexGrow={1} flexShrink={1} minWidth={0}>
                <Text color="warning" wrap="wrap">
                  {`Nothing new from Codex for ${fmtElapsed(stale)}. It may be stuck${step ? ' on this step' : ''}.`}
                </Text>
              </Box>
            </Box>
          )}
        </Box>
      )

      // ---- what it did: the totals in words, then the last steps ----

      const tally = cardTally(c)
      const steps = recentSteps(c, DONE_STEPS)
      const doneBlock = (tally.parts.length > 0 || steps.length > 0) && (
        <Box key={`did-${c.id}`} flexDirection="column">
          <Text wrap="wrap">
            {caption(isRunning ? 'Done so far' : 'What it did')}
            {tally.parts.length > 0 && <Text dimColor size="footnote">{` · ${tally.parts.map(p => p.replace(/ /g, '\u00a0')).join(' · ')}${tally.isPartial ? ' in its last steps' : ''}`}</Text>}
            {tally.failed > 0 && <Text color="error" size="footnote">{` · ${tally.failed} failed`}</Text>}
          </Text>
          {steps.map(s => {
            // Still marked running on a card that ended: the step it was cut off in.
            const isCutOff = s.status === 'running'
            return stepRow(
              `${c.id}-${s.id}`,
              s.status === 'error' ? '✗' : isCutOff ? '■' : '✓',
              s.status === 'error' ? 'error' : undefined,
              isCutOff ? s.now : s.past,
              s.target,
              false,
              s.times > 1 ? `×${s.times}` : undefined,
            )
          })}
        </Box>
      )

      // ---- the latest message, or the result; Show all lifts the cap and adds everything before it ----

      const isFull = fullOut.has(c.id)
      const message = messageOf(c)
      const textCols = Math.max(20, cols - 4)
      const shownMessage = clipMessage(message.text, isRunning ? MESSAGE_ROWS : RESULT_ROWS, textCols, message.isTail)
      const parts = outputParts(c.output)
      const hasMore = shownMessage.isCut || parts.length > 1 || (parts[0]?.text.length ?? 0) > message.text.length
      const messageBlock = (message.text || parts.length > 0) && (
        <Box key={`msg-${c.id}`} flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1}>
            {caption(isFull ? 'Everything it wrote' : !message.text ? 'Its reasoning' : isRunning ? 'Latest message' : c.status === 'done' ? 'Result' : 'Last message')}
            {(hasMore || isFull) && <Button key={`out-${c.id}`} label={isFull ? 'Show less' : 'Show all'} plain dimColor onPress={() => void toggleFull(c.id)} />}
          </Box>
          {isFull
            ? parts.map((p, i) => <Markdown key={`${c.id}-o${i}`} text={cardMarkdown(p.text, true)} dimColor={p.isThought} />)
            : shownMessage.text && <Markdown key={`${c.id}-m`} text={cardMarkdown(shownMessage.text)} />}
        </Box>
      )

      // ---- the footer: usage in one quiet line, the technical details behind a button ----

      const t = c.tokens
      const hit = cacheHitPercent(t)
      const tokensIn = t.input + t.cacheRead + t.cacheWrite
      const isSubtotal = (status: AgentCard['aiCreditsStatus']) => (status === 'partial' ? ' (subtotal)' : '')
      const usage = [
        tokensIn + t.output > 0 ? `${fmtTokens(tokensIn)} tokens in · ${fmtTokens(t.output)} out` : '',
        hit !== undefined ? `${Math.round(hit)}% cached` : '',
        c.costUsd !== undefined ? `≈${fmtUsd(c.costUsd)}` : '',
        c.aiCredits !== undefined ? `${fmtCredits(c.aiCredits)} AI credits${isSubtotal(c.aiCreditsStatus)}` : '',
        c.aiCredits === undefined && c.aiCreditsStatus !== undefined ? 'AI credits not reported' : '',
      ].filter(Boolean)
      const details: [string, string][] = [
        ...(c.binary ? [['CLI', c.binary] as [string, string]] : []),
        ...Object.entries(c.modelUsage ?? {}).map(
          ([id, u]): [string, string] => [
            'Model',
            `${id}: in ${fmtTokens(u.tokens.input + u.tokens.cacheRead + u.tokens.cacheWrite)} out ${fmtTokens(u.tokens.output)}${u.aiCredits !== undefined ? ` · ${fmtCredits(u.aiCredits)} AI credits${isSubtotal(u.aiCreditsStatus)}` : ' · credits not reported'}`,
          ],
        ),
        ...(c.runId ? [['Run', c.runId] as [string, string]] : []),
        ...(c.sessionRef ? [['Session', c.sessionRef] as [string, string]] : []),
        ...(c.threadId ? [['Thread', c.threadId] as [string, string]] : []),
      ]
      const hasDetails = detailed.has(c.id)
      const footer = (usage.length > 0 || details.length > 0) && (
        <Box key={`foot-${c.id}`} flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between" alignItems="flex-start" columnGap={1}>
            <Box flexShrink={1} minWidth={0}>
              <Text dimColor size="footnote" wrap="wrap">
                {usage.join(' · ')}
              </Text>
            </Box>
            {details.length > 0 && (
              <Box flexShrink={0}>
                <Button key={`det-${c.id}`} label={hasDetails ? 'Hide details' : 'Details'} plain dimColor onPress={() => void toggleDetails(c.id)} />
              </Box>
            )}
          </Box>
          {hasDetails &&
            details.map(([label, value], i) => (
              <Box key={`${c.id}-d${i}`} flexDirection="row">
                <Box width={9} flexShrink={0}>
                  <Text dimColor size="footnote">
                    {label}
                  </Text>
                </Box>
                <Box flexGrow={1} flexShrink={1} minWidth={0}>
                  <Text dimColor size="footnote" wrap="wrap">
                    {value}
                  </Text>
                </Box>
              </Box>
            ))}
        </Box>
      )

      return (
        <Box key={c.id} flexDirection="column" borderStyle="round" borderColor={isRunning ? accent : c.status === 'error' ? 'error' : 'subtle'} paddingX={1} rowGap="md">
          {head(
            <Box flexDirection="column">
              <Text wrap="wrap">
                {who}
                <Text dimColor>{[agentType, model, c.effort ? `${effortLabel(c.effort).toLowerCase()} effort` : '', c.isExternal ? 'started outside agent-deck' : ''].filter(Boolean).map(x => ` · ${x}`).join('')}</Text>
              </Text>
              {c.reason && (
                <Text key={`why-${c.id}`} wrap="wrap">
                  <Text dimColor>Why: </Text>
                  {c.reason}
                </Text>
              )}
            </Box>,
          )}
          {c.error && (
            <Text color="error" wrap="wrap">
              {c.error}
            </Text>
          )}
          {nowBlock}
          {doneBlock}
          {messageBlock}
          {footer}
        </Box>
      )
    }

    const { used, hasReading } = meterReadings(list, hs, lim, isCodexOn)
    const hasMeter: Record<MeterProvider, boolean> = { ...hasReading, codex: isCodexOn, antigravity: hasReading.antigravity || lim.antigravityError !== undefined }
    const shown = new Set(METER_PROVIDERS.map(m => m.id).filter(x => hasMeter[x] && isMeterShown(meters, x, used)))


    const running = list.filter(c => c.status === 'running')
    const finished = list.filter(c => c.status !== 'running').reverse()
    const totalCost = list.reduce((s, c) => s + (c.costUsd ?? 0), 0)

    // ---- usage limits: a header that folds them, switches the view and refreshes them ----

    const LIMIT_VIEWS: { value: MeterChoice['mode']; label: string }[] = [
      { value: 'all', label: 'All' },
      { value: 'session', label: 'Used here' },
      { value: 'selected', label: 'Selected' },
    ]
    const meterData: Record<MeterProvider, { color: string; windows: LimitWindow[]; plan?: string }> = {
      claude: { color: 'claude', windows: lim.claude, plan: undefined },
      antigravity: { color: AGY_ACCENT, windows: lim.antigravity ?? [], plan: undefined },
      codex: { color: CODEX_ACCENT, windows: lim.codex, plan: lim.codexPlan },
      copilot: { color: COPILOT_ACCENT, windows: lim.copilot ?? [], plan: lim.copilotPlan },
    }
    // Each provider's windows as they show: the 5-hour before the weekly, and Antigravity's by its view.
    const limitProviders = METER_PROVIDERS.map(({ id, name }) => ({ p: id, name, ...meterData[id], windows: shownWindows(id, meterData[id].windows, meters.agyView) })).filter(x => shown.has(x.p))
    const agyView = meters.agyView ?? 'basic'
    const agyIndex = Math.max(0, AGY_VIEWS.findIndex(v => v.value === agyView))
    const agyControl = Select ? (
      <Select key="lim-agy-view" options={AGY_VIEWS} value={agyView} onSelect={v => void saveMeters($, { ...meters, agyView: v as AgyView })} />
    ) : (
      <Button
        key="lim-agy-view"
        label={AGY_VIEWS[agyIndex]!.label}
        plain
        dimColor
        onPress={() => void saveMeters($, { ...meters, agyView: AGY_VIEWS[(agyIndex + 1) % AGY_VIEWS.length]!.value })}
      />
    )
    const isCollapsed = meters.isCollapsed === true
    const viewIndex = Math.max(0, LIMIT_VIEWS.findIndex(v => v.value === meters.mode))
    const summary = limitSummary(limitProviders.filter(x => x.windows.length > 0), now)
    const limitsBlock = Object.values(hasMeter).some(Boolean) && (
      <Box key="limits" flexDirection="column" marginTop={1} marginBottom={Svg ? 0 : 1}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={1} flexWrap="wrap">
          <Button
            key="lim-toggle"
            label={`${isCollapsed ? '▸' : '▾'} Usage limits`}
            plain
            onPress={() => void saveMeters($, { ...meters, isCollapsed: !isCollapsed })}
          />
          <Box flexDirection="row" alignItems="center" columnGap={1} flexShrink={0}>
            {Select ? (
              <Select key="lim-view" options={LIMIT_VIEWS} value={meters.mode} onSelect={v => void saveMeters($, { ...meters, mode: v as MeterChoice['mode'] })} />
            ) : (
              <Button
                key="lim-view"
                label={LIMIT_VIEWS[viewIndex]!.label}
                plain
                dimColor
                onPress={() => void saveMeters($, { ...meters, mode: LIMIT_VIEWS[(viewIndex + 1) % LIMIT_VIEWS.length]!.value })}
              />
            )}
            <Button key="lim-refresh" label={lim.isRefreshing ? '↻ Refreshing…' : '↻ Refresh'} plain dimColor onPress={() => void refreshAllLimits($)} />
          </Box>
        </Box>
        {limitProviders.length === 0 && (
          <Text dimColor wrap="wrap">
            {meters.mode === 'selected' ? 'None selected: pick them under Settings → Usage meters.' : 'Nothing used here has a reading yet.'}
          </Text>
        )}
        {isCollapsed ? (
          summary.length > 0 ? (
            <Text key="lim-summary" wrap="wrap">
              {summary.map((x, i) => (
                <Text key={`lim-sum-${x.name}`}>
                  {i > 0 && <Text dimColor> · </Text>}
                  <Text dimColor>{x.name} </Text>
                  {x.percent === undefined ? (
                    <Text dimColor>0%</Text>
                  ) : (
                    <Text bold color={limitColor(x.percent)}>{`${Math.round(x.percent)}%`}</Text>
                  )}
                </Text>
              ))}
            </Text>
          ) : (
            limitProviders.length > 0 && <Text dimColor>no reading yet</Text>
          )
        ) : (
          limitProviders.map(x =>
            x.p === 'antigravity'
              ? limitRow(x.p, x.name, x.color, x.windows, x.plan, agyControl, 'Nothing in this view: pick All to see every window.')
              : limitRow(x.p, x.name, x.color, x.windows, x.plan),
          )
        )}
      </Box>
    )

    const paneCtx: Ctx = { delegation: delegationState, harnesses: hs, isCodexOn, codexModels: codexFound?.chosen?.models ?? [], codexDefault: codexDefaults.model, rows: ratingRows(ratings) }
    // One line per limited plan, in the order of `limitedPlans`, which knows how bad each is.
    const paneEntries = delegationState.isOn ? catalogue(paneCtx).entries : []
    const lowPlans = delegationState.isOn ? limitedPlans(paneCtx, paneEntries, states, now) : []
    const limitLines = lowPlans.length ? paneLimitLines(paneCtx, paneEntries, states, now) : []
    const stepName = PRIORITY_NAMES[delegationState.priority]
    // A narrow pane drops the word while it is on, as Keep warm does: the step and the highlight say it.
    const delegationText = !delegationState.isOn ? 'Delegation off' : cols >= KEEP_WARM_WORDS_FROM ? `Delegation · ${stepName}` : stepName

    return (
      <Box flexDirection="column" gap={0}>
        <Box flexDirection="row" justifyContent="flex-end" alignItems="center" columnGap={1} rowGap={0} flexWrap="wrap" marginBottom={1}>
          {keepWarmControls}
          <Button
            key="d-toggle-main"
            label={delegationState.isOn ? `Delegation is on, ${stepName}: turn it off` : 'Delegation is off: turn it on'}
            variant={delegationState.isOn ? 'primary' : undefined}
            onPress={() => void changeDelegation($, d => ({ ...d, isOn: !delegationState.isOn }))}
          >
            {`${ICON.delegation} ${delegationText}`}
          </Button>
          <Button
            key="h-open"
            label={`${ICON.settings} Settings`}
            onPress={() => void openSettings($)}
          />
        </Box>
        {cacheBox}
        {limitsBlock}
        {limitLines.length > 0 && (
          <Box key="delegation-limits" flexDirection="column" marginBottom={1}>
            {limitLines.map((line, i) => {
              // The plan and its state stand out; what Claude does about it follows quietly.
              const head = line.slice(0, line.indexOf('.') + 1)
              const color = lowPlans[i]?.level === 'usedUp' ? 'error' : 'warning'
              return (
                <Box key={`d-limit-row-${i}`} flexDirection="row">
                  <Box width={2} flexShrink={0}>
                    <Text color={color}>⚠</Text>
                  </Box>
                  <Box flexGrow={1} flexShrink={1} minWidth={0}>
                    <Text key={`d-limit-${i}`} wrap="wrap">
                      <Text color={color}>{head}</Text>
                      <Text dimColor>{line.slice(head.length)}</Text>
                    </Text>
                  </Box>
                </Box>
              )
            })}
          </Box>
        )}
        {list.length === 0 && <Text dimColor>No subagents yet. Codex, Claude and harness runs appear here.</Text>}
        {running.length > 0 && (
          <Box key="cards-running" flexDirection="column" rowGap="md">
            {running.map(card)}
          </Box>
        )}
        {finished.length > 0 && (
          <Box marginTop={1} paddingX={1}>
            <Text dimColor>
              Finished · {finished.length}
              {totalCost > 0 ? ` · ≈$${totalCost.toFixed(2)} API-equivalent` : ''}
            </Text>
          </Box>
        )}
        {finished.length > 0 && (
          <Box key="cards-finished" flexDirection="column" rowGap="md" marginTop="md">
            {finished.map(card)}
          </Box>
        )}
        {foreignCodex.length > 0 && (
          <Box key="codex-foreign" flexDirection="row" alignItems="center" columnGap={1} flexWrap="wrap" marginTop={1} paddingX={1}>
            <Text dimColor>{`Codex ran ${foreignCodex.length === 1 ? 'once' : `${foreignCodex.length} times`} elsewhere`}</Text>
            <Button key="codex-foreign-show" label="Show here" plain dimColor onPress={() => void showForeignCodex($)} />
          </Box>
        )}
      </Box>
    )
  })

  // ---- settings: their own pane beside the deck ----

  on('ui.render', { component: 'Pane', requestId: SETTINGS_PANE }, async ($, e) => renderSettings($, e, false))
}
