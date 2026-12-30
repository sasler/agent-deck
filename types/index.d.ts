export type Provider = 'codex' | 'claude' | 'strata' | 'harness'

/** How a harness's stdout is read. */
export type HarnessParser = 'codex' | 'copilot' | 'opencode' | 'gemini' | 'antigravity' | 'cursor' | 'claude' | 'text'

/** The API a harness's CLI sends its model calls to, instead of the CLI's own service (BYOK). */
export type HarnessProvider = {
  type: 'openai' | 'azure' | 'anthropic'
  /** The endpoint, for example https://openrouter.ai/api/v1 or http://127.0.0.1:11434/v1. */
  baseUrl: string
  /** Kept in agent-deck's settings as plain text; never written into a run's files or shown in its command. */
  apiKey?: string
  /** Copilot only: the OpenAI wire format, completions (the default) or responses. */
  wireApi?: 'completions' | 'responses'
  /** Copilot only: transport for the Responses API. */
  transport?: 'http' | 'websockets'
  /** Copilot only: a known base model for tool support and token limits. */
  modelId?: string
  /** Copilot only: deployment or fine-tuned model name sent to the API. */
  wireModel?: string
}

/** One model a harness can run, as its CLI or API reported it. */
export type HarnessModel = { id: string; name?: string; note?: string }

/** A CLI agent agent-deck can start, as the person set it up in the Harnesses view. */
export type Harness = {
  /** Lowercase, letters, digits and dashes: what `agent_run` names. */
  id: string
  name: string
  /** A theme color name or #rrggbb. */
  color: string
  command: string
  /**
   * The arguments, shell-like: quotes group words. {prompt}, {model}, {session}, {cwd} and
   * {effort} are filled in; a word whose placeholder is empty is left out with the flag before it.
   */
  args: string
  model?: string
  /** Copilot Auto routing preference; the CLI validates account availability. */
  autoTier?: string
  /** Copilot's session-wide soft limit, including subagents; at least 30 credits. */
  maxAiCredits?: number
  parser: HarnessParser
  /** Set: the CLI runs against this API. Copilot and Claude Code read it from environment variables. */
  provider?: HarnessProvider
  /** The models it last reported, from List models in the edit form. */
  models?: HarnessModel[]
  isEnabled: boolean
  /** The preset it came from, if any. */
  preset?: string
}

export type Effort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** The delegation slider: 1 lowest cost … 5 most intelligent. */
export type Priority = 1 | 2 | 3 | 4 | 5

/** A subscription, or pay per use. */
export type Billing = 'plan' | 'api'

/** What the person set for one model: their note, their coding score and their rating match. */
export type ModelSettings = { note?: string; coding?: number; ratingId?: string | null }

/** Delegation: whether Claude may start agents by itself, and with what. */
export type Delegation = {
  isOn: boolean
  priority: Priority
  /** 'claude', 'codex' or a harness id -> the ticked model ids. Missing: the default model (Claude: all families). */
  picks: Record<string, string[]>
  /** Plain sentences, which come before Claude's own choice. */
  rules: string[]
  /** How full a plan is when work moves to another. */
  lowAt: 80 | 90 | 95
  /** Overrides what agent-deck takes a source's billing to be. */
  billing?: Record<string, Billing>
  /** The highest effort Claude goes to unasked. */
  maxEffort: Effort
  /** The same per source. */
  maxEffortFor?: Record<string, Effort>
  /** By model key. */
  models: Record<string, ModelSettings>
}

/** One model's scores and prices: OpenRouter's, with Artificial Analysis's per-effort figures where a key is set. */
export type RatingRow = {
  id: string
  name: string
  /** OpenRouter's intelligence score, at highest effort. */
  int?: number
  coding?: number
  /** US$ per million tokens. */
  priceIn?: number
  priceOut?: number
  /** AA's overall score where it states no effort. */
  aaInt?: number
  efforts?: Partial<Record<Effort, { int?: number; cost?: number }>>
}

/** One row of AA's own list: a model at one effort. */
export type AaRow = { id: string; name: string; slug?: string; effort?: Effort; int?: number; cost?: number }

/** ratings.json: each source's last good rows and when they were fetched. */
export type Ratings = {
  openRouter?: { at: number; rows: RatingRow[] }
  aa?: { at: number; rows: AaRow[] }
}

/** The ratings as the settings pane shows them. The key itself is never here. */
export type RatingsState = Ratings & {
  hasKey: boolean
  isRefreshing?: boolean
  /** Which source failed at the last Refresh, and why. */
  errors?: string[]
}

/** A usage window that is low or used up. */
export type LimitState = { provider: MeterProvider; level: 'low' | 'usedUp'; window: LimitWindow }
export type LimitStates = Record<string, LimitState>

/** The settings' view of the usage record. */
export type UsageRecordState = { isOn: boolean; dir?: string; isConfirming?: boolean; error?: string }

/** The delegation settings tab's own view state: what is open. */
export type DelegationUi = {
  /** The model whose note, score and match show: "source|model". */
  open?: string
  /** Whether that model's list of matches shows. */
  isMatching?: boolean
  /** The source whose billing and highest effort show. */
  more?: string
  /** The source whose long list of models to add shows. */
  adding?: string
  /** Whether the field for a first or a new Artificial Analysis key shows. */
  isReplacingKey?: boolean
  /** Whether the note and the limits message show in full. */
  isToldOpen?: boolean
}

/** An unmatched Codex rollout started outside this session's known roots. */
export type ForeignCodexRun = { thread: string; cwd: string; ts: number }

/** The settings pane's sections, one tab each. */
export type SettingsSection = 'harnesses' | 'delegation' | 'meters'

/** What settings show: nothing (the deck), a section's list, Codex's settings, or the form that adds or edits a harness. */
export type HarnessView =
  | { mode: 'cards' }
  | { mode: 'list' }
  | { mode: 'codex' }
  | {
      mode: 'edit'
      draft: Harness
      originalId?: string
      error?: string
      /** List models: asking, or what went wrong. */
      modelsState?: 'loading' | { error: string }
      /** Other… was picked: the model is typed rather than chosen from the list. */
      isTypingModel?: boolean
    }

export type AgentStatus = 'running' | 'done' | 'error' | 'aborted'

export type Activity = {
  id: string
  label: string
  status: 'running' | 'done' | 'error'
  /** A Codex script cell whose own steps are listed: it is neither shown nor counted itself. */
  isWrapper?: boolean
}

/** How many steps of each kind an agent has taken, and how many of them failed. */
export type StepCounts = Partial<Record<'command' | 'edit' | 'read' | 'search' | 'web' | 'image' | 'agent' | 'tool' | 'failed', number>>

export type Tokens = {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  reasoning: number
}

export type CopilotModelUsage = {
  tokens: Tokens
  aiCredits?: number
  aiCreditsStatus?: 'complete' | 'partial' | 'unavailable'
}

export type AgentCard = {
  id: string
  provider: Provider
  title: string
  model: string
  effort?: string
  /** Why Claude chose this agent, in one line. */
  reason?: string
  /** The kind of work Claude named, for the usage record. */
  kind?: string
  status: AgentStatus
  startedAt: number
  endedAt?: number
  /** Streamed text, newest last, capped. */
  output: string
  isThinking: boolean
  /** The last steps, oldest first, capped. */
  activity: Activity[]
  /** Totals over every step, also those no longer in `activity`; absent on cards saved before 0.21.0. */
  counts?: StepCounts
  /** The latest message by itself, without reasoning, capped from its start; absent on cards saved before 0.21.0. */
  lastMessage?: string
  /** Text is streaming into `lastMessage`. */
  isMessageOpen?: boolean
  tokens: Tokens
  /** API-equivalent estimate in USD; absent where no price is known. */
  costUsd?: number
  /** Codex thread id, to resume a run. */
  threadId?: string
  /** agent-deck run id when started through the codex tool. */
  runId?: string
  /** Started outside the codex tool (Bash, terminal, Codex app). */
  isExternal?: boolean
  /** A harness card: which harness, its name and color as they were at start. */
  harness?: string
  providerName?: string
  accent?: string
  /** The harness's own session id, to resume it. */
  sessionRef?: string
  /** Copilot's AI credits used (its nano AI units / 10^9). */
  aiCredits?: number
  aiCreditsStatus?: 'complete' | 'partial' | 'unavailable'
  /** Reported usage by concrete model, including Fusion phases and subagents. */
  modelUsage?: Record<string, CopilotModelUsage>
  /** The CLI a run started with, e.g. "codex-cli 0.170.0 · C:\\...\\codex.cmd". */
  binary?: string
  /** Epoch ms of the last rollout line a Codex card got. */
  lastEventAt?: number
  /** Byte offset in the Codex rollout file already processed, so reopening does not duplicate output. */
  rolloutOffset?: number
  error?: string
}

/** The Codex CLIs agent-deck found and the one runs start with. */
export type CodexBin = {
  candidates?: { path: string; version?: string; models?: string[]; viaNpm?: boolean; isGlobalNpm?: boolean; package?: string; error?: string }[]
  chosen?: { path: string; version?: string; models?: string[]; viaNpm?: boolean; isGlobalNpm?: boolean; package?: string }
  latest?: string
  override?: string
  /** The override came from CODEX_PATH, not the settings. */
  isEnvOverride?: boolean
  updateError?: string
  at?: number
  isChecking?: boolean
  isUpdating?: boolean
}

/** Installed and latest CLI version info for one harness, from bin/cli-versions.mjs. */
export type HarnessVersion = {
  version?: string
  latest?: string
  viaNpm?: boolean
  isGlobalNpm?: boolean
  package?: string
  path?: string
  error?: string
  updateNote?: string
}

/** Installed and latest CLI versions for the enabled harnesses. */
export type HarnessVersions = {
  at?: number
  isChecking?: boolean
  results: Record<string, HarnessVersion>
}

export type HarnessUpdatePhase = 'confirm' | 'updating' | 'checking' | 'failed'

/** Per-card CLI update confirmation, progress and error state (keyed by harness id or 'codex'). */
export type HarnessUpdateState = {
  phase: HarnessUpdatePhase
  display: string
  error?: string
  target?: string
}

export type LimitWindow = {
  /** Short tag for the one-line meter: 5h, 7d, mo. */
  label: string
  /** Full name for the bar meter; absent, one is made from the label. */
  name?: string
  percent: number
  /** Epoch milliseconds. */
  resetsAt?: number
  /** A stable model-group key where a provider has groups: Antigravity's gemini, argon or other, from agy's bucket ids. */
  group?: string
  /** The window's length as a stable key: 5h, 7d, or the provider's own. */
  span?: string
}

export type CodexLimitSource = 'live' | 'rollout'

export type Limits = {
  codex: LimitWindow[]
  claude: LimitWindow[]
  codexPlan?: string
  /** Where Codex's reading came from: live from `codex app-server`, or a fallback session file. */
  codexSource?: CodexLimitSource
  /** Why the last live Codex limits read failed; absent once a live read succeeds. */
  codexError?: string
  /** Copilot's monthly AI credits, read with `gh api copilot_internal/user`. */
  copilot?: LimitWindow[]
  copilotPlan?: string
  /** Antigravity's weekly and 5-hour limits, per model group, from `agy usage`. */
  antigravity?: LimitWindow[]
  /** Why the last Antigravity read failed; absent once one succeeds. */
  antigravityError?: string
  /** When each provider's reading was taken, epoch ms; a rollout fallback uses the time of the rollout line. */
  readAt?: Partial<Record<MeterProvider, number>>
  /** Refresh was pressed and the readings are being taken again. */
  isRefreshing?: boolean
}

export type MeterProvider = 'claude' | 'codex' | 'copilot' | 'antigravity'

/** Which usage meters the pane shows. */
export type MeterChoice = {
  /** all: every provider with a reading; session: those used in this session; selected: the list below. */
  mode: 'all' | 'session' | 'selected'
  selected: MeterProvider[]
  /** The usage limits are folded into one line. */
  isCollapsed?: boolean
  /** Which Antigravity windows show: Gemini's (basic, the default), Gemini's and Argon's, or all. */
  agyView?: AgyView
}

export type AgyView = 'basic' | 'gemini' | 'all'

export type CachePing = {
  at: number
  read: number
  write: number
  usd?: number
  isWarm: boolean
}

export type ColdWrite = { at: number; tokens: number; usd?: number }

/** The main conversation's prompt cache, as agent-deck tracks it. */
export type CacheState = {
  sid: string
  model?: string
  /** Context tokens the next request re-sends. */
  ctx: number
  ttlMs: number
  /** Epoch ms of the last main-thread request (or warm ping); 0 before the first. */
  lastRequestAt: number
  /** Compaction, /clear or a model switch: the next request writes the cache afresh. */
  isReset: boolean
  /** Keep-warm window end, epoch ms; 0 when off. */
  deadline: number
  /** Ping period override in ms; 0 for the default. */
  every: number
  /** Why keep-warm stopped by itself. */
  stopped?: string
  lastPing?: CachePing
  pings: number
  pingUsd: number
  retries: number
  isWaitingForTurn: boolean
  guard: 'refuse' | 'warn' | 'off'
  /** The lastRequestAt a refused cold send was refused at; the resend goes through. */
  ackedAt: number
  /** The cold send the guard held back, for the band's Send anyway button; absent when it had attachments. */
  held?: { text: string; usd?: number }
  /** A held send that Send anyway just submitted, shown in the band until its turn ends. */
  sending?: { text: string; at: number; tokens: number }
  coldWrites: ColdWrite[]
  /** Message count of the last main request, to spot a compaction. */
  transcript: number
}

declare module 'claude-code' {
  interface PluginState {
    'agent-deck': {
      agents: AgentCard[]
      limits: Limits
      /** Which optional providers have a usage reading; changes only when one gains or loses it. */
      limitReadings: { copilot: boolean; antigravity: boolean }
      expanded: string[]
      /** Cards whose output shows in full, not just its last lines. */
      fullOutput: string[]
      /** Cards whose technical details show: the CLI, usage by model, ids. */
      detailsOpen: string[]
      tick: number
      cache: CacheState
      harnesses: Harness[]
      harnessView: HarnessView
      /** The settings tab that shows. */
      settingsSection: SettingsSection
      /** Settings draw in the main pane, because a second pane could not open. */
      settingsInline: boolean
      /** Model picker group path and search text, keyed `h` for the edit view and `d-<source>` for delegation's Add a model. */
      modelPicker: Record<string, { group?: string[]; filter?: string }>
      /** Harness id → whether its command was found on PATH. */
      found: Record<string, boolean>
      /** Whether the built-in Codex (codex tools, live view, usage meters) is on. */
      codexEnabled: boolean
      /** The Codex CLIs found and the one runs start with. */
      codexBin: CodexBin
      /** Installed and latest CLI versions for the enabled harnesses. */
      harnessVersions: HarnessVersions
      /** Per-card CLI update confirmation, progress and error state (keyed by harness id or 'codex'). */
      harnessUpdates: Record<string, HarnessUpdateState>
      meters: MeterChoice
      delegation: Delegation
      ratings: RatingsState
      /** The plans that are low or used up; written only when that changes. */
      limitStates: LimitStates
      delegationUi: DelegationUi
      usageRecord: UsageRecordState
      /** Run keys whose completion reports were already accepted in this session, for receiver-side dedup across reloads. */
      deliveredRuns: string[]
      /** Codex runs seen outside this session's roots since the watcher started, offered via "Show here". */
      foreignCodex: ForeignCodexRun[]
    }
  }
}
