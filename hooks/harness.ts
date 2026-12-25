import type { ToolSpec } from 'claude-code'

import type { Activity, AgentCard, AgyView, CodexLimitSource, CopilotModelUsage, Harness, HarnessModel, HarnessParser, HarnessProvider, LimitWindow, Limits, MeterProvider, RouteFallback, RouteTarget, Routing, StepCounts, TaskRoute, Tokens } from '../types'

// ---------- presets ----------

export type Preset = Omit<Harness, 'isEnabled' | 'preset'> & { note: string; vendor?: string }

/** CLIs agent-deck knows how to read. Each one's args run it headless, printing JSON events. */
export const PRESETS: Preset[] = [
  {
    id: 'copilot',
    name: 'Copilot',
    vendor: 'GitHub',
    color: '#8957E5',
    command: 'copilot',
    args: '-p {prompt} --output-format json --allow-all-tools --model {model} --resume {session}',
    parser: 'copilot',
    note: 'GitHub Copilot CLI. --allow-all-tools lets it run any tool without asking; narrow it with --allow-tool/--deny-tool.',
  },
  {
    id: 'copilot-api',
    name: 'Copilot (own API)',
    vendor: 'GitHub',
    color: '#6E40C9',
    command: 'copilot',
    args: '-p {prompt} --output-format json --allow-all-tools --model {model} --resume {session}',
    parser: 'copilot',
    provider: { type: 'openai', baseUrl: '' },
    note:
      "GitHub Copilot CLI's agent, with its model calls sent to your own API instead of GitHub (BYOK): OpenRouter, OpenAI, Azure, Anthropic, " +
      'or a local Ollama, vLLM or LM Studio. The model must support tool calls and streaming. Set the default model to the id the API expects.',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    vendor: 'open source',
    color: '#F59E0B',
    command: 'opencode',
    args: 'run --format json --model {model} --session {session} {prompt}',
    parser: 'opencode',
    note: 'OpenCode. Model as provider/model, for example github-copilot/gpt-6.1.',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    vendor: 'Google',
    color: '#4285F4',
    command: 'gemini',
    args: '-p {prompt} --output-format stream-json --yolo --model {model} --resume {session}',
    parser: 'gemini',
    note: 'Gemini CLI. --yolo approves every tool call.',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    vendor: 'Google',
    color: '#3186FF',
    command: 'agy',
    args: '--output-format stream-json --disable-slash-commands --dangerously-skip-permissions --model {model} --conversation {session} -p {prompt}',
    parser: 'antigravity',
    note:
      "Google Antigravity CLI (agy). Sign in once by running agy in a terminal. --dangerously-skip-permissions approves every tool call; " +
      'swap it for --mode accept-edits to allow edits only, or --mode plan to keep it read-only.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    vendor: 'Cursor',
    color: '#9CA3AF',
    command: 'cursor-agent',
    args: '-p {prompt} --output-format stream-json --force --model {model} --resume {session}',
    parser: 'cursor',
    note: 'Cursor Agent CLI. --force allows commands without asking.',
  },
  {
    id: 'claude-cli',
    name: 'Claude Code',
    vendor: 'Anthropic',
    color: 'claude',
    command: 'claude',
    args: '-p {prompt} --output-format stream-json --verbose --model {model} --resume {session}',
    parser: 'claude',
    note: 'A separate Claude Code process, with its own context and permissions.',
  },
  {
    id: 'custom',
    name: 'Custom',
    color: '#14B8A6',
    command: '',
    args: '{prompt}',
    parser: 'text',
    note: 'Any CLI: its output shows as text, without tokens or cost.',
  },
]

export const PARSERS: { value: HarnessParser; label: string }[] = [
  { value: 'copilot', label: 'Copilot JSON' },
  { value: 'opencode', label: 'OpenCode JSON' },
  { value: 'gemini', label: 'Gemini stream-json' },
  { value: 'antigravity', label: 'Antigravity stream-json' },
  { value: 'cursor', label: 'Cursor stream-json' },
  { value: 'claude', label: 'Claude stream-json' },
  { value: 'text', label: 'Plain text' },
]

export const fromPreset = (p: Preset, taken: readonly string[] = []): Harness => {
  let id = p.id === 'custom' ? 'custom' : p.id
  for (let i = 2; taken.includes(id); i++) id = `${p.id}-${i}`
  const { note: _note, vendor: _vendor, ...rest } = p
  return { ...rest, id, isEnabled: true, preset: p.id }
}

/** Vendor per preset id (including built-in Codex); absent for custom harnesses. */
export const PRESET_VENDORS: Readonly<Record<string, string>> = {
  'codex-builtin': 'OpenAI',
  ...Object.fromEntries(PRESETS.filter(p => p.vendor).map(p => [p.id, p.vendor!])),
}

/** Full product name per preset id (including built-in Codex). */
export const PRESET_PRODUCTS: Readonly<Record<string, string>> = {
  'codex-builtin': 'OpenAI Codex',
  copilot: 'GitHub Copilot',
  'copilot-api': 'GitHub Copilot',
  opencode: 'OpenCode',
  gemini: 'Google Gemini',
  antigravity: 'Google Antigravity',
  cursor: 'Cursor Agent',
  'claude-cli': 'Anthropic Claude Code',
}

/** Known npm package per preset for latest-version lookups; absent where no npm package applies. */
export const PRESET_NPM_PACKAGES: Readonly<Record<string, string>> = {
  copilot: '@github/copilot',
  'copilot-api': '@github/copilot',
  opencode: 'opencode-ai',
  gemini: '@google/gemini-cli',
  'claude-cli': '@anthropic-ai/claude-code',
}

/** The vendor behind a harness's preset (e.g. "GitHub", "Google", "open source"); undefined for custom harnesses. */
export const harnessVendor = (h: Pick<Harness, 'preset'>): string | undefined =>
  h.preset ? PRESET_VENDORS[h.preset] : undefined

/** Full product name for a harness (e.g. "GitHub Copilot", "OpenAI Codex"); falls back to the harness's own name. */
export const productName = (h: Pick<Harness, 'preset'> & { name?: string }): string =>
  (h.preset && PRESET_PRODUCTS[h.preset]) || h.name || ''

/**
 * The name a harness's Settings card shows. A harness that keeps its preset's name shows the full
 * product name ("GitHub Copilot"); a renamed one shows its own name, with the product beside it
 * unless the name already says it.
 */
export const harnessTitle = (h: Pick<Harness, 'preset' | 'name'>): { title: string; product?: string } => {
  const name = h.name.trim()
  const product = h.preset ? PRESET_PRODUCTS[h.preset] : undefined
  if (!product) return { title: name || h.preset || '' }
  const presetName = PRESETS.find(p => p.id === h.preset)?.name
  // "Copilot (own API)" keeps its "(own API)": it tells the two Copilot presets apart.
  if (!name || name === presetName) return { title: product + (presetName?.match(/\s*\([^)]*\)$/)?.[0] ?? '') }
  return name.toLowerCase().includes(product.toLowerCase()) ? { title: name } : { title: name, product }
}

/**
 * The harness id a Settings card shows, only where the card does not already make it plain:
 * a second copy of a preset ("copilot-2"), or a custom harness whose id is not its name.
 */
export const harnessIdHint = (h: Pick<Harness, 'id' | 'preset' | 'name'>): string | undefined => {
  if (h.preset && h.preset !== 'custom') return h.id === h.preset ? undefined : h.id
  return h.id === h.name.trim().toLowerCase() ? undefined : h.id
}

/** "copilot 1.0.125": a CLI's command and installed version; "checking…" while a check runs and none is known yet. */
export const cliVersionLabel = (command: string, version: string | undefined, isChecking?: boolean): string =>
  [command.trim(), version ?? (isChecking ? 'checking…' : '')].filter(Boolean).join(' ')

/** Known npm package for a harness's preset, used to check for updates when not installed via npm. */
export const harnessNpmPackage = (h: Pick<Harness, 'preset'>): string | undefined =>
  h.preset ? PRESET_NPM_PACKAGES[h.preset] : undefined

// ---------- your own API (BYOK) ----------

export const PROVIDER_TYPES: { value: HarnessProvider['type']; label: string }[] = [
  { value: 'openai', label: 'OpenAI-compatible' },
  { value: 'azure', label: 'Azure OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
]

/** The CLIs that can be pointed at another API, and the provider types each accepts. */
const PROVIDER_SUPPORT: Partial<Record<HarnessParser, readonly HarnessProvider['type'][]>> = {
  copilot: ['openai', 'azure', 'anthropic'],
  claude: ['anthropic'],
}

export const providerTypesFor = (parser: HarnessParser): readonly HarnessProvider['type'][] => PROVIDER_SUPPORT[parser] ?? []

/** The environment that points a harness's CLI at its provider; empty without one. */
export const providerEnv = (h: Pick<Harness, 'parser' | 'provider' | 'model'>, model?: string): Record<string, string> => {
  const p = h.provider
  if (!p?.baseUrl.trim()) return {}
  const env: Record<string, string> = {}
  const put = (k: string, v?: string) => {
    if (v?.trim()) env[k] = v.trim()
  }
  if (h.parser === 'copilot') {
    // Copilot's Anthropic client appends /v1 itself.
    const baseUrl = p.type === 'anthropic'
      ? p.baseUrl.trim().replace(/\/+$/, '').replace(/^(https?:\/\/[^/?#]+(?:\/[^/?#]+)*)\/v1$/, '$1')
      : p.baseUrl
    put('COPILOT_PROVIDER_BASE_URL', baseUrl)
    put('COPILOT_PROVIDER_TYPE', p.type)
    put('COPILOT_PROVIDER_API_KEY', p.apiKey)
    if (p.type !== 'anthropic') {
      put('COPILOT_PROVIDER_WIRE_API', p.wireApi)
      if (p.wireApi === 'responses') put('COPILOT_PROVIDER_TRANSPORT', p.transport)
    }
    if (!model || !h.model || model === h.model) {
      put('COPILOT_PROVIDER_MODEL_ID', p.modelId)
      put('COPILOT_PROVIDER_WIRE_MODEL', p.wireModel)
    }
    put('COPILOT_MODEL', model)
  } else if (h.parser === 'claude') {
    put('ANTHROPIC_BASE_URL', p.baseUrl)
    put('ANTHROPIC_API_KEY', p.apiKey)
    put('ANTHROPIC_MODEL', model)
  }
  return env
}

// ---------- which models a harness can run ----------

/** Claude Code takes these aliases and full ids; it has no command that lists them. A family's newest version comes first. */
const CLAUDE_MODELS: HarnessModel[] = [
  { id: 'opus', note: 'alias' },
  { id: 'sonnet', note: 'alias' },
  { id: 'haiku', note: 'alias' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2' },
  { id: 'claude-opus-5-6', name: 'Opus 5.6' },
  { id: 'claude-sonnet-5-6', name: 'Sonnet 5.6' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5' },
  { id: 'claude-opus-5-5', name: 'Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5' },
]

/** What a Claude subagent takes (the Agent tool's model: a family), named by the version it runs now. */
export const SUBAGENT_MODELS: HarnessModel[] = CLAUDE_MODELS.filter(m => m.name)
  .map(m => ({ id: m.name!.split(' ')[0]!.toLowerCase(), name: m.name }))
  .filter((m, i, all) => all.findIndex(x => x.id === m.id) === i)

/** The raw models a task's route can pick from: a harness's last list, the chosen Codex's, or Claude's families. */
export const routeModels = (target: string, h: Harness | undefined, codexModels: readonly string[] = []): HarnessModel[] =>
  target === 'claude' ? SUBAGENT_MODELS : target === 'codex' ? codexModels.map(id => ({ id })) : (h?.models ?? [])

/** The models a task's route can pick from: a harness's last list, the chosen Codex's, or Claude's families. */
export const routeModelChoices = (target: string, h: Harness | undefined, codexModels: readonly string[] = []): RouteModelChoice[] =>
  routeModels(target, h, codexModels).map(routeChoice)

/** One model a route offers: its display name as the label; its id and note, where they add something, as the detail. */
export type RouteModelChoice = { value: string; label: string; detail?: string }

/** Maximum options a Select control accepts in the engine (1 to 64). */
export const MAX_SELECT_OPTIONS = 64

export type SelectOption = { value: string; label: string }

export type CappedSelect<T extends SelectOption> = {
  options: T[]
  shown: number
  total: number
  isCapped: boolean
}

/**
 * Caps a Select's options to `max` (default 64): always keeps `fixedHead` (e.g. Default),
 * `fixedTail` (e.g. Other…), and the currently selected value (`keep`) even when it falls
 * past the cut, filling the remaining slots in original order.
 */
export const capSelectOptions = <T extends SelectOption>(
  options: readonly T[],
  opts: { max?: number; keep?: string; fixedHead?: readonly T[]; fixedTail?: readonly T[] } = {},
): CappedSelect<T> => {
  const max = Math.max(1, opts.max ?? MAX_SELECT_OPTIONS)
  const head = opts.fixedHead ?? []
  const tail = opts.fixedTail ?? []
  const total = options.length
  const budget = Math.max(0, max - head.length - tail.length)
  if (total <= budget) {
    return { options: [...head, ...options, ...tail].slice(0, max), shown: total, total, isCapped: false }
  }
  const taken = options.slice(0, budget)
  if (
    opts.keep !== undefined &&
    !head.some(o => o.value === opts.keep) &&
    !tail.some(o => o.value === opts.keep) &&
    !taken.some(o => o.value === opts.keep)
  ) {
    const kept = options.find(o => o.value === opts.keep)
    if (kept && budget > 0) taken[budget - 1] = kept
  }
  return {
    options: [...head, ...taken, ...tail].slice(0, max),
    shown: taken.length,
    total,
    isCapped: true,
  }
}

// ---------- multi-level model picker (prefix groups, alphabetical runs, search) ----------

/** Option budgets for model picker Selects at a given Select limit (default 64). */
export const modelPickerBudget = (max = MAX_SELECT_OPTIONS) => {
  const cap = Math.max(4, max)
  return {
    /** Max options a Select can hold. */
    max: cap,
    /** Max models in a leaf Select alongside Default, Other… and an already-selected model (61 at 64). */
    leaf: Math.max(1, cap - 3),
    /** Max models in one ungrouped Select alongside Default and Other… (62 at 64). */
    single: Math.max(1, cap - 2),
    /** Max children in a group Select before wrapping those children into runs (63 at 64). */
    group: Math.max(2, cap - 1),
  }
}

export const OTHER_MODELS_GROUP = '__other_models__'

export const stripModelPrefix = (text: string, prefix: string): string =>
  prefix && text.startsWith(prefix) && text.length > prefix.length ? text.slice(prefix.length) : text

export const modelOptionLabel = (m: HarnessModel, prefix = ''): string => {
  const id = stripModelPrefix(m.id, prefix)
  const name = m.name ? stripModelPrefix(m.name, prefix) : undefined
  return [name && name !== id && name !== m.id ? `${name} (${id})` : id, m.note].filter(Boolean).join(' · ')
}

export const routeModelOptionLabel = (m: HarnessModel, prefix = ''): string => stripModelPrefix(m.name || m.id, prefix)

/** Case-insensitive search matching a model's id or display name across all groups. */
export const filterModels = (models: readonly HarnessModel[], text: string): HarnessModel[] => {
  const q = text.trim().toLowerCase()
  if (!q) return [...models]
  return models.filter(m => m.id.toLowerCase().includes(q) || (m.name?.toLowerCase().includes(q) ?? false))
}

export type ModelGroup = {
  key: string
  label: string
  /** Prefix segment (without `/`) when this group came from a `/` segment; absent for "other models". */
  segment?: string
  models: HarnessModel[]
}

export type GroupedModels =
  | { kind: 'shared'; segment: string }
  | { kind: 'split'; groups: ModelGroup[] }
  | { kind: 'none' }

const compareNames = (a: string, b: string): number => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })

/**
 * Splits `models` by the `/` segment at `prefixDepth` when most ids have one.
 * A prefix shared by every model returns `shared` (so the caller skips down a level);
 * prefixes with two or more models become groups, and singletons + non-segmented ids
 * gather under "other models".
 */
export const groupModels = (models: readonly HarnessModel[], prefixDepth = 0): GroupedModels => {
  const bySeg = new Map<string, HarnessModel[]>()
  const withoutSeg: HarnessModel[] = []
  for (const m of models) {
    const parts = m.id.split('/')
    const seg = parts.length > prefixDepth + 1 ? parts[prefixDepth] : ''
    if (seg) {
      let bucket = bySeg.get(seg)
      if (!bucket) {
        bucket = []
        bySeg.set(seg, bucket)
      }
      bucket.push(m)
    } else {
      withoutSeg.push(m)
    }
  }
  const withSegCount = models.length - withoutSeg.length
  if (withSegCount <= models.length / 2) return { kind: 'none' }
  if (withoutSeg.length === 0 && bySeg.size === 1) {
    const [segment] = bySeg.keys()
    return { kind: 'shared', segment: segment! }
  }
  const real: { seg: string; models: HarnessModel[] }[] = []
  const other: HarnessModel[] = []
  for (const [seg, list] of bySeg) {
    if (list.length >= 2) real.push({ seg, models: list })
    else other.push(...list)
  }
  other.push(...withoutSeg)
  if (real.length === 0) return { kind: 'none' }
  real.sort((a, b) => compareNames(a.seg, b.seg))
  const groups: ModelGroup[] = real.map(({ seg, models: list }) => ({
    key: seg === OTHER_MODELS_GROUP ? `seg:${seg}` : seg,
    label: `${seg} (${list.length})`,
    segment: seg,
    models: list,
  }))
  if (other.length > 0) {
    groups.push({ key: OTHER_MODELS_GROUP, label: `other models (${other.length})`, models: other })
  }
  return { kind: 'split', groups }
}

export type ModelTreeLeaf = {
  kind: 'leaf'
  /** Chosen `/` prefix (ending in `/` or empty) to drop from model labels. */
  prefix: string
  models: HarnessModel[]
}

export type ModelTreeChild = {
  key: string
  label: string
  count: number
  node: ModelTreeNode
}

export type ModelTreeBranch = {
  kind: 'branch'
  by: 'prefix' | 'run'
  prefix: string
  children: ModelTreeChild[]
}

export type ModelTreeNode = ModelTreeLeaf | ModelTreeBranch

const balancedChunks = <T>(items: readonly T[], maxPerChunk: number): T[][] => {
  const count = Math.ceil(items.length / maxPerChunk)
  const out: T[][] = []
  let at = 0
  for (let i = 0; i < count; i++) {
    const size = Math.ceil((items.length - at) / (count - i))
    out.push(items.slice(at, at + size))
    at += size
  }
  return out
}

const commonPrefixLen = (strings: readonly string[]): number => {
  if (strings.length < 2) return 0
  const first = strings[0]!
  let len = first.length
  for (let i = 1; i < strings.length && len > 0; i++) {
    const s = strings[i]!
    len = Math.min(len, s.length)
    for (let j = 0; j < len; j++) {
      if (first[j] !== s[j]) {
        len = j
        break
      }
    }
  }
  // Back up to a natural boundary so names stay readable.
  const sep = Math.max(first.lastIndexOf('/', len - 1), first.lastIndexOf('.', len - 1), first.lastIndexOf('-', len - 1), first.lastIndexOf('_', len - 1), first.lastIndexOf(' ', len - 1))
  return sep >= 0 ? sep + 1 : 0
}

const trimTag = (s: string, skip = 0): string => {
  const t = s.slice(skip).trim() || s.trim()
  return t.length <= 20 ? t : `${t.slice(0, 19)}…`
}

const rangeLabels = <T>(chunks: readonly T[][], keyOf: (item: T) => string, countOf: (chunk: T[]) => number): string[] => {
  const pairs = chunks.map(c => ({ first: keyOf(c[0]!).trim(), last: keyOf(c[c.length - 1]!).trim(), count: countOf(c) }))
  const oneChar = pairs.map(({ first, last }) => {
    const lo = (first[0] ?? '?').toLowerCase()
    const hi = (last[0] ?? '?').toLowerCase()
    return lo === hi ? lo : `${lo} … ${hi}`
  })
  if (new Set(oneChar).size === oneChar.length) {
    return pairs.map((p, i) => `${oneChar[i]} (${p.count})`)
  }
  const direct = pairs.map(({ first, last }) => {
    const lo = trimTag(first)
    const hi = trimTag(last)
    return lo === hi ? lo : `${lo} … ${hi}`
  })
  if (new Set(direct).size === direct.length) {
    return pairs.map((p, i) => `${direct[i]} (${p.count})`)
  }
  const skip = commonPrefixLen(pairs.flatMap(p => [p.first, p.last]))
  return pairs.map(({ first, last, count }) => {
    const lo = trimTag(first, skip)
    const hi = trimTag(last, skip)
    return `${lo === hi ? lo : `${lo} … ${hi}`} (${count})`
  })
}

const wrapBranch = (by: 'prefix' | 'run', prefix: string, children: ModelTreeChild[], maxChildren: number): ModelTreeBranch => {
  if (children.length <= maxChildren) return { kind: 'branch', by, prefix, children }
  const chunks = balancedChunks(children, maxChildren)
  const labels = rangeLabels(
    chunks,
    c => (c.key === OTHER_MODELS_GROUP ? 'other' : c.label.replace(/\s*\(\d+\)$/, '')),
    chunk => chunk.reduce((n, c) => n + c.count, 0),
  )
  const wrapped: ModelTreeChild[] = chunks.map((chunk, i) => ({
    key: `run:${i}`,
    label: labels[i]!,
    count: chunk.reduce((n, c) => n + c.count, 0),
    node: { kind: 'branch', by, prefix, children: chunk },
  }))
  return wrapBranch('run', prefix, wrapped, maxChildren)
}

/**
 * Builds a tree of model groups so every Select stays within `max` options (default 64):
 * leaves hold at most `leaf` models (61 at 64); larger nodes split by `/` segments (skipping
 * a segment shared by every model) or fall back to name-ordered runs.
 */
export const buildModelTree = (models: readonly HarnessModel[], opts: { max?: number } = {}): ModelTreeNode => {
  const budget = modelPickerBudget(opts.max)
  const build = (list: readonly HarnessModel[], depth: number, prefix: string, allowPrefix: boolean): ModelTreeNode => {
    if (list.length <= budget.leaf) return { kind: 'leaf', prefix, models: [...list] }
    if (allowPrefix) {
      const grouped = groupModels(list, depth)
      if (grouped.kind === 'shared') {
        return build(list, depth + 1, `${prefix}${grouped.segment}/`, true)
      }
      if (grouped.kind === 'split') {
        const children: ModelTreeChild[] = grouped.groups.map(g => ({
          key: g.key,
          label: g.label,
          count: g.models.length,
          node:
            g.segment !== undefined
              ? build(g.models, depth + 1, `${prefix}${g.segment}/`, true)
              : build(g.models, depth, prefix, false),
        }))
        return wrapBranch('prefix', prefix, children, budget.group)
      }
    }
    const keyOf = (m: HarnessModel) => stripModelPrefix(m.name || m.id, prefix)
    const sorted = [...list].sort((a, b) => compareNames(keyOf(a), keyOf(b)))
    const chunks = balancedChunks(sorted, budget.leaf)
    const labels = rangeLabels(chunks, keyOf, c => c.length)
    const children: ModelTreeChild[] = chunks.map((chunk, i) => ({
      key: `run:${i}`,
      label: labels[i]!,
      count: chunk.length,
      node: { kind: 'leaf', prefix, models: chunk },
    }))
    return wrapBranch('run', prefix, children, budget.group)
  }
  return build(models, 0, '', true)
}

const findModelPath = (node: ModelTreeNode, id: string): string[] | undefined => {
  if (node.kind === 'leaf') return node.models.some(m => m.id === id) ? [] : undefined
  for (const child of node.children) {
    const rest = findModelPath(child.node, id)
    if (rest) return [child.key, ...rest]
  }
  return undefined
}

export type PickerLevel =
  | {
      kind: 'group'
      depth: number
      label: string
      value: string
      options: SelectOption[]
    }
  | {
      kind: 'model'
      depth: number
      label: string
      value: string
      options: SelectOption[]
      prefix: string
    }

export type PickerLevelsOptions = {
  selected?: string
  group?: readonly string[]
  filter?: string
  max?: number
  defaultLabel?: string
  hasOther?: boolean
  otherValue?: string
  isTyping?: boolean
  labelOf?: (model: HarnessModel, prefix: string) => string
}

export type PickerState = {
  levels: PickerLevel[]
  group: string[]
  showSearch: boolean
  matchCount: number
  narrowHint?: string
}

const uniqueOptions = (options: readonly SelectOption[]): SelectOption[] => {
  const seen = new Set<string>()
  const out: SelectOption[] = []
  for (const o of options) {
    if (seen.has(o.value)) continue
    seen.add(o.value)
    out.push(o)
  }
  return out
}

/**
 * Turns a harness's model list into the Selects to draw, keeping every Select within `max`
 * options (default 64). Under the single-Select limit it returns one flat Select unchanged;
 * above it, returns group Selects down to a leaf model Select plus search state.
 */
export const pickerLevels = (models: readonly HarnessModel[], opts: PickerLevelsOptions = {}): PickerState => {
  const budget = modelPickerBudget(opts.max)
  const defaultLabel = opts.defaultLabel ?? 'Default'
  const otherValue = opts.otherValue ?? '__other__'
  const hasOther = opts.hasOther ?? true
  const labelOf = opts.labelOf ?? modelOptionLabel
  const selected = opts.selected || undefined
  const isKnownSelected = !!selected && models.some(m => m.id === selected)
  const isTyping = opts.isTyping || (hasOther && !!selected && !isKnownSelected)
  const fixedHead: SelectOption[] = [{ value: '', label: defaultLabel }]
  const fixedTail: SelectOption[] = hasOther ? [{ value: otherValue, label: 'Other…' }] : []
  const filter = opts.filter?.trim() ?? ''
  const showSearch = models.length > budget.single

  const buildLeaf = (leafModels: readonly HarnessModel[], prefix: string, depth: number): PickerLevel => {
    const middle: SelectOption[] = leafModels.map(m => ({ value: m.id, label: labelOf(m, prefix) }))
    if (!isTyping && selected && !leafModels.some(m => m.id === selected) && selected !== otherValue) {
      const selModel = models.find(m => m.id === selected)
      middle.unshift({ value: selected, label: selModel ? labelOf(selModel, '') : selected })
    }
    const capped = capSelectOptions(uniqueOptions(middle), {
      max: budget.max,
      keep: isTyping ? undefined : selected,
      fixedHead,
      fixedTail,
    })
    return {
      kind: 'model',
      depth,
      label: 'Model',
      value: isTyping ? otherValue : (selected ?? ''),
      options: uniqueOptions(capped.options),
      prefix,
    }
  }

  if (!showSearch) {
    return {
      levels: [buildLeaf(models, '', 0)],
      group: [],
      showSearch: false,
      matchCount: models.length,
    }
  }

  const matched = filter ? filterModels(models, filter) : [...models]
  if (filter && matched.length <= budget.leaf) {
    return {
      levels: [buildLeaf(matched, '', 0)],
      group: [],
      showSearch: true,
      matchCount: matched.length,
    }
  }

  const narrowHint = filter ? `${matched.length} matches · type more to narrow` : undefined
  const tree = buildModelTree(matched, { max: budget.max })
  const selectedPath = selected ? findModelPath(tree, selected) : undefined
  const levels: PickerLevel[] = []
  const resolvedGroup: string[] = []
  let node: ModelTreeNode = tree
  let depth = 0
  let followsSelected = !!selectedPath

  while (node.kind === 'branch') {
    const wanted = opts.group?.[depth]
    const byWanted = wanted !== undefined ? node.children.find(c => c.key === wanted) : undefined
    const bySelected =
      !byWanted && followsSelected && selectedPath?.[depth] !== undefined
        ? node.children.find(c => c.key === selectedPath[depth])
        : undefined
    const chosen = byWanted ?? bySelected ?? node.children[0]!
    if (byWanted && selectedPath?.[depth] !== byWanted.key) followsSelected = false
    const groupLabel = node.by === 'run' ? 'Range' : depth === 0 ? 'Provider' : 'Group'
    const cappedGroup = capSelectOptions(
      uniqueOptions(node.children.map(c => ({ value: c.key, label: c.label }))),
      { max: budget.max, keep: chosen.key },
    )
    levels.push({
      kind: 'group',
      depth,
      label: groupLabel,
      value: chosen.key,
      options: uniqueOptions(cappedGroup.options),
    })
    resolvedGroup.push(chosen.key)
    node = chosen.node
    depth++
  }

  levels.push(buildLeaf(node.models, node.prefix, depth))
  return {
    levels,
    group: resolvedGroup,
    showSearch: true,
    matchCount: matched.length,
    narrowHint,
  }
}

const routeChoice = (m: HarnessModel): RouteModelChoice => {
  const label = m.name || m.id
  const detail = [label !== m.id ? m.id : '', m.note ?? ''].filter(Boolean).join(' · ')
  return detail ? { value: m.id, label, detail } : { value: m.id, label }
}

/** What bin/models.mjs is asked to do; the env and provider can hold a key, so it goes through a file it deletes. */
export type ModelQuery = {
  source: 'acp' | 'lines' | 'api'
  command?: string
  args?: string[]
  env?: Record<string, string>
  provider?: HarnessProvider
}

/** How to find a harness's models: a fixed list, a query, or nothing this CLI offers. */
export const modelQuery = (h: Harness): { models: HarnessModel[] } | { query: ModelQuery } | undefined => {
  if (h.provider?.baseUrl.trim()) return { query: { source: 'api', provider: h.provider } }
  switch (h.parser) {
    case 'copilot':
      return { query: { source: 'acp', command: h.command } }
    case 'opencode':
    case 'antigravity':
      return { query: { source: 'lines', command: h.command, args: ['models'] } }
    case 'claude':
      return { models: CLAUDE_MODELS }
    default:
      return undefined
  }
}

/** Reads models.mjs's answer. */
export const parseModels = (stdout: string): { models: HarnessModel[] } | { error: string } => {
  try {
    const j = JSON.parse(stdout) as { models?: HarnessModel[]; error?: string }
    if (j.error) return { error: j.error }
    const seen = new Set<string>()
    const models = (j.models ?? []).filter(m => typeof m.id === 'string' && m.id && !seen.has(m.id) && seen.add(m.id))
    return models.length ? { models } : { error: 'It reported no models.' }
  } catch {
    return { error: stdout.trim().slice(0, 200) || 'No answer.' }
  }
}

/** Fusion models offered alongside Auto in the Copilot picker; they run directly as --model <id>. */
const COPILOT_FUSION: HarnessModel[] = [
  { id: 'hydrafusion', name: 'Copilot Fusion Standard', note: 'picks models per prompt' },
  { id: 'hydrafusion-max', name: 'Copilot Fusion Max', note: 'picks models per prompt' },
]

/** Auto and Fusion first; GitHub's own models only, not a harness on your own API. */
export const withFusion = (h: Pick<Harness, 'parser' | 'provider'>, models: HarnessModel[]): HarnessModel[] =>
  h.parser === 'copilot' && !h.provider?.baseUrl.trim()
    ? [{ id: 'auto', name: 'Auto', note: 'picks a model per prompt' }, ...COPILOT_FUSION, ...models.filter(m => m.id !== 'auto' && !COPILOT_FUSION.some(f => f.id === m.id))]
    : models

/** A saved list as it should read now: a fixed list (Claude Code's) is this version's, not the one saved by an older one. */
const currentModels = (h: Harness, saved: HarnessModel[]): HarnessModel[] => {
  const how = modelQuery(h)
  return how && 'models' in how ? how.models : withFusion(h, saved)
}

/** Reads stored harnesses, dropping removed codex-cli / Codex exec JSON entries and refreshing Copilot Fusion choices and fixed lists. */
export const storedHarnesses = (stored: unknown): Harness[] | undefined =>
  Array.isArray(stored)
    ? (stored as Harness[])
        .filter(h => h && h.preset !== 'codex-cli' && h.parser !== 'codex')
        .map(h => (h.models ? { ...h, models: currentModels(h, h.models) } : h))
    : undefined

export const modelLabel = (m: HarnessModel) => [m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id, m.note].filter(Boolean).join(' · ')

/** A model's name as the model pickers show it: the name its list gives, else the id. */
export const modelName = (id: string, models: readonly HarnessModel[] = []): string => models.find(m => m.id === id)?.name ?? id

/**
 * The model a card shows, by name: a harness card looks in its harness's model list, a Claude
 * card (a subagent, or a Claude Code harness) in Claude's. Codex's list has ids only.
 */
export const cardModelName = (c: Pick<AgentCard, 'provider' | 'harness' | 'model'>, harnesses: readonly Harness[]): string => {
  const h = c.provider === 'harness' ? harnesses.find(x => x.id === c.harness) : undefined
  const list = [...(h?.models ?? []), ...(c.provider === 'claude' || h?.parser === 'claude' ? CLAUDE_MODELS : [])]
  return modelName(c.model, list)
}

// ---------- reasoning effort ----------

/**
 * How each CLI takes a reasoning effort, as its --help gives it. Copilot: --reasoning-effort;
 * Claude Code and Antigravity: --effort; OpenCode: --variant (provider-specific).
 * Gemini and Cursor have no such flag, so they are not listed.
 */
const EFFORT_FLAGS: Partial<Record<HarnessParser, { flag: string; levels: readonly string[] }>> = {
  copilot: { flag: '--reasoning-effort', levels: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] },
  claude: { flag: '--effort', levels: ['low', 'medium', 'high', 'xhigh', 'max'] },
  antigravity: { flag: '--effort', levels: ['low', 'medium', 'high', 'xhigh', 'max'] },
  opencode: { flag: '--variant', levels: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] },
}

/** The codex tool's efforts (its model_reasoning_effort). */
export const CODEX_EFFORTS: readonly string[] = ['minimal', 'low', 'medium', 'high', 'xhigh']
/** The Agent tool's efforts for a Claude subagent. */
export const SUBAGENT_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max']
const TEMPLATE_EFFORTS: readonly string[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** The efforts a harness takes: its CLI's, or the usual ones when its arguments place {effort}; none for a CLI without one. */
export const harnessEfforts = (h: Pick<Harness, 'parser' | 'args'>): readonly string[] =>
  EFFORT_FLAGS[h.parser]?.levels ?? (/\{effort\}/.test(h.args) ? TEMPLATE_EFFORTS : [])

/** The efforts a task's route offers, or why it offers none; undefined while it has no agent. */
export const routeEffortChoices = (target: string, h: Harness | undefined): { levels: readonly string[] } | { reason: string } | undefined => {
  if (!target) return undefined
  if (target === 'codex') return { levels: CODEX_EFFORTS }
  if (target === 'claude') return { levels: SUBAGENT_EFFORTS }
  if (!h) return undefined
  const levels = harnessEfforts(h)
  if (levels.length) return { levels }
  return { reason: h.parser === 'text' ? `Put {effort} in ${h.name}'s arguments where its CLI takes one.` : `${h.name}'s CLI has none.` }
}

const EFFORT_LABELS: Record<string, string> = { none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }

/** An effort level as the pickers show it, in sentence case ("xhigh" → "Extra high"); the stored value stays as it is. */
export const effortLabel = (level: string): string => EFFORT_LABELS[level] ?? (level ? level[0]!.toUpperCase() + level.slice(1) : level)

/** Puts the effort flag in front of the prompt (and the flag before it), replacing one already there. */
const placeEffort = (args: string[], parser: HarnessParser, effort: string, prompt: string) => {
  const how = EFFORT_FLAGS[parser]
  if (!how) return
  removeArg(args, how.flag)
  let at = args.findIndex(a => a.includes(prompt))
  // Go and other parsers stop at the first word that is not a flag, so the effort goes before the prompt.
  if (at < 0) at = args.length
  else if (at > 0 && args[at - 1]!.startsWith('-') && !args[at - 1]!.includes('=')) at--
  args.splice(at, 0, how.flag, effort)
}

// ---------- arguments ----------

/** Splits an args template into words: whitespace separates, single or double quotes group. */
export const tokenizeArgs = (s: string): string[] => {
  const words: string[] = []
  let word = ''
  let quote: string | undefined
  let has = false
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = undefined
      else word += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      has = true
    } else if (/\s/.test(ch)) {
      if (has || word) words.push(word)
      word = ''
      has = false
    } else {
      word += ch
    }
  }
  if (has || word) words.push(word)
  return words
}

export type ArgValues = { prompt: string; model?: string; session?: string; cwd?: string; effort?: string }

const PLACEHOLDER = /\{(prompt|model|session|cwd|effort)\}/g

/**
 * Fills the template's placeholders. A word whose placeholders are all empty is
 * dropped; a word that is the placeholder alone takes the flag just before it along
 * (`--model {model}` goes whole), while `--model={model}` takes only itself.
 */
export const expandArgs = (template: string, v: ArgValues): string[] => {
  const out: string[] = []
  for (const word of tokenizeArgs(template)) {
    const names = [...word.matchAll(PLACEHOLDER)].map(m => m[1] as keyof ArgValues)
    if (names.length && names.every(n => !v[n])) {
      const isBare = /^\{(prompt|model|session|cwd|effort)\}$/.test(word)
      const prev = out[out.length - 1]
      if (isBare && prev !== undefined && prev.startsWith('-') && !prev.includes('=')) out.pop()
      continue
    }
    out.push(word.replace(PLACEHOLDER, (_, n: keyof ArgValues) => v[n] ?? ''))
  }
  return out
}

export type CopilotRunOptions = { model?: string; autoTier?: string; maxAiCredits?: number }

export const isFusionModel = (model: string | undefined): boolean =>
  !!model && (COPILOT_FUSION.some(f => f.id === model) || /^hydrafusion(?:$|[-_])/.test(model))

const copilotRouting = (h: Harness, v: CopilotRunOptions) => {
  const model = v.autoTier && !v.model ? 'auto' : (v.model ?? h.model)
  const tier = v.autoTier ?? (v.model && v.model !== 'auto' ? undefined : isFusionModel(model) ? undefined : h.autoTier)
  return { model, tier }
}

export const copilotOptionsError = (h: Harness, v: CopilotRunOptions = {}): string | undefined => {
  const limit = v.maxAiCredits ?? h.maxAiCredits
  if (h.parser !== 'copilot') {
    return h.autoTier !== undefined || v.autoTier !== undefined || limit !== undefined
      ? 'Auto routing and AI credit limits need a Copilot harness.'
      : undefined
  }
  const { model, tier } = copilotRouting(h, v)
  if (tier !== undefined && (!tier.trim() || /\s/.test(tier))) return 'Give an Auto routing profile id without spaces.'
  if (h.provider && (tier || model === 'auto' || isFusionModel(model))) return 'Auto and Fusion use GitHub models, not your own API.'
  if (tier && model && model !== 'auto') return 'Pick Auto to use an Auto routing profile.'
  if (limit !== undefined && (!Number.isFinite(limit) || limit < 30)) return 'The AI credit limit must be at least 30.'
  return undefined
}

const setArg = (args: string[], flag: string, value: string) => {
  let first = -1
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== flag && !args[i]?.startsWith(`${flag}=`)) continue
    const count = args[i] === flag && args[i + 1] && !args[i + 1]?.startsWith('-') ? 2 : 1
    args.splice(i, count)
    if (first < 0) first = i
    i--
  }
  args.splice(first < 0 ? args.length : first, 0, flag, value)
}

const removeArg = (args: string[], flag: string) => {
  for (let i = args.length - 1; i >= 0; i--) {
    if (args[i] !== flag && !args[i]?.startsWith(`${flag}=`)) continue
    const count = args[i] === flag && args[i + 1] && !args[i + 1]?.startsWith('-') ? 2 : 1
    args.splice(i, count)
  }
}

const protectCopilotKey = (args: string[]) => {
  const key = 'COPILOT_PROVIDER_API_KEY'
  let found = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--secret-env-vars' && !args[i]?.startsWith('--secret-env-vars=')) continue
    found = true
    if ((args[i] === '--secret-env-vars' ? args[i + 1] : args[i]?.slice('--secret-env-vars='.length))?.split(',').includes(key)) continue
    if (args[i] === '--secret-env-vars') {
      if (args[i + 1] && !args[i + 1]?.startsWith('-')) args[i + 1] = `${args[i + 1]},${key}`
      else args.splice(i + 1, 0, key)
    } else args[i] = `${args[i]},${key}`
  }
  if (!found) args.push(`--secret-env-vars=${key}`)
}

type HarnessArgValues = ArgValues & CopilotRunOptions & { usageFile?: string }

/** Shared by the preview and runner, including old saved templates. No shell is involved. */
export const harnessCommand = (h: Harness, v: HarnessArgValues): { args: string[]; usageFile?: string } => {
  const error = copilotOptionsError(h, v)
  if (error) throw new Error(error)
  const { model, tier } = copilotRouting(h, v)
  // An effort the CLI doesn't take is left out; one the arguments place themselves goes through {effort}.
  const effort = v.effort && harnessEfforts(h).includes(v.effort) ? v.effort : undefined
  const hasEffortSlot = /\{effort\}/.test(h.args)
  const promptMark = '\0agent-deck-prompt\0'
  if (h.parser !== 'copilot') {
    const args = expandArgs(h.args, { ...v, model, effort, prompt: v.prompt ? promptMark : v.prompt })
    if (effort && !hasEffortSlot) placeEffort(args, h.parser, effort, promptMark)
    return { args: args.map(a => a.split(promptMark).join(v.prompt)) }
  }
  const values = { prompt: v.prompt, model: tier ? 'auto' : model, session: v.session, cwd: v.cwd, effort }
  const markers = { prompt: promptMark, model: '\0agent-deck-model\0', session: '\0agent-deck-session\0', cwd: '\0agent-deck-cwd\0', effort: '\0agent-deck-effort\0' }
  const expand = (arg: string) =>
    (Object.keys(markers) as (keyof typeof markers)[]).reduce((word, name) => word.split(markers[name]).join(values[name] ?? ''), arg)
  const args = expandArgs(h.args, {
    prompt: values.prompt ? markers.prompt : values.prompt,
    model: values.model ? markers.model : undefined,
    session: values.session ? markers.session : undefined,
    cwd: values.cwd ? markers.cwd : undefined,
    effort: values.effort ? markers.effort : undefined,
  })
  for (let i = 0; i < args.length - 1; i++) {
    const prompt = args[i + 1]
    if ((args[i] === '-p' || args[i] === '--prompt') && prompt?.includes(markers.prompt) && expand(prompt).startsWith('-')) {
      args.splice(i, 2, `--prompt=${prompt}`)
    }
  }
  if (tier) {
    setArg(args, '--model', 'auto')
    setArg(args, '--auto-tier', tier)
    if (tier.startsWith('hydrafusion')) {
      for (let i = args.length - 1; i >= 0; i--) if (args[i] === '--no-experimental') args.splice(i, 1)
      if (!args.includes('--experimental')) args.push('--experimental')
    }
  } else if (v.model || isFusionModel(model)) {
    if (model) setArg(args, '--model', model)
    if (model !== 'auto') removeArg(args, '--auto-tier')
  }
  const limit = v.maxAiCredits ?? h.maxAiCredits
  if (limit !== undefined) setArg(args, '--max-ai-credits', String(limit))
  if (effort && !hasEffortSlot) placeEffort(args, h.parser, effort, markers.prompt)
  protectCopilotKey(args)
  if (v.usageFile && !args.some(a => a === '--usage-output-file' || a.startsWith('--usage-output-file='))) args.push('--usage-output-file', v.usageFile)
  let usageIndex = -1
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--usage-output-file' || args[i]?.startsWith('--usage-output-file=')) usageIndex = i
  }
  const usageArg = usageIndex < 0 ? undefined : args[usageIndex] === '--usage-output-file' ? args[usageIndex + 1] : args[usageIndex]?.slice('--usage-output-file='.length)
  return { args: args.map(expand), usageFile: usageArg ? expand(usageArg) : undefined }
}

export const harnessArgs = (h: Harness, v: HarnessArgValues): string[] => harnessCommand(h, v).args

// ---------- checking an edit ----------

export const slugId = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)

export const harnessError = (h: Harness, others: readonly Harness[]): string | undefined => {
  if (!h.name.trim()) return 'Give it a name.'
  if (!/^[a-z0-9][a-z0-9-]*$/.test(h.id)) return 'The id takes lowercase letters, digits and dashes.'
  if (h.id === 'codex') return '"codex" is the built-in Codex harness; pick another id.'
  if (others.some(o => o.id === h.id)) return `Another harness already has the id "${h.id}".`
  if (!h.command.trim()) return 'Name the command to run, for example copilot.'
  if (/\s/.test(h.command.trim())) return 'The command is one word; put its arguments under Arguments.'
  if (!h.args.includes('{prompt}')) return 'The arguments need {prompt} where the task goes.'
  const optionsError = copilotOptionsError(h)
  if (optionsError) return optionsError
  if (h.provider) {
    const types = providerTypesFor(h.parser)
    if (!types.length) return 'Only Copilot and Claude Code output can run against your own API; switch the API off or pick that output.'
    if (!types.includes(h.provider.type)) return `This CLI takes an ${types.join(' or ')} API, not ${h.provider.type}.`
    if (!/^https?:\/\/\S+$/.test(h.provider.baseUrl.trim())) return "Give the API's base URL, starting with http:// or https://."
    if (h.parser === 'copilot' && !h.model?.trim()) return 'Set the default model to the id your API expects; Copilot needs one with its own API.'
    if (h.provider.transport === 'websockets' && (h.provider.type === 'anthropic' || h.provider.wireApi !== 'responses')) return 'WebSockets needs the Responses wire format.'
  }
  return undefined
}

// ---------- Antigravity's usage limits ----------

/** A model group's short name: "Gemini Models" → "Gemini", "Claude and GPT models" → "Claude & GPT". */
const agyGroupName = (name: string) => name.replace(/\s+models$/i, '').replace(/\s+and\s+/i, ' & ').trim()

export type AgyFamily = 'gemini' | 'argon' | 'other'

/**
 * A bucket's model family, keyed on agy's bucket id (gemini-5h, gemini-weekly, gemini-argon-…, 3p-5h),
 * which stays put where the group's display name may not; the display name only when there is no id.
 */
export const agyFamilyOf = (key: string): AgyFamily => {
  const s = key.toLowerCase()
  return s.includes('argon') ? 'argon' : s.startsWith('gemini') ? 'gemini' : 'other'
}

/**
 * The windows `agy usage --json` reports (what `/usage` shows), as meters: each group's
 * weekly and 5-hour limit, used rather than remaining, so they read like the other providers'.
 */
export const agyLimits = (quota: unknown): LimitWindow[] => {
  const out: LimitWindow[] = []
  const { groups } = obj(quota)
  for (const g of Array.isArray(groups) ? (groups as unknown[]) : []) {
    const group = obj(g)
    const name = agyGroupName(str(group.name) ?? 'Models')
    for (const b of Array.isArray(group.buckets) ? group.buckets.map(obj) : []) {
      if (typeof b.remaining_fraction !== 'number') continue
      const window = b.window === 'weekly' ? '7d' : str(b.window) ?? str(b.id) ?? '?'
      const reset = typeof b.reset_time === 'string' ? Date.parse(b.reset_time) : NaN
      out.push({
        label: `${name} ${window}`,
        name: `${name} · ${window === '5h' ? '5-hour limit' : window === '7d' ? 'Weekly limit' : `${window} limit`}`,
        percent: Math.min(100, Math.max(0, Math.round((1 - b.remaining_fraction) * 1000) / 10)),
        resetsAt: Number.isFinite(reset) ? reset : undefined,
        group: agyFamilyOf(str(b.id) ?? str(group.name) ?? ''),
        span: window,
      })
    }
  }
  return out
}

// ---------- reading a harness's output ----------

export type HarnessEvent =
  | { kind: 'model'; model: string }
  /** `isLine`: one line of a CLI that prints plain text, not a whole message. */
  | { kind: 'text'; text: string; isDelta?: boolean; isLine?: boolean }
  | { kind: 'reason'; text: string }
  | { kind: 'act'; id: string; label?: string; status: Activity['status'] }
  | { kind: 'tokens'; tokens: Tokens; isAdded?: boolean }
  | { kind: 'cost'; usd: number; isAdded?: boolean }
  | { kind: 'session'; id: string }
  | { kind: 'credits'; credits: number }
  | { kind: 'copilot-usage'; models?: Record<string, CopilotModelUsage>; credits?: number; creditsStatus?: CopilotModelUsage['aiCreditsStatus']; isAdded?: boolean }
  | { kind: 'error'; text: string; isExitCode?: boolean }
  | { kind: 'final'; text: string }

type J = Record<string, unknown>
const obj = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : {})
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export const summarizeCall = (name: string, input: unknown): string => {
  const i = obj(input)
  for (const k of ['command', 'cmd', 'file_path', 'filePath', 'path', 'pattern', 'query', 'url', 'description', 'intent', 'prompt']) {
    const v = i[k]
    if (typeof v === 'string' && v) return `${name} ${v.replace(/\s+/g, ' ')}`
    if (Array.isArray(v) && v.every(x => typeof x === 'string')) return `${name} ${v.join(' ')}`
  }
  return name
}

const tok = (input: number, output: number, cacheRead: number, cacheWrite: number, reasoning = 0): Tokens => ({
  input: Math.max(0, input),
  output,
  cacheRead,
  cacheWrite,
  reasoning,
})

const reportedNumber = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined

const creditsStatus = (v: unknown): CopilotModelUsage['aiCreditsStatus'] =>
  v === 'complete' || v === 'partial' || v === 'unavailable' ? v : undefined

const copilotTokens = (u: J): Tokens =>
  tok(num(u.inputTokens) - num(u.cacheReadTokens) - num(u.cacheWriteTokens), num(u.outputTokens), num(u.cacheReadTokens), num(u.cacheWriteTokens), num(u.reasoningTokens))

/** Checkpoints and shutdowns are cumulative. Never add them to per-call usage. */
const copilotTotals = (d: J): HarnessEvent[] => {
  const snapshot = obj(d.accountingSnapshot)
  const nano = reportedNumber(snapshot.totalNanoAiu ?? d.totalNanoAiu)
  const status = creditsStatus(snapshot.aiCreditsStatus ?? d.aiCreditsStatus) ?? (nano === undefined ? undefined : 'partial')
  const metrics = snapshot.modelMetrics ?? d.modelMetrics
  const models: Record<string, CopilotModelUsage> | undefined = metrics && typeof metrics === 'object' ? {} : undefined
  if (models) for (const [id, value] of Object.entries(obj(metrics))) {
    const m = obj(value)
    const nano = reportedNumber(m.totalNanoAiu)
    const modelStatus = creditsStatus(m.aiCreditsStatus) ?? status
    models[id] = { tokens: copilotTokens(obj(m.usage)), aiCredits: modelStatus === 'unavailable' ? undefined : nano === undefined ? undefined : nano / 1e9, aiCreditsStatus: modelStatus }
  }
  return models || nano !== undefined || status
    ? [{ kind: 'copilot-usage', models, credits: status === 'unavailable' ? undefined : nano === undefined ? undefined : nano / 1e9, creditsStatus: status }]
    : []
}

const copilot = (e: J): HarnessEvent[] => {
  const d = obj(e.data)
  switch (e.type) {
    case 'session.auto_mode_resolved': {
      const out: HarnessEvent[] = str(d.chosenModel) ? [{ kind: 'model', model: d.chosenModel as string }] : []
      if (d.fallback === true) out.push({ kind: 'act', id: 'auto-fallback', label: `Auto fallback: ${str(d.fallbackReason) ?? 'routing failed'} · ${str(d.chosenModel) ?? 'default model'}`, status: 'error' })
      return out
    }
    case 'session.auto_tier_switch_failed':
      return [{ kind: 'act', id: 'auto-tier', label: `Auto profile ${str(d.requestedAutoTier) ?? 'default'} not used: ${str(d.reason) ?? 'unavailable'}${str(d.effectiveAutoTier) ? ` · using ${d.effectiveAutoTier as string}` : ''}`, status: 'error' }]
    case 'session.start':
    case 'session.resume':
      return str(d.sessionId) ? [{ kind: 'session', id: d.sessionId as string }] : []
    case 'assistant.usage': {
      const model = str(d.model)
      if (!model) return []
      const nano = reportedNumber(obj(d.copilotUsage).totalNanoAiu)
      const status = creditsStatus(d.aiCreditsStatus) ?? (nano === undefined ? 'unavailable' : 'complete')
      const credits = status === 'unavailable' || nano === undefined ? undefined : nano / 1e9
      return [{ kind: 'copilot-usage', models: { [model]: { tokens: copilotTokens(d), aiCredits: credits, aiCreditsStatus: status } }, credits, creditsStatus: status, isAdded: true }]
    }
    case 'model.call_start':
      return str(d.model) && d.model !== 'auto' ? [{ kind: 'model', model: d.model as string }] : []
    case 'assistant.message': {
      const out: HarnessEvent[] = []
      if (str(d.model)) out.push({ kind: 'model', model: d.model as string })
      const text = str(d.content)
      if (text) out.push({ kind: 'text', text }, { kind: 'final', text })
      return out
    }
    case 'assistant.reasoning': {
      const text = str(d.content) ?? str(d.text)
      return text ? [{ kind: 'reason', text }] : []
    }
    case 'tool.execution_start': {
      const name = str(d.toolName) ?? 'tool'
      if (name === 'report_intent') return []
      return [{ kind: 'act', id: String(d.toolCallId ?? name), label: summarizeCall(name, d.arguments), status: 'running' }]
    }
    case 'tool.execution_complete':
      return [{ kind: 'act', id: String(d.toolCallId ?? ''), status: d.success === false ? 'error' : 'done' }]
    case 'session.usage_checkpoint':
      return copilotTotals(d)
    case 'agent-deck.usage_error':
      return [
        { kind: 'copilot-usage', creditsStatus: 'unavailable', isAdded: true },
        { kind: 'act', id: 'copilot-usage', label: `Copilot usage unavailable: ${str(d.message) ?? 'could not read usage file'}`, status: 'error' },
      ]
    case 'assistant.fusion_phase_started':
    case 'assistant.fusion_phase_completed':
    case 'assistant.fusion_phase_failed': {
      const out: HarnessEvent[] = []
      if (str(d.model)) out.push({ kind: 'model', model: d.model as string })
      if (str(d.phaseId)) out.push({
        kind: 'act',
        id: `fusion:${String(d.fusionId ?? '')}:${d.phaseId as string}`,
        label: `Fusion ${str(d.role) ?? str(d.phaseKind) ?? 'phase'} · ${str(d.model) ?? 'model'}${e.type === 'assistant.fusion_phase_failed' ? `: ${str(d.errorMessage) ?? str(d.reason) ?? 'phase failed'}` : ''}`,
        status: e.type === 'assistant.fusion_phase_started' ? 'running' : e.type === 'assistant.fusion_phase_failed' || d.status === 'failed' || d.status === 'cancelled' ? 'error' : 'done',
      })
      // Phase usage is also included in assistant.usage and session totals.
      return out
    }
    case 'session.fusion_route_failed': {
      // Copilot answers anyway, on a fallback model; say so, or the run looks like Fusion ran.
      const why = /"message":"([^"]+)"/.exec(str(d.errorMessage) ?? '')?.[1] ?? str(d.reason) ?? 'routing failed'
      const label = `Fusion not used: ${why}${str(d.fallbackModel) ? ` Fell back to ${d.fallbackModel as string}.` : ''}`
      return [{ kind: 'act', id: String(d.attemptId ?? 'fusion'), label, status: 'error' }]
    }
    case 'session.shutdown':
      return [...copilotTotals(d), ...(d.shutdownType === 'error' ? [{ kind: 'error' as const, text: str(d.errorReason) ?? 'Copilot shut down with an error' }] : [])]
    case 'session.error':
      return [{ kind: 'error', text: str(d.message) ?? str(d.errorType) ?? 'Copilot reported an error' }]
    case 'result': {
      const out: HarnessEvent[] = []
      if (str(e.sessionId)) out.push({ kind: 'session', id: e.sessionId as string })
      out.push(...copilotTotals(obj(e.usage)))
      if (typeof e.exitCode === 'number' && e.exitCode !== 0) out.push({ kind: 'error', text: `Copilot exited ${e.exitCode}`, isExitCode: true })
      return out
    }
  }
  return []
}

const opencode = (e: J): HarnessEvent[] => {
  const out: HarnessEvent[] = []
  if (str(e.sessionID)) out.push({ kind: 'session', id: e.sessionID as string })
  const p = obj(e.part)
  switch (e.type) {
    case 'text': {
      const text = str(p.text)
      if (text) out.push({ kind: 'text', text }, { kind: 'final', text })
      break
    }
    case 'reasoning': {
      const text = str(p.text)
      if (text) out.push({ kind: 'reason', text })
      break
    }
    case 'tool_use': {
      const st = obj(p.state)
      const name = str(p.tool) ?? 'tool'
      const status = st.status === 'completed' ? 'done' : st.status === 'error' ? 'error' : 'running'
      out.push({ kind: 'act', id: String(p.callID ?? p.id ?? name), label: str(st.title) ? `${name} ${st.title}` : summarizeCall(name, st.input), status })
      break
    }
    case 'step_finish': {
      const t = obj(p.tokens)
      const c = obj(t.cache)
      out.push({ kind: 'tokens', tokens: tok(num(t.input), num(t.output), num(c.read), num(c.write), num(t.reasoning)), isAdded: true })
      if (typeof p.cost === 'number' && p.cost > 0) out.push({ kind: 'cost', usd: p.cost, isAdded: true })
      break
    }
    case 'error': {
      const err = obj(e.error)
      out.push({ kind: 'error', text: str(obj(err.data).message) ?? str(err.message) ?? str(err.name) ?? 'OpenCode reported an error' })
      break
    }
  }
  return out
}

const gemini = (e: J): HarnessEvent[] => {
  switch (e.type) {
    case 'init': {
      const out: HarnessEvent[] = []
      if (str(e.session_id)) out.push({ kind: 'session', id: e.session_id as string })
      if (str(e.model)) out.push({ kind: 'model', model: e.model as string })
      return out
    }
    case 'message':
      if (e.role !== 'assistant' || !str(e.content)) return []
      return [{ kind: 'text', text: e.content as string, isDelta: e.delta === true }]
    case 'tool_use': {
      const name = str(e.tool_name) ?? 'tool'
      return [{ kind: 'act', id: String(e.tool_id ?? name), label: summarizeCall(name, e.parameters), status: 'running' }]
    }
    case 'tool_result':
      return [{ kind: 'act', id: String(e.tool_id ?? ''), status: e.status === 'error' ? 'error' : 'done' }]
    case 'error':
      return [{ kind: 'error', text: str(e.message) ?? 'Gemini reported an error' }]
    case 'result': {
      const s = obj(e.stats)
      const out: HarnessEvent[] = []
      const cached = num(s.cached)
      if (s.input_tokens !== undefined || s.output_tokens !== undefined) {
        out.push({ kind: 'tokens', tokens: tok(num(s.input_tokens) - cached, num(s.output_tokens), cached, 0) })
      }
      if (e.status === 'error') out.push({ kind: 'error', text: str(obj(e.error).message) ?? 'Gemini run failed' })
      return out
    }
  }
  return []
}

/** agy's tool parameters are PascalCase (CommandLine, Path, Query); the label wants the command or the target. */
const agyCall = (name: string, params: unknown): string => {
  const lower: J = {}
  for (const [k, v] of Object.entries(obj(params))) lower[k.toLowerCase()] = v
  const cmd = str(lower.commandline)
  if (cmd) return `$ ${cmd.replace(/\s+/g, ' ')}`
  for (const k of ['absolutepath', 'targetfile', 'directorypath', 'searchpath', 'searchdirectory']) {
    if (str(lower[k])) return `${name} ${lower[k] as string}`
  }
  return summarizeCall(name, lower)
}

/** `agy -p … --output-format stream-json`: init, one step_update per step (text deltas, tools, per-step usage), then result. */
const antigravity = (e: J): HarnessEvent[] => {
  switch (e.event) {
    case 'init': {
      const i = obj(e.init)
      const out: HarnessEvent[] = []
      if (str(e.conversation_id)) out.push({ kind: 'session', id: e.conversation_id as string })
      if (str(i.model)) out.push({ kind: 'model', model: i.model as string })
      return out
    }
    case 'step_update': {
      const s = obj(e.step_update)
      const out: HarnessEvent[] = []
      const state = String(s.state ?? '')
      if (s.step_type === 'agent_response') {
        if (str(s.thinking_delta)) out.push({ kind: 'reason', text: s.thinking_delta as string })
        if (str(s.text_delta)) out.push({ kind: 'text', text: s.text_delta as string, isDelta: true })
      } else if (s.step_type === 'tool') {
        const info = obj(s.tool_info)
        const name = str(s.tool_name) ?? str(info.name) ?? 'tool'
        const status = state === 'DONE' ? 'done' : state === 'ACTIVE' || /PEND|RUN|WAIT/.test(state) ? 'running' : 'error'
        out.push({ kind: 'act', id: `step:${String(s.step_index ?? name)}`, label: agyCall(name, info.parameters), status })
      }
      // Each step reports its own usage once, when it is done; input_tokens leaves out the cached part.
      const u = obj(s.usage)
      if (s.usage !== undefined) out.push({ kind: 'tokens', tokens: tok(num(u.input_tokens), num(u.output_tokens), num(u.cache_read_tokens), 0, num(u.thinking_tokens)), isAdded: true })
      return out
    }
    case 'result': {
      const r = obj(e.result)
      const out: HarnessEvent[] = []
      if (str(r.conversation_id)) out.push({ kind: 'session', id: r.conversation_id as string })
      if (str(r.response)) out.push({ kind: 'final', text: r.response as string })
      if (r.status !== undefined && r.status !== 'SUCCESS') {
        const why = str(r.error)?.split('\n')[0] ??`Antigravity run ended ${String(r.finished_reason ?? r.status)}`
        out.push({ kind: 'error', text: why })
      }
      return out
    }
  }
  return []
}

const contentText = (content: unknown): string =>
  Array.isArray(content)
    ? content
        .map(b => obj(b))
        .filter(b => b.type === 'text' && typeof b.text === 'string')
        .map(b => b.text as string)
        .join('')
    : typeof content === 'string'
      ? content
      : ''

const cursor = (e: J): HarnessEvent[] => {
  switch (e.type) {
    case 'system': {
      const out: HarnessEvent[] = []
      if (str(e.model)) out.push({ kind: 'model', model: e.model as string })
      if (str(e.session_id)) out.push({ kind: 'session', id: e.session_id as string })
      return out
    }
    case 'assistant': {
      const text = contentText(obj(e.message).content)
      return text ? [{ kind: 'text', text }] : []
    }
    case 'tool_call': {
      const call = obj(e.tool_call)
      const key = Object.keys(call)[0] ?? 'tool'
      const name = key.replace(/ToolCall$/, '')
      const id = String(e.call_id ?? key)
      if (e.subtype === 'started') return [{ kind: 'act', id, label: summarizeCall(name, obj(call[key]).args), status: 'running' }]
      const isError = Object.keys(obj(obj(call[key]).result)).includes('error')
      return [{ kind: 'act', id, status: isError ? 'error' : 'done' }]
    }
    case 'result': {
      const out: HarnessEvent[] = []
      if (str(e.session_id)) out.push({ kind: 'session', id: e.session_id as string })
      if (str(e.result)) out.push({ kind: 'final', text: e.result as string })
      if (e.is_error) out.push({ kind: 'error', text: str(e.result) ?? 'Cursor run failed' })
      return out
    }
  }
  return []
}

const claude = (e: J): HarnessEvent[] => {
  switch (e.type) {
    case 'system': {
      const out: HarnessEvent[] = []
      if (str(e.model)) out.push({ kind: 'model', model: e.model as string })
      if (str(e.session_id)) out.push({ kind: 'session', id: e.session_id as string })
      return out
    }
    case 'assistant': {
      const m = obj(e.message)
      const out: HarnessEvent[] = []
      if (str(m.model)) out.push({ kind: 'model', model: m.model as string })
      for (const b of Array.isArray(m.content) ? m.content.map(obj) : []) {
        if (b.type === 'text' && str(b.text)) out.push({ kind: 'text', text: b.text as string })
        if (b.type === 'thinking' && str(b.thinking)) out.push({ kind: 'reason', text: b.thinking as string })
        if (b.type === 'tool_use') out.push({ kind: 'act', id: String(b.id), label: summarizeCall(String(b.name), b.input), status: 'running' })
      }
      return out
    }
    case 'user': {
      const content = obj(e.message).content
      return (Array.isArray(content) ? content.map(obj) : [])
        .filter(b => b.type === 'tool_result')
        .map(b => ({ kind: 'act' as const, id: String(b.tool_use_id), status: b.is_error ? ('error' as const) : ('done' as const) }))
    }
    case 'result': {
      const u = obj(e.usage)
      const out: HarnessEvent[] = []
      if (str(e.session_id)) out.push({ kind: 'session', id: e.session_id as string })
      out.push({
        kind: 'tokens',
        tokens: tok(num(u.input_tokens), num(u.output_tokens), num(u.cache_read_input_tokens), num(u.cache_creation_input_tokens)),
      })
      if (typeof e.total_cost_usd === 'number') out.push({ kind: 'cost', usd: e.total_cost_usd })
      if (str(e.result)) out.push({ kind: 'final', text: e.result as string })
      if (e.is_error) out.push({ kind: 'error', text: str(e.result) ?? str(e.subtype) ?? 'Claude run failed' })
      return out
    }
  }
  return []
}

/** `codex exec --json`: thread, items (messages, reasoning, commands, edits, tool calls) and per-turn usage. */
const codex = (e: J): HarnessEvent[] => {
  switch (e.type) {
    case 'thread.started':
      return str(e.thread_id) ? [{ kind: 'session', id: e.thread_id as string }] : []
    case 'item.started':
    case 'item.updated':
    case 'item.completed': {
      const it = obj(e.item)
      const id = String(it.id ?? '')
      const isDone = e.type === 'item.completed'
      switch (it.type) {
        case 'agent_message': {
          const text = isDone ? str(it.text) : undefined
          return text ? [{ kind: 'text', text }, { kind: 'final', text }] : []
        }
        case 'reasoning': {
          const text = isDone ? str(it.text) : undefined
          return text ? [{ kind: 'reason', text }] : []
        }
        case 'command_execution': {
          const cmd = String(it.command ?? '')
          const short = (cmd.match(/(?:-Command|-lc|-c)\s+(['"])([\s\S]*)\1\s*$/)?.[2] ?? cmd).replace(/\s+/g, ' ').trim()
          const failed = it.status === 'failed' || (typeof it.exit_code === 'number' && it.exit_code !== 0)
          return [{ kind: 'act', id, label: `$ ${short}`, status: !isDone ? 'running' : failed ? 'error' : 'done' }]
        }
        case 'file_change': {
          const paths = (Array.isArray(it.changes) ? it.changes : []).map(c => String(obj(c).path ?? '')).filter(Boolean)
          return [{ kind: 'act', id, label: `edit ${paths.join(', ') || 'files'}`, status: !isDone ? 'running' : it.status === 'failed' ? 'error' : 'done' }]
        }
        case 'mcp_tool_call':
          return [{ kind: 'act', id, label: `${String(it.server ?? 'mcp')}.${String(it.tool ?? 'tool')}`, status: !isDone ? 'running' : it.status === 'failed' ? 'error' : 'done' }]
        case 'web_search':
          return [{ kind: 'act', id, label: `search ${String(it.query ?? '')}`.trim(), status: isDone ? 'done' : 'running' }]
      }
      return []
    }
    case 'turn.completed': {
      const u = obj(e.usage)
      const cached = num(u.cached_input_tokens)
      const written = num(u.cache_write_input_tokens)
      return [{ kind: 'tokens', tokens: tok(num(u.input_tokens) - cached - written, num(u.output_tokens), cached, written, num(u.reasoning_output_tokens)), isAdded: true }]
    }
    case 'turn.failed':
      return [{ kind: 'error', text: codexErrorText(str(obj(e.error).message) ?? 'Codex turn failed') }]
    case 'error':
      return [{ kind: 'error', text: codexErrorText(str(e.message) ?? 'Codex reported an error') }]
  }
  return []
}

const PARSE: Record<Exclude<HarnessParser, 'text'>, (e: J) => HarnessEvent[]> = { codex, copilot, opencode, gemini, antigravity, cursor, claude }

/** One stdout line of a harness, as the events agent-deck draws. */
export const parseLine = (parser: HarnessParser, line: string): HarnessEvent[] => {
  if (!line.trim()) return []
  if (parser === 'text') return [{ kind: 'text', text: line }]
  if (!line.trimStart().startsWith('{')) return []
  let e: J
  try {
    e = obj(JSON.parse(line))
  } catch {
    return []
  }
  return parser === 'copilot' && e.checkpoint === true ? [] : PARSE[parser](e)
}

// ---------- what a card says: steps, messages, outcome ----------

/** Steps a card keeps by name; its running totals (`counts`) go on past them. */
const MAX_STEPS = 30
/** The latest message a card keeps by itself, from its start. */
const MAX_MESSAGE = 4000

/**
 * What a step was. `note` is a CLI's own remark (shown, not counted); `quiet` is housekeeping such as
 * plan updates and waits, which shows only while it is the one thing going on.
 */
export type StepKind = 'command' | 'edit' | 'read' | 'search' | 'web' | 'image' | 'agent' | 'tool' | 'note' | 'quiet'

/** A tool call's label in plain words: "Running" or "Ran", and what. */
export type Step = { kind: StepKind; now: string; past: string; target: string }

/** Tool names (letters and digits only, lowercase) by what they do: kind, verbs, and what to say with no target. */
const STEP_WORDS: readonly (readonly [StepKind, string, string, string, string])[] = [
  ['command', 'Running', 'Ran', 'a command', 'bash powershell pwsh shell sh exec execcommand runcommand runshellcommand runinterminal runterminalcommand runterminalcmd terminal localshell localshellcall'],
  ['edit', 'Editing', 'Edited', 'a file', 'edit editfile multiedit strreplace strreplaceeditor applypatch replace replacefilecontent multireplacefilecontent patch notebookedit'],
  ['edit', 'Writing', 'Wrote', 'a file', 'write writefile writetofile create createfile'],
  ['edit', 'Deleting', 'Deleted', 'a file', 'delete deletefile'],
  ['read', 'Reading', 'Read', 'a file', 'read readfile readmanyfiles cat view viewfile viewimage notebookread'],
  ['search', 'Listing', 'Listed', 'a folder', 'ls listdir listdirectory'],
  ['search', 'Searching', 'Searched', 'the files', 'grep glob rg find searchfiles grepsearch filesearch semsearch codebasesearch searchfilecontent findbyname'],
  ['web', 'Fetching', 'Fetched', 'a web page', 'webfetch fetch fetchurl readurlcontent'],
  ['web', 'Searching', 'Searched', 'the web', 'search websearch googlewebsearch searchweb'],
  ['agent', 'Starting', 'Started', 'a subagent', 'agent task delegate invokesubagent browsersubagent'],
  ['image', 'Making', 'Made', 'an image', 'imagegengeneration generateimage'],
  ['tool', 'Using', 'Used', 'a skill', 'skill'],
  ['quiet', 'Updating', 'Updated', 'its plan', 'todowrite updateplan updatesteps updatetodolist writetodos managetodolist taskcreate taskupdate tasklist taskget'],
  ['quiet', 'Finding', 'Found', 'its tools', 'toolsearch'],
  ['quiet', 'Sending', 'Sent', 'its report', 'subagenthandback'],
  ['quiet', 'Waiting', 'Waited', 'for a running command', 'wait writestdin bashoutput taskoutput monitor readbash readpowershell'],
]

const STEP_BY_NAME = new Map(STEP_WORDS.flatMap(([kind, now, past, target, names]) => names.split(' ').map(n => [n, { kind, now, past, target }] as const)))

const wordsOf = (name: string) => name.replace(/[_-]+/g, ' ').trim()

/** A path's last two or three parts, which tell files apart without the folders above them. */
export const shortPath = (path: string): string => {
  const s = path.replace(/\\/g, '/').replace(/(.)\/+$/, '$1')
  const parts = s.split('/').filter(Boolean)
  if (parts.length <= 2 || (parts.length === 3 && !/^(?:[A-Za-z]:|\/|~)/.test(s))) return s
  const three = parts.slice(-3)
  return (three.join('/').length <= 40 && !/^[A-Za-z]:$/.test(three[0]!) ? three : parts.slice(-2)).join('/')
}

const shortUrl = (url: string): string => url.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '')

const ABS_PATH = String.raw`(?:[A-Za-z]:[\\/]|/(?:[a-z]|home|Users|tmp|var|mnt|opt|usr)/|~[\\/])`
const QUOTED_PATH_RE = new RegExp(String.raw`(["'])(${ABS_PATH}[^"'\n]*)\1`, 'g')
const BARE_PATH_RE = new RegExp(String.raw`(?<![\w:/\\.~"'])${ABS_PATH}[^\s"'\x60;|&()<>,]+`, 'g')

/** Shortens the absolute paths in a line of text, dropping quotes a short path no longer needs. */
const shortPathsIn = (text: string): string =>
  text
    .replace(QUOTED_PATH_RE, (_m, q: string, p: string) => {
      const short = shortPath(p)
      return /\s/.test(short) ? `${q}${short}${q}` : short
    })
    .replace(BARE_PATH_RE, p => shortPath(p))

/** Drops a leading `function X {...}`; undefined when there is none, or it doesn't close. */
const withoutFunction = (cmd: string): string | undefined => {
  if (!/^function\s+[\w:-]+/i.test(cmd)) return undefined
  let depth = 0
  for (let i = cmd.indexOf('{'); i >= 0 && i < cmd.length; i++) {
    if (cmd[i] === '{') depth++
    else if (cmd[i] === '}' && --depth === 0) return cmd.slice(i + 1).replace(/^[\s;]+/, '')
  }
  return undefined
}

/** What a shell line sets up before the command that matters: a folder change, a variable, a helper. */
const SHELL_SETUP: readonly RegExp[] = [
  /^(?:cd|pushd|Set-Location|Push-Location)\s+(?:-LiteralPath\s+|-Path\s+)?(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;)\s*/i,
  /^(?:export\s+)?[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s;&|"'()$`]*)(?:\s*(?:&&|;)\s*|\s+)/,
  /^\$[\w:]+\s*=\s*(?:"[^"]*"|'[^']*'|\([^()]*\)(?:\.\w+)*|\$?[\w.]+)\s*(?:;\s*|\s+(?=[A-Za-z$&@.]))/,
]

/** The command that matters in a shell line, with short paths. */
export const plainCommand = (cmd: string): string => {
  const whole = (/(?:-Command|-lc|-c)\s+(['"])([\s\S]*)\1\s*$/.exec(cmd)?.[2] ?? cmd).replace(/\s+/g, ' ').trim()
  let rest = whole
  for (let i = 0; i < 20; i++) {
    const next = withoutFunction(rest) ?? SHELL_SETUP.reduce((s, re) => (s === rest ? s.replace(re, '') : s), rest)
    if (next === rest || !next) break
    rest = next
  }
  return shortPathsIn(rest || whole)
}

/** The step a Codex script cell stands for: the command or patch in it when readable, else just a script. */
const execCell = (code: string): Step => {
  const command = STEP_BY_NAME.get('exec')!
  const cmd = /\bcmd\s*:\s*(["'`])((?:\\.|(?!\1)[^\\])*)/.exec(code)?.[2]
  if (cmd) return { ...command, target: plainCommand(cmd.replace(/\\[nrt]/g, ' ').replace(/\\(.)/g, '$1')) || command.target }
  const file = /\*\*\* (?:Add|Update|Delete) File: ([^\\\n*…]+(?:\\(?!n)[^\\\n*…]+)*)/.exec(code)?.[1]
  if (file) return { ...STEP_BY_NAME.get('edit')!, target: shortPath(file.trim()) }
  const tool = /\btools\.(\w+)/.exec(code)?.[1]
  if (tool && !/^exec_?command$/i.test(tool)) return describeStep(tool)
  return { ...command, target: 'a script' }
}

const isExecCell = (label: string) => /^exec\s/.test(label)

/** A tool call's label (`$ rg -n x`, `Read C:\…`, `mcp__a__b`) as a verb and a readable target. */
export const describeStep = (label: string): Step => {
  const text = label.replace(/\s+/g, ' ').trim()
  if (text.startsWith('$ ')) return { ...STEP_BY_NAME.get('bash')!, target: plainCommand(text.slice(2)) || 'a command' }
  if (isExecCell(text)) return execCell(text.slice(5))
  if (text === 'compact context') return { kind: 'note', now: 'Trimming', past: 'Trimmed', target: 'its context' }
  const space = text.indexOf(' ')
  const name = space < 0 ? text : text.slice(0, space)
  const rest = space < 0 || text.slice(space + 1) === name ? '' : text.slice(space + 1)
  if (/^(?:Fusion|Auto|Copilot)$/.test(name) && rest) return { kind: 'note', now: name, past: name, target: rest }

  const mcp = /^mcp__(.+?)__(.+)$/.exec(name)
  const dotted = !mcp && /^[\w-]+(?:\.[\w-]+)+$/.test(name) ? name.split('.') : undefined
  const known = STEP_BY_NAME.get((mcp?.[2] ?? name).toLowerCase().replace(/[^a-z0-9]/g, ''))
  if (known && (!mcp || known.kind === 'quiet')) {
    if (known.kind === 'quiet' || !rest) return { ...known }
    if (known.kind === 'command') return { ...known, target: plainCommand(rest) || known.target }
    if (known.kind === 'edit' || known.kind === 'read' || known.now === 'Listing') {
      const files = rest.split(', ')
      return { ...known, target: files.slice(0, 3).map(shortPath).join(', ') + (files.length > 3 ? ` and ${files.length - 3} more` : '') }
    }
    // Codex's web search also opens pages, with the address in place of words.
    if (known.kind === 'web' && /^https?:\/\/\S+$/i.test(rest)) return { ...STEP_BY_NAME.get('webfetch')!, target: shortUrl(rest) }
    return { ...known, target: known.kind === 'web' ? rest.replace(/https?:\/\/\S+/gi, shortUrl) : shortPathsIn(rest) }
  }
  if (/_repl\.js$/.test(name)) return { ...STEP_BY_NAME.get('exec')!, target: rest || 'a script' }
  const what = mcp
    ? `${wordsOf(mcp[1]!)}: ${wordsOf(mcp[2]!)}`
    : dotted
      ? `${wordsOf(dotted.slice(-2, -1)[0]!)}: ${wordsOf(dotted.at(-1)!)}`
      : wordsOf(name) || 'a tool'
  return { kind: 'tool', now: 'Using', past: 'Used', target: rest ? `${what} · ${shortPathsIn(rest.replace(/https?:\/\/\S+/gi, shortUrl))}` : what }
}

/** What a tally counts, in the order it says them: one, many. */
const TALLY: readonly (readonly [Exclude<StepKind, 'note' | 'quiet'>, string, string])[] = [
  ['command', 'command', 'commands'],
  ['edit', 'edit', 'edits'],
  ['read', 'file read', 'file reads'],
  ['search', 'search', 'searches'],
  ['web', 'web lookup', 'web lookups'],
  ['image', 'image', 'images'],
  ['agent', 'subagent', 'subagents'],
  ['tool', 'tool call', 'tool calls'],
]

/** Adds (`by` 1) or takes back (`by` -1) one step in a card's totals. */
const countStep = (counts: StepCounts, a: Activity, by: 1 | -1): StepCounts => {
  const { kind } = describeStep(a.label)
  if (a.isWrapper || kind === 'note' || kind === 'quiet') return counts
  const next = { ...counts, [kind]: Math.max(0, (counts[kind] ?? 0) + by) }
  if (a.status === 'error') next.failed = Math.max(0, (counts.failed ?? 0) + by)
  return next
}

/**
 * Folds one step into a card: a new one, or a new label or status for one it has. Each step counts
 * once in the totals. A step without a label only closes one already shown, and doesn't clear its error.
 */
export const recordStep = (card: AgentCard, step: { id: string; label?: string; status: Activity['status'] }, isReplay = false) => {
  const old = card.activity.find(a => a.id === step.id)
  if (!old && !step.label) return
  // A card saved before totals were kept starts them from its steps, unless some have already dropped off.
  if (!card.counts && card.activity.length < MAX_STEPS) card.counts = card.activity.reduce((c, a) => countStep(c, a, 1), {} as StepCounts)
  const recount = (a: Activity, by: 1 | -1) => {
    if (card.counts) card.counts = countStep(card.counts, a, by)
  }
  if (old) {
    const next: Activity = { ...old, label: step.label ?? old.label, status: !step.label && old.status === 'error' ? 'error' : step.status }
    recount(old, -1)
    recount(next, 1)
    card.activity = card.activity.map(a => (a === old ? next : a))
    return
  }
  const added: Activity = { id: step.id, label: step.label!, status: step.status }
  // Codex lists a script cell and then the commands that run inside it: those say more, so the cell steps back.
  if (card.provider === 'codex' && !isExecCell(added.label) && describeStep(added.label).kind !== 'quiet') {
    card.activity = card.activity.map(a => {
      if (a.status !== 'running' || a.isWrapper || !isExecCell(a.label)) return a
      recount(a, -1)
      return { ...a, isWrapper: true }
    })
  }
  if (!isReplay) recount(added, 1)
  card.activity = [...card.activity, added].slice(-MAX_STEPS)
}

/** A card's work in words ("12 commands", "4 edits"), its failures, and whether only its last steps are known. */
export const cardTally = (card: Pick<AgentCard, 'counts' | 'activity'>): { parts: string[]; failed: number; isPartial: boolean } => {
  const counts = card.counts ?? card.activity.reduce((c, a) => countStep(c, a, 1), {} as StepCounts)
  const parts = TALLY.flatMap(([kind, one, many]) => {
    const n = counts[kind] ?? 0
    return n > 0 ? [`${n} ${n === 1 ? one : many}`] : []
  })
  if (counts.tool && parts.length > 1) parts.push(parts.pop()!.replace(' ', ' other '))
  return { parts, failed: counts.failed ?? 0, isPartial: !card.counts && card.activity.length >= MAX_STEPS }
}

export type ShownStep = Step & { id: string; status: Activity['status']; times: number }

/** The last `max` steps worth listing, oldest first; the same step several times in a row is one line. */
export const recentSteps = (card: Pick<AgentCard, 'activity' | 'status'>, max: number): ShownStep[] => {
  const out: ShownStep[] = []
  for (const a of card.activity) {
    if (a.isWrapper || (card.status === 'running' && a.status === 'running')) continue
    const step = describeStep(a.label)
    if (step.kind === 'quiet') continue
    const last = out.at(-1)
    if (last && last.past === step.past && last.target === step.target && last.status === a.status) {
      last.times++
      last.id = a.id
    } else out.push({ ...step, id: a.id, status: a.status, times: 1 })
  }
  return out.slice(-max)
}

/** The step a running card is on, and how many others run beside it. Work comes before waits and plan updates. */
export const currentStep = (card: Pick<AgentCard, 'activity'>): (Step & { others: number }) | undefined => {
  const running = card.activity.filter(a => a.status === 'running' && !a.isWrapper).map(a => describeStep(a.label))
  const work = running.filter(s => s.kind !== 'quiet')
  const step = work.at(-1) ?? running.at(-1)
  return step && { ...step, others: Math.max(0, work.length - 1) }
}

/** Keeps an agent's latest message by itself. A delta goes on with the message being written; anything else starts a new one. */
export const noteMessage = (card: AgentCard, text: string, isDelta = false) => {
  if (isDelta && card.isMessageOpen) card.lastMessage = ((card.lastMessage ?? '') + text).slice(0, MAX_MESSAGE)
  else if (!text.trim()) return
  else card.lastMessage = text.replace(/^\s*\n/, '').slice(0, MAX_MESSAGE)
  card.isMessageOpen = isDelta
}

/** The message being written is over: the next text starts another. */
export const endMessage = (card: AgentCard) => {
  if (card.isMessageOpen) card.isMessageOpen = false
}

const isThought = (line: string) => line.startsWith('∴')

const proseOf = (output: string) =>
  output
    .split('\n')
    .filter(l => !isThought(l))
    .join('\n')
    .trim()

/**
 * An agent's latest message. A card saved before messages were kept apart has only its whole output,
 * and a long message still being written goes on there: both read from the end (`isTail`).
 */
export const messageOf = (card: Pick<AgentCard, 'output' | 'lastMessage' | 'status'>): { text: string; isTail: boolean } => {
  const last = card.lastMessage?.trim()
  if (!last) return { text: proseOf(card.output), isTail: true }
  if (card.status !== 'running') return { text: last, isTail: false }
  return { text: last.length >= MAX_MESSAGE - 1 ? proseOf(card.output) : last, isTail: true }
}

/** The reasoning an agent is in the middle of: its last thought, unless it has said something since. */
export const latestThought = (output: string): string => {
  const line = output.split('\n').filter(l => l.trim() && l.trim() !== '∴').at(-1)
  return line && isThought(line) ? stripMarkdown(line.slice(1)) : ''
}

/** The output in runs of messages and of reasoning, in order, without the reasoning marks. */
export const outputParts = (output: string): { isThought: boolean; text: string }[] => {
  const out: { isThought: boolean; text: string }[] = []
  for (const line of output.split('\n')) {
    const thought = isThought(line)
    const last = out.at(-1)
    const text = thought ? line.replace(/^∴ ?/, '') : line
    if (last && (last.isThought === thought || !line.trim())) last.text += `\n${text}`
    else if (line.trim()) out.push({ isThought: thought, text })
  }
  return out.map(p => ({ ...p, text: p.text.trim() })).filter(p => p.text)
}

/** One line of markdown as plain text: no marks, a link as its words. */
export const stripMarkdown = (line: string): string =>
  line
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])/g, '$1')
    .replace(/`+([^`]*)`+/g, '$1')
    .replace(/\*\*|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const isFence = (line: string) => /^\s*(?:```|~~~)/.test(line)

/** Markdown for a card: headings as bold lines, since a card's own title is its only heading. */
export const cardMarkdown = (text: string, keepLines = false): string => {
  let inFence = false
  // "Summary" over the first line says no more than the card's own label for it.
  const lines = text.replace(/^\s*(?:#{1,6}\s+|\*\*)(?:final\s+)?(?:summary|results?|report|outcome)\s*:?(?:\*\*)?:?\s*\n+/i, '').split('\n')
  return lines
    .map((line, i) => {
      if (isFence(line)) inFence = !inFence
      if (inFence || isFence(line)) return line
      const heading = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)?.[1]
      if (heading) return `${i > 0 && lines[i - 1]!.trim() ? '\n' : ''}**${heading.replace(/\*\*/g, '')}**${lines[i + 1]?.trim() ? '\n' : ''}`
      // Separate messages sit on neighbouring lines of the output: markdown would run them together.
      return keepLines && line.trim() && lines[i + 1]?.trim() && !/^\s*\|/.test(line) ? `${line.trimEnd()}  ` : line
    })
    .join('\n')
}

/** Rows a line takes at `cols` characters. */
const rowsOf = (line: string, cols: number) => (line.trim() ? Math.ceil(line.length / Math.max(10, cols)) : 0)

const cutWords = (line: string, max: number, isTail: boolean) => {
  const cut = isTail ? line.slice(-max).replace(/^\S*\s+/, '') : line.slice(0, max).replace(/\s+\S*$/, '')
  // A mark whose other half was cut off would show as written.
  const whole = (['**', '`'] as const).reduce((s, m) => ((s.split(m).length - 1) % 2 ? s.replace(isTail ? m : new RegExp(`${m.replace(/\*/g, '\\*')}(?!.*${m.replace(/\*/g, '\\*')})`), '') : s), cut)
  return isTail ? `… ${whole}` : `${whole} …`
}

/** At most about `rows` rows of a message, from its start or (`isTail`) its end, cut between lines or words and with code fences closed. */
export const clipMessage = (text: string, rows: number, cols: number, isTail = false): { text: string; isCut: boolean } => {
  const lines = text.trim().split('\n')
  const order = isTail ? [...lines].reverse() : lines
  const kept: string[] = []
  let left = rows
  let isCut = false
  for (const line of order) {
    const need = rowsOf(line, cols)
    if (need > left) {
      isCut = true
      if (kept.length === 0 || left >= 2) kept.push(cutWords(line, Math.max(1, left) * cols, isTail))
      break
    }
    kept.push(line)
    left -= need
  }
  if (!isCut) return { text: lines.join('\n'), isCut: false }
  const shown = isTail ? kept.reverse() : kept
  while (shown.length && !shown[isTail ? 0 : shown.length - 1]!.trim()) isTail ? shown.shift() : shown.pop()
  if (shown.filter(isFence).length % 2) isTail ? shown.unshift('```') : shown.push('```')
  return { text: shown.join('\n'), isCut: true }
}

/** The first sentence that says something in a message: past headings, code, tables and rules. */
export const firstSentence = (text: string): string => {
  let inFence = false
  let heading = ''
  for (const raw of text.split('\n')) {
    if (isFence(raw)) {
      inFence = !inFence
      continue
    }
    if (inFence || /^\s*\|/.test(raw) || !/[\p{L}\p{N}]/u.test(raw)) continue
    const line = stripMarkdown(raw)
    // A heading or a bold line on its own names what follows; it serves only when nothing does.
    if (/^\s*#{1,6}\s/.test(raw) || /^\s*(\*\*|__)[^*_]+\1:?\s*$/.test(raw)) {
      heading ||= line
      continue
    }
    const words = line.split(/(?<=[.!?])\s+(?=\S)/)
    let sentence = words.shift() ?? ''
    while (sentence.length < 16 && words.length) sentence += ` ${words.shift()}`
    return sentence.replace(/[:.]$/, '')
  }
  return heading.replace(/[:.]$/, '')
}

/** How a finished card turned out, in one line: its error, or what its last message says first, or its tally. */
export const cardOutcome = (card: AgentCard): string => {
  if (card.status === 'error' && card.error) return card.error.split('\n').find(l => l.trim())?.trim() ?? ''
  const { text, isTail } = messageOf(card)
  // Without a message of its own, the last paragraph of the output is the nearest to an outcome.
  return firstSentence(isTail ? (text.split(/\n\s*\n/).at(-1) ?? '') : text) || cardTally(card).parts.join(' · ')
}

// ---------- the card ----------

const MAX_OUTPUT = 6000

const append = (card: AgentCard, text: string) => {
  card.output = (card.output + text).slice(-MAX_OUTPUT)
}

/** Folds one event into a harness card. */
export const applyHarnessEvent = (card: AgentCard, ev: HarnessEvent, knownSecrets?: readonly string[]) => {
  switch (ev.kind) {
    case 'model':
      card.model = ev.model
      break
    case 'text':
      card.isThinking = false
      if (ev.isDelta) append(card, ev.text)
      else append(card, `${card.output && !card.output.endsWith('\n') ? '\n' : ''}${ev.text.trimEnd()}\n`)
      noteMessage(card, ev.isLine ? `${ev.text}\n` : ev.text, ev.isDelta || ev.isLine)
      break
    case 'reason':
      endMessage(card)
      append(card, `${ev.text.split('\n').map(l => `∴ ${l}`).join('\n')}\n`)
      break
    case 'act': {
      card.isThinking = ev.status !== 'running'
      endMessage(card)
      recordStep(card, ev)
      break
    }
    case 'tokens':
      if (ev.isAdded) {
        const t = card.tokens
        card.tokens = {
          input: t.input + ev.tokens.input,
          output: t.output + ev.tokens.output,
          cacheRead: t.cacheRead + ev.tokens.cacheRead,
          cacheWrite: t.cacheWrite + ev.tokens.cacheWrite,
          reasoning: t.reasoning + ev.tokens.reasoning,
        }
      } else {
        card.tokens = { ...ev.tokens }
      }
      break
    case 'cost':
      card.costUsd = ev.isAdded ? (card.costUsd ?? 0) + ev.usd : ev.usd
      break
    case 'session':
      card.sessionRef = ev.id
      break
    case 'credits':
      card.aiCredits = ev.credits
      break
    case 'copilot-usage': {
      const mergeStatus = (a: CopilotModelUsage['aiCreditsStatus'], b: CopilotModelUsage['aiCreditsStatus']) =>
        !a ? b : !b || a === b ? a : 'partial'
      if (ev.models) {
        if (!ev.isAdded) card.modelUsage = ev.models
        else {
          card.modelUsage ??= {}
          for (const [id, usage] of Object.entries(ev.models)) {
            const old = card.modelUsage[id]
            card.modelUsage[id] = {
              tokens: old ? sumTokens(old.tokens, usage.tokens) : usage.tokens,
              aiCredits: old?.aiCredits === undefined && usage.aiCredits === undefined ? undefined : (old?.aiCredits ?? 0) + (usage.aiCredits ?? 0),
              aiCreditsStatus: mergeStatus(old?.aiCreditsStatus, usage.aiCreditsStatus),
            }
          }
        }
        card.tokens = Object.values(card.modelUsage).reduce((t, m) => sumTokens(t, m.tokens), tok(0, 0, 0, 0))
      }
      if (ev.credits !== undefined) card.aiCredits = ev.isAdded ? (card.aiCredits ?? 0) + ev.credits : ev.credits
      if (ev.creditsStatus) card.aiCreditsStatus = ev.isAdded ? mergeStatus(card.aiCreditsStatus, ev.creditsStatus) : ev.creditsStatus
      if (card.aiCreditsStatus === 'unavailable') card.aiCredits = undefined
      break
    }
    case 'error':
      if (!ev.isExitCode || !card.error) card.error = redactSecrets(stripAnsi(ev.text), knownSecrets).trim() || ev.text
      break
    case 'final':
      // What Claude gets as the report is what the card shows as the result.
      noteMessage(card, ev.text)
      break
  }
}

const sumTokens = (a: Tokens, b: Tokens): Tokens => ({
  input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite, reasoning: a.reasoning + b.reasoning,
})

// ---------- persisting cards across restarts ----------

export const CARD_TTL_MS = 3 * 86_400_000
export const CARD_STALE_MS = 2 * 60_000
/** Total serialized JSON byte budget for persisted cards across all sessions (safely under the 4 MiB store limit). */
export const CARD_MAX_BYTES = 1_500_000
export const CARDS_KEY_PREFIX = 'cards:'
export const cardsKey = (sessionId: string): string => `${CARDS_KEY_PREFIX}${sessionId}`

export type SavedSessionCards = { savedAt: number; cards: AgentCard[] }
export type SavedCards = Record<string, SavedSessionCards>
export type CardsIndexEntry = { savedAt: number; bytes: number }
export type CardsIndex = Record<string, CardsIndexEntry>

const utf8Encoder = new TextEncoder()
export const jsonBytes = (value: unknown): number => utf8Encoder.encode(JSON.stringify(value)).length

const snapshotCard = (c: AgentCard, maxOutput: number): AgentCard => {
  const output = typeof c.output === 'string' ? c.output : ''
  return {
    ...c,
    output: output.length > maxOutput ? output.slice(-maxOutput) : output,
    tokens: c.tokens ? { ...c.tokens } : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 },
    activity: Array.isArray(c.activity) ? c.activity.map(a => ({ ...a })) : [],
    ...(c.counts ? { counts: { ...c.counts } } : {}),
    ...(typeof c.lastMessage === 'string' ? { lastMessage: c.lastMessage.slice(0, Math.min(maxOutput, MAX_MESSAGE)) } : {}),
    ...(c.modelUsage
      ? {
          modelUsage: Object.fromEntries(
            Object.entries(c.modelUsage).map(([k, u]) => [k, { ...u, tokens: { ...u.tokens } }]),
          ),
        }
      : {}),
  }
}

const cleanCardList = (raw: unknown, maxOutput: number): AgentCard[] =>
  Array.isArray(raw)
    ? raw
        .filter((c): c is AgentCard => {
          const o = obj(c)
          return typeof o.id === 'string' && !!o.id && typeof o.provider === 'string' && typeof o.status === 'string'
        })
        .map(c => snapshotCard(c, maxOutput))
    : []

/**
 * Fits one session's cards into `maxBytes`: trims output of the oldest finished cards first,
 * then drops the oldest finished cards (and then oldest cards), and finally shrinks any single
 * remaining card's output and optional metadata until serialized JSON fits.
 */
const fitSessionCards = (
  cards: readonly AgentCard[],
  now: number,
  opts: { maxCards: number; maxOutput: number; maxBytes: number },
): SavedSessionCards => {
  const list = cards.slice(-opts.maxCards).map(c => snapshotCard(c, opts.maxOutput))
  const entry: SavedSessionCards = { savedAt: now, cards: list }
  if (jsonBytes(entry) <= opts.maxBytes) return entry
  // First, trim output of the oldest finished cards so cards stay listed while shedding bulk.
  for (const card of list) {
    if (jsonBytes(entry) <= opts.maxBytes) return entry
    if (card.status === 'running') continue
    let out = card.output
    while (out.length > 0 && jsonBytes(entry) > opts.maxBytes) {
      out = out.length <= 16 ? '' : out.slice(-Math.floor(out.length / 2))
      card.output = out
    }
    // The start of the last message is the card's one-line outcome: keep that much.
    if (card.lastMessage && jsonBytes(entry) > opts.maxBytes) card.lastMessage = card.lastMessage.slice(0, 200)
  }
  if (jsonBytes(entry) <= opts.maxBytes) return entry
  // Next, drop oldest finished cards first, then oldest remaining cards while more than one remains.
  while (list.length > 1 && jsonBytes(entry) > opts.maxBytes) {
    const finishedIdx = list.findIndex(c => c.status !== 'running')
    list.splice(finishedIdx >= 0 ? finishedIdx : 0, 1)
  }
  // If a single card still exceeds the budget, trim its output, then optional fields.
  if (list.length === 1 && jsonBytes(entry) > opts.maxBytes) {
    const card = list[0]!
    let out = card.output
    while (out.length > 0 && jsonBytes(entry) > opts.maxBytes) {
      out = out.length <= 16 ? '' : out.slice(-Math.floor(out.length / 2))
      card.output = out
    }
    if (jsonBytes(entry) > opts.maxBytes && card.lastMessage) card.lastMessage = undefined
    if (jsonBytes(entry) > opts.maxBytes && card.activity.length > 0) card.activity = []
    if (jsonBytes(entry) > opts.maxBytes && card.modelUsage) card.modelUsage = undefined
    if (jsonBytes(entry) > opts.maxBytes && card.error && card.error.length > 120) card.error = card.error.slice(0, 120)
    if (jsonBytes(entry) > opts.maxBytes) list.length = 0
  }
  return entry
}

/**
 * Merges one session's cards into the stored per-session map, trimming each card's
 * output to maxOutput, capping to maxCards, pruning entries older than ttlMs, and
 * enforcing a total serialized byte budget (dropping oldest sessions, then oldest
 * cards and their output).
 */
export const mergeSavedCards = (
  stored: unknown,
  sessionId: string,
  cards: readonly AgentCard[],
  now: number,
  opts: { maxCards?: number; maxOutput?: number; ttlMs?: number; maxBytes?: number } = {},
): SavedCards => {
  const maxCards = opts.maxCards ?? 40
  const maxOutput = opts.maxOutput ?? MAX_OUTPUT
  const ttlMs = opts.ttlMs ?? CARD_TTL_MS
  const maxBytes = opts.maxBytes ?? CARD_MAX_BYTES
  const next: SavedCards = {}
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const [sid, entry] of Object.entries(stored as Record<string, unknown>)) {
      if (!sid || sid === sessionId) continue
      const o = obj(entry)
      const savedAt = typeof o.savedAt === 'number' && Number.isFinite(o.savedAt) ? o.savedAt : undefined
      if (savedAt === undefined || !Array.isArray(o.cards) || now - savedAt > ttlMs) continue
      next[sid] = { savedAt, cards: o.cards as AgentCard[] }
    }
  }
  if (sessionId && cards.length > 0) {
    next[sessionId] = {
      savedAt: now,
      cards: cards.slice(-maxCards).map(c => snapshotCard(c, maxOutput)),
    }
  }
  if (jsonBytes(next) > maxBytes) {
    const others = Object.entries(next)
      .filter(([sid]) => sid !== sessionId)
      .sort((a, b) => a[1].savedAt - b[1].savedAt)
    for (const [sid] of others) {
      if (jsonBytes(next) <= maxBytes) break
      delete next[sid]
    }
    if (sessionId && next[sessionId] && jsonBytes(next) > maxBytes) {
      const overhead = jsonBytes({ [sessionId]: { savedAt: now, cards: [] } }) - jsonBytes({ savedAt: now, cards: [] })
      const fitted = fitSessionCards(next[sessionId]!.cards, now, {
        maxCards,
        maxOutput,
        maxBytes: Math.max(0, maxBytes - overhead),
      })
      if (fitted.cards.length > 0) next[sessionId] = fitted
      else delete next[sessionId]
    }
  }
  return next
}

/** Reads one session's saved cards from the legacy shared map; empty when absent or unreadable. */
export const loadSessionCards = (stored: unknown, sessionId: string, maxOutput = MAX_OUTPUT): AgentCard[] => {
  if (!sessionId || !stored || typeof stored !== 'object' || Array.isArray(stored)) return []
  return loadSingleSessionCards((stored as Record<string, unknown>)[sessionId], maxOutput)
}

/** Reads one session's saved cards from its own `cards:<sessionId>` store value. */
export const loadSingleSessionCards = (stored: unknown, maxOutput = MAX_OUTPUT): AgentCard[] => {
  const entry = obj(stored)
  return cleanCardList(entry.cards, maxOutput)
}

/** Parses the small `cards-index` map (`sessionId -> { savedAt, bytes }`), ignoring malformed entries. */
export const parseCardsIndex = (stored: unknown): CardsIndex => {
  const out: CardsIndex = {}
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return out
  for (const [sid, raw] of Object.entries(stored as Record<string, unknown>)) {
    if (!sid) continue
    const o = obj(raw)
    const savedAt = typeof o.savedAt === 'number' && Number.isFinite(o.savedAt) ? o.savedAt : undefined
    const bytes = typeof o.bytes === 'number' && Number.isFinite(o.bytes) && o.bytes >= 0 ? o.bytes : undefined
    if (savedAt === undefined || bytes === undefined) continue
    out[sid] = { savedAt, bytes }
  }
  return out
}

/**
 * Squares the index with the `cards:<sessionId>` keys really in the store. Sessions that save at the
 * same moment can overwrite each other's index entry, and cards the index doesn't list would never
 * be pruned. Returns the index without entries whose cards are gone, the other session ids it
 * misses, and whether this session has cards in the store, listed or not.
 */
export const reconcileCardsIndex = (indexStored: unknown, keys: readonly string[], sessionId: string): { index: CardsIndex; unlisted: string[]; hasOwn: boolean } => {
  const prev = parseCardsIndex(indexStored)
  const stored = new Set(keys.filter(k => k.startsWith(CARDS_KEY_PREFIX)).map(k => k.slice(CARDS_KEY_PREFIX.length)))
  return {
    index: Object.fromEntries(Object.entries(prev).filter(([sid]) => stored.has(sid))),
    unlisted: [...stored].filter(sid => sid !== sessionId && !(sid in prev)),
    hasOwn: stored.has(sessionId),
  }
}

/** The index entry for saved cards the index misses; one that can't be read counts as expired, so it is pruned. */
export const cardsIndexEntryOf = (stored: unknown): CardsIndexEntry => {
  const o = obj(stored)
  const isReadable = typeof o.savedAt === 'number' && Number.isFinite(o.savedAt) && Array.isArray(o.cards)
  return { savedAt: isReadable ? (o.savedAt as number) : 0, bytes: jsonBytes(stored ?? null) }
}

/** Another session held the store's lock: the next save usually gets through. */
export const isStoreBusy = (message: string): boolean => /lock/i.test(message)

/**
 * Plans a per-session card save: trims this session's entry, prunes expired sessions and
 * oldest other sessions until the indexed total fits within `maxBytes`, and returns the
 * entry to write to `cards:<sessionId>`, the updated `cards-index`, and session ids to delete.
 */
export const planCardsSave = (
  indexStored: unknown,
  sessionId: string,
  cards: readonly AgentCard[],
  now: number,
  opts: { maxCards?: number; maxOutput?: number; ttlMs?: number; maxBytes?: number } = {},
): { entry?: SavedSessionCards; index: CardsIndex; prune: string[] } => {
  const maxCards = opts.maxCards ?? 40
  const maxOutput = opts.maxOutput ?? MAX_OUTPUT
  const ttlMs = opts.ttlMs ?? CARD_TTL_MS
  const maxBytes = opts.maxBytes ?? CARD_MAX_BYTES
  const prev = parseCardsIndex(indexStored)
  const index: CardsIndex = {}
  const prune: string[] = []
  for (const [sid, meta] of Object.entries(prev)) {
    if (sid === sessionId) continue
    if (now - meta.savedAt > ttlMs) prune.push(sid)
    else index[sid] = meta
  }
  let entry: SavedSessionCards | undefined
  if (sessionId && cards.length > 0) {
    entry = fitSessionCards(cards, now, { maxCards, maxOutput, maxBytes })
    if (entry.cards.length > 0) {
      index[sessionId] = { savedAt: now, bytes: jsonBytes(entry) }
    } else {
      entry = undefined
    }
  }
  const totalBytes = () =>
    Object.values(index).reduce((sum, e) => sum + e.bytes, 0) + jsonBytes(index)
  if (totalBytes() > maxBytes) {
    const others = Object.entries(index)
      .filter(([sid]) => sid !== sessionId)
      .sort((a, b) => a[1].savedAt - b[1].savedAt)
    for (const [sid] of others) {
      if (totalBytes() <= maxBytes) break
      delete index[sid]
      prune.push(sid)
    }
    if (entry && totalBytes() > maxBytes) {
      const indexBytes = jsonBytes(index)
      const fitted = fitSessionCards(entry.cards, now, {
        maxCards,
        maxOutput,
        maxBytes: Math.max(0, maxBytes - indexBytes),
      })
      if (fitted.cards.length > 0) {
        entry = fitted
        index[sessionId] = { savedAt: now, bytes: jsonBytes(fitted) }
      } else {
        entry = undefined
        delete index[sessionId]
      }
    }
  }
  return { entry, index, prune }
}

/**
 * Migrates the legacy shared `cards` map into per-session `cards:<sessionId>` entries and
 * a `cards-index`, pruning expired entries and keeping total serialized bytes within `maxBytes`.
 */
export const migrateLegacyCards = (
  legacyStored: unknown,
  existingIndexStored: unknown,
  now: number,
  opts: { maxCards?: number; maxOutput?: number; ttlMs?: number; maxBytes?: number } = {},
): { sessions: Record<string, SavedSessionCards>; index: CardsIndex } => {
  const maxCards = opts.maxCards ?? 40
  const maxOutput = opts.maxOutput ?? MAX_OUTPUT
  const ttlMs = opts.ttlMs ?? CARD_TTL_MS
  const maxBytes = opts.maxBytes ?? CARD_MAX_BYTES
  const index = parseCardsIndex(existingIndexStored)
  for (const [sid, meta] of Object.entries(index)) {
    if (now - meta.savedAt > ttlMs) delete index[sid]
  }
  const sessions: Record<string, SavedSessionCards> = {}
  if (legacyStored && typeof legacyStored === 'object' && !Array.isArray(legacyStored)) {
    const entries = Object.entries(legacyStored as Record<string, unknown>)
      .map(([sid, raw]) => {
        const o = obj(raw)
        const savedAt = typeof o.savedAt === 'number' && Number.isFinite(o.savedAt) ? o.savedAt : undefined
        const cards = cleanCardList(o.cards, maxOutput).slice(-maxCards)
        return savedAt !== undefined && cards.length > 0 && now - savedAt <= ttlMs ? { sid, savedAt, cards } : undefined
      })
      .filter((x): x is { sid: string; savedAt: number; cards: AgentCard[] } => !!x)
      .sort((a, b) => b.savedAt - a.savedAt)
    let used = Object.values(index).reduce((s, e) => s + e.bytes, 0) + jsonBytes(index)
    for (const item of entries) {
      if (index[item.sid] && index[item.sid]!.savedAt >= item.savedAt) continue
      const remaining = maxBytes - used
      if (remaining <= 0) break
      const fitted = fitSessionCards(item.cards, item.savedAt, { maxCards, maxOutput, maxBytes: remaining })
      if (!fitted.cards.length) continue
      const bytes = jsonBytes(fitted)
      if (used + bytes > maxBytes) continue
      sessions[item.sid] = fitted
      index[item.sid] = { savedAt: item.savedAt, bytes }
      used += bytes
    }
  }
  return { sessions, index }
}

/**
 * Adjusts a restored card's status after a reload or restart. On a hot reload
 * (`isSameProcess`), Claude Code is still running, so running Claude subagents stay
 * running; on a fresh start they can't outlive the old process and become aborted.
 * A running external Codex card with no recent rollout event shouldn't spin forever.
 */
export const restoreCard = (card: AgentCard, now: number, staleMs = CARD_STALE_MS, isSameProcess = false): AgentCard => {
  if (card.status !== 'running') return card
  if (card.provider === 'claude') {
    return isSameProcess ? card : { ...card, status: 'aborted', isThinking: false, endedAt: card.endedAt ?? now }
  }
  if (card.isExternal && card.provider === 'codex') {
    const last = card.lastEventAt ?? card.startedAt
    if (now - last > staleMs) return { ...card, status: 'aborted', isThinking: false, endedAt: card.endedAt ?? last }
  }
  return card
}

// ---------- the tools ----------

const MAX_HINTED_MODELS = 15

const modelsHint = (h: Harness) => {
  const ids = (h.models ?? []).map(m => m.id)
  if (!ids.length) return ''
  const more = ids.length > MAX_HINTED_MODELS ? ` and ${ids.length - MAX_HINTED_MODELS} more` : ''
  return `, models ${ids.slice(0, MAX_HINTED_MODELS).join(', ')}${more}`
}

/** Every configured task that can resolve to an enabled harness (primary or any fallback), so the tool schema stays stable across quota shifts. */
export const harnessTaskNames = (routing: Routing, harnesses: readonly Harness[]): string[] => {
  if (!routing.isOn) return []
  const enabledIds = new Set(harnesses.filter(h => h.isEnabled).map(h => h.id))
  const out: string[] = []
  for (const r of routing.routes) {
    const targets = [r.target, ...(r.fallbacks ?? []).map(f => f.target)]
    if (targets.some(t => enabledIds.has(t))) out.push(r.task)
  }
  return out
}

export const agentRunSpec = (
  enabled: readonly Harness[],
  routes: readonly RoutedTask[] = [],
  configuredHarnessTasks: readonly string[] = [],
): ToolSpec => {
  const tasks = routes.filter((r): r is Extract<RoutedTask, { kind: 'harness' }> => r.kind === 'harness')
  const taskEnum = [...new Set([...tasks.map(r => r.task), ...configuredHarnessTasks])]
  return {
    name: 'agent_run',
    description:
      'Start a task with another coding agent CLI (a harness set up in the Agents pane) in the background; returns at once with a run id. ' +
      'The run is its own process and survives session drops; its live output, model and tokens show in the Agents pane. ' +
      "When it finishes, its final report arrives as a new message: don't poll, sleep or wait for it. agent_result reads a run on demand. " +
      (enabled.length
        ? `Harnesses: ${enabled.map(h => `${h.id} (${h.name}${h.model ? `, default model ${h.model}` : ''}${h.autoTier ? `, Auto profile ${h.autoTier}` : ''}${h.maxAiCredits !== undefined ? `, limit ${h.maxAiCredits} AI credits` : ''}${harnessEfforts(h).length ? `, effort ${harnessEfforts(h).join('|')}` : ''}${modelsHint(h)})`).join('; ')}. `
        : 'No harness is enabled yet: the person adds them under ⚙ Settings in the Agents pane. ') +
      (tasks.length
        ? `Task routing is on: pass \`task\` instead of harness and model to use the person's pick (${tasks.map(r => `${r.task} → ${r.harness}${r.model ? ` ${r.model}` : ''}${r.effort ? ` effort ${r.effort}` : ''}`).join('; ')}). `
        : '') +
      'For OpenAI Codex use the codex tool instead. Pass `resume` with a session id from an earlier report to continue that conversation.',
    inputSchema: {
      type: 'object',
      properties: {
        harness: enabled.length
          ? { type: 'string', enum: enabled.map(h => h.id), description: taskEnum.length ? 'Which harness runs the task; `task` picks it when left out.' : 'Which harness runs the task.' }
          : { type: 'string', description: 'Which harness runs the task.' },
        ...(taskEnum.length
          ? { task: { type: 'string', enum: taskEnum, description: 'The kind of task: it runs on the harness and model the person routed it to. An explicit harness or model wins.' } }
          : {}),
        prompt: { type: 'string', description: 'The task.' },
        title: { type: 'string', description: 'A few words shown on the card.' },
        model: { type: 'string', description: "Model override; the harness's default when unset." },
        effort: { type: 'string', description: "Reasoning effort, for a harness whose CLI takes one (the levels are listed with each harness). With `task`, the route's effort applies unless this is set." },
        autoTier: { type: 'string', description: 'Copilot Auto routing profile, such as efficiency, balance, intelligence, hydrafusion or hydrafusion-max. Requires Auto and account support; not BYOK.' },
        maxAiCredits: { type: 'number', minimum: 30, description: 'Copilot session-wide soft AI credit limit, including subagents. Overrides the harness limit; at least 30.' },
        cwd: { type: 'string', description: 'Working directory; defaults to the session cwd.' },
        resume: { type: 'string', description: "The harness's session id to continue." },
      },
      required: taskEnum.length ? ['prompt'] : ['harness', 'prompt'],
      additionalProperties: false,
    },
  }
}

// ---------- task routing: who does which kind of task ----------

/** The kinds of task offered at first, with what each covers; the person can add more. */
export const DEFAULT_TASKS: { task: string; hint: string }[] = [
  { task: 'planning', hint: 'planning a change before it is built: the approach, the steps and the open questions' },
  { task: 'implement', hint: 'writing or changing code' },
  { task: 'review', hint: 'reviewing a diff, branch or pull request' },
  { task: 'research', hint: 'finding things out from docs, the web or a codebase' },
  { task: 'image', hint: 'generating or editing images' },
  { task: 'ui', hint: 'UI and visual design' },
]

export const DEFAULT_ROUTING: Routing = { isOn: false, routes: DEFAULT_TASKS.map(t => ({ task: t.task, target: '' })) }

export const DEFAULT_FALLBACK_AT = 90
export const FALLBACK_AT_OPTIONS: readonly number[] = [80, 90, 95]

/** The longest description a task keeps. */
export const TASK_HINT_MAX = 500

/** What a task covers: the person's own description, else the built-in one for a default task. */
export const taskHint = (task: string, hint?: string): string | undefined =>
  hint?.trim() || DEFAULT_TASKS.find(t => t.task === task)?.hint

/** A description as stored: one line of plain text, trimmed and capped; undefined when empty. */
export const cleanTaskHint = (hint: unknown): string | undefined => {
  if (typeof hint !== 'string') return undefined
  const one = hint.replace(/\s+/g, ' ').trim().slice(0, TASK_HINT_MAX).trim()
  return one || undefined
}

/**
 * The routes with the built-in tasks they lack added back, each in its built-in place:
 * right after the last built-in task that comes before it (first when there is none), so `planning` lands
 * first and the person's own tasks stay after the built-in ones.
 */
export const withDefaultTasks = (routes: readonly TaskRoute[]): TaskRoute[] => {
  const order = (task: string) => DEFAULT_TASKS.findIndex(t => t.task === task)
  const out = [...routes]
  for (const [i, t] of DEFAULT_TASKS.entries()) {
    if (out.some(r => r.task === t.task)) continue
    const before = out.findLastIndex(r => order(r.task) >= 0 && order(r.task) < i)
    out.splice(before + 1, 0, { task: t.task, target: '' })
  }
  return out
}

/** A task name as Claude passes it: lowercase words joined by dashes. */
export const taskSlug = (name: string): string => slugId(name)

/** Picks the next stable fallback id not already used in `existing`. */
export const newFallbackId = (existing: readonly RouteFallback[]): string => {
  const used = new Set(existing.map(f => f.id).filter(Boolean))
  for (let n = 1; ; n++) {
    const id = `fb${n}`
    if (!used.has(id)) return id
  }
}

const cleanRouteFallback = (raw: unknown, usedIds: Set<string>): RouteFallback | undefined => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const o = obj(raw)
  const target = typeof o.target === 'string' ? o.target : ''
  const rawId = str(o.id)?.trim()
  let id = rawId && !usedIds.has(rawId) ? rawId : undefined
  if (!id) {
    for (let n = 1; ; n++) {
      const candidate = `fb${n}`
      if (!usedIds.has(candidate)) {
        id = candidate
        break
      }
    }
  }
  usedIds.add(id)
  return {
    id,
    target,
    ...(str(o.model) ? { model: o.model as string } : {}),
    ...(str(o.effort) ? { effort: o.effort as string } : {}),
  }
}

/** The stored routing, with anything unreadable left out; the defaults when nothing is stored. */
export const loadRouting = (stored: unknown): Routing => {
  if (!stored || typeof stored !== 'object') return DEFAULT_ROUTING
  const o = stored as Partial<Routing>
  const seen = new Set<string>()
  const routes: TaskRoute[] = []
  for (const raw of Array.isArray(o.routes) ? o.routes : []) {
    const r = obj(raw)
    const task = typeof r.task === 'string' ? taskSlug(r.task) : ''
    if (!task || seen.has(task)) continue
    seen.add(task)
    const usedFbIds = new Set<string>()
    const fallbacks = Array.isArray(r.fallbacks)
      ? r.fallbacks.map(item => cleanRouteFallback(item, usedFbIds)).filter((f): f is RouteFallback => !!f)
      : []
    const hint = cleanTaskHint(r.hint)
    routes.push({
      task,
      ...(hint ? { hint } : {}),
      target: typeof r.target === 'string' ? r.target : '',
      ...(str(r.model) ? { model: r.model as string } : {}),
      ...(str(r.effort) ? { effort: r.effort as string } : {}),
      ...(fallbacks.length ? { fallbacks } : {}),
    })
  }
  const fallbackAt =
    typeof o.fallbackAt === 'number' && Number.isFinite(o.fallbackAt) && o.fallbackAt >= 1 && o.fallbackAt <= 100
      ? Math.round(o.fallbackAt)
      : undefined
  return {
    isOn: o.isOn === true,
    routes,
    ...(fallbackAt !== undefined ? { fallbackAt } : {}),
  }
}

/** Why a route switched away from its primary agent. */
export type RouteFallbackFrom = {
  name: string
  percent?: number
  label?: string
  problem?: string
}

/** The primary agent is at or above the fallback threshold and no fallback is free. */
export type RouteNearLimit = {
  name: string
  percent: number
  label: string
}

/** A route that can run now, as Claude is told about it. */
export type RoutedTask = (
  | { kind: 'harness'; task: string; harness: string; name: string; model?: string; effort?: string }
  | { kind: 'codex'; task: string; model?: string; effort?: string }
  | { kind: 'claude'; task: string; model?: string; effort?: string }
) & {
  /** The person's description of the task, when they wrote one. */
  hint?: string
  fallbackFrom?: RouteFallbackFrom
  nearLimit?: RouteNearLimit
}

/** A route's effort, when its agent takes that effort; a stale pick (another harness, another CLI) is left out. */
export const routeEffort = (r: RouteTarget, harnesses: readonly Harness[]): string | undefined => {
  const effort = r.effort?.trim()
  if (!effort) return undefined
  const choices = routeEffortChoices(r.target, harnesses.find(h => h.id === r.target))
  return choices && 'levels' in choices && choices.levels.includes(effort) ? effort : undefined
}

/** Why a route can't run now; undefined when it can, or has no target. */
export const routeProblem = (r: RouteTarget, harnesses: readonly Harness[], isCodexOn: boolean): string | undefined => {
  if (!r.target || r.target === 'claude') return undefined
  if (r.target === 'codex') return isCodexOn ? undefined : 'the built-in Codex is off'
  const h = harnesses.find(x => x.id === r.target)
  if (!h) return `there is no harness "${r.target}"`
  return h.isEnabled ? undefined : `${h.name} is switched off`
}

/** Human name for a route target, used in fallback notes and toasts. */
export const routeTargetName = (target: string, harnesses: readonly Harness[]): string =>
  target === 'codex' ? 'Codex' : target === 'claude' ? 'Claude' : (harnesses.find(h => h.id === target)?.name ?? target)

/** Readings older than 30 minutes are ignored unless resetsAt is still in the future and the reading is under 6 hours old. */
export const FRESH_USAGE_READING_MS = 30 * 60_000
export const MAX_FUTURE_RESET_READING_MS = 6 * 60 * 60_000

/** Whether a harness is pointed at a user-supplied BYOK endpoint/key instead of its CLI's own subscription quota. */
export const isByokHarness = (h: Pick<Harness, 'provider'>): boolean =>
  !!(h.provider && (h.provider.baseUrl?.trim() || h.provider.apiKey?.trim()))

/** Which usage-meter provider a route target draws from, and Antigravity's model group when relevant. */
export const routeMeterProvider = (
  target: string,
  model: string | undefined,
  harnesses: readonly Harness[],
): { provider: MeterProvider; agyGroup?: AgyFamily } | undefined => {
  if (!target) return undefined
  if (target === 'codex') return { provider: 'codex' }
  if (target === 'claude') return { provider: 'claude' }
  const h = harnesses.find(x => x.id === target)
  if (!h) return undefined
  const hasByok = isByokHarness(h)
  if (h.preset === 'claude-cli' || h.parser === 'claude') return hasByok ? undefined : { provider: 'claude' }
  if (h.preset === 'copilot' || h.parser === 'copilot') return hasByok ? undefined : { provider: 'copilot' }
  if (h.preset === 'antigravity' || h.parser === 'antigravity') {
    const effModel = model?.trim() || h.model?.trim() || ''
    return { provider: 'antigravity', agyGroup: effModel ? agyFamilyOf(effModel) : 'gemini' }
  }
  if (h.preset === 'opencode' || h.parser === 'opencode') {
    const effModel = (model?.trim() || h.model?.trim() || '').toLowerCase()
    return effModel.startsWith('github-copilot/') ? { provider: 'copilot' } : undefined
  }
  return undefined
}

const CLAUDE_MODEL_WINDOW_RE = /\b(opus|sonnet|haiku|fable|mythos)\b/i

/** Whether a Claude limit window applies to `model`: general windows (5h, 7d, spend) always apply; model-specific ones only when matching. */
const claudeWindowApplies = (w: LimitWindow, model: string | undefined): boolean => {
  const family = CLAUDE_MODEL_WINDOW_RE.exec(`${w.label} ${w.name ?? ''}`)?.[1]?.toLowerCase()
  if (!family) return true
  return !!model && model.toLowerCase().includes(family)
}

const limitWindowLabel = (w: LimitWindow): string => {
  if (w.label === '5h') return '5-hour limit'
  if (w.label === '7d') return 'weekly limit'
  if (w.label === 'mo') return 'monthly limit'
  if (w.name) return w.name.replace(/^(Weekly|Monthly|Spend)\b/, m => m.toLowerCase())
  return `${w.label} limit`
}

/** Highest live usage percent among the windows for `target`/`model`; undefined when no live reading applies. */
export const targetUsage = (
  target: string,
  model: string | undefined,
  harnesses: readonly Harness[],
  limits: Limits | undefined,
  now: number,
): { provider: MeterProvider; percent: number; label: string } | undefined => {
  if (!limits) return undefined
  const info = routeMeterProvider(target, model, harnesses)
  if (!info) return undefined
  const readAt = limits.readAt?.[info.provider]
  const age = readAt !== undefined && now > 0 ? now - readAt : 0
  if (age > MAX_FUTURE_RESET_READING_MS) return undefined
  const requireFutureReset = age > FRESH_USAGE_READING_MS
  const h = target !== 'codex' && target !== 'claude' ? harnesses.find(x => x.id === target) : undefined
  const effModel = model?.trim() || h?.model?.trim() || undefined
  const raw: readonly LimitWindow[] =
    info.provider === 'codex'
      ? limits.codex
      : info.provider === 'claude'
        ? limits.claude.filter(w => claudeWindowApplies(w, effModel))
        : info.provider === 'copilot'
          ? (limits.copilot ?? [])
          : (limits.antigravity ?? []).filter(w => agyFamily(w) === (info.agyGroup ?? 'gemini'))
  const live = raw.filter(w => {
    if (isResetPast(w, now)) return false
    if (requireFutureReset && (w.resetsAt === undefined || w.resetsAt <= now)) return false
    return true
  })
  if (!live.length) return undefined
  const worst = live.reduce((best, w) => (w.percent > best.percent ? w : best))
  return { provider: info.provider, percent: worst.percent, label: limitWindowLabel(worst) }
}

const toRoutedTask = (
  task: string,
  pick: RouteTarget,
  harnesses: readonly Harness[],
  extra: { fallbackFrom?: RouteFallbackFrom; nearLimit?: RouteNearLimit } = {},
): RoutedTask => {
  const model = pick.model?.trim() || undefined
  const effort = routeEffort(pick, harnesses)
  const base: RoutedTask =
    pick.target === 'codex'
      ? { kind: 'codex', task, model, effort }
      : pick.target === 'claude'
        ? { kind: 'claude', task, model, effort }
        : { kind: 'harness', task, harness: pick.target, name: harnesses.find(h => h.id === pick.target)?.name ?? pick.target, model, effort }
  return {
    ...base,
    ...(extra.fallbackFrom ? { fallbackFrom: extra.fallbackFrom } : {}),
    ...(extra.nearLimit ? { nearLimit: extra.nearLimit } : {}),
  }
}

/** Resolves one configured TaskRoute against current availability and usage limits. */
export const effectiveRouteFor = (
  r: TaskRoute,
  harnesses: readonly Harness[],
  isCodexOn: boolean,
  limits: Limits | undefined,
  now: number,
  fallbackAt = DEFAULT_FALLBACK_AT,
): RoutedTask | undefined => {
  if (!r.target) return undefined
  const primaryProblem = routeProblem(r, harnesses, isCodexOn)
  const primaryUsage = primaryProblem ? undefined : targetUsage(r.target, r.model, harnesses, limits, now)
  const needsFallback = !!primaryProblem || (primaryUsage !== undefined && primaryUsage.percent >= fallbackAt)
  if (!needsFallback) return toRoutedTask(r.task, r, harnesses)
  const primaryName = routeTargetName(r.target, harnesses)
  for (const fb of r.fallbacks ?? []) {
    if (!fb.target) continue
    if (routeProblem(fb, harnesses, isCodexOn)) continue
    const fbUsage = targetUsage(fb.target, fb.model, harnesses, limits, now)
    if (fbUsage !== undefined && fbUsage.percent >= fallbackAt) continue
    const fallbackFrom: RouteFallbackFrom = primaryUsage
      ? { name: primaryName, percent: Math.round(primaryUsage.percent), label: primaryUsage.label }
      : { name: primaryName, problem: primaryProblem }
    return toRoutedTask(r.task, fb, harnesses, { fallbackFrom })
  }
  if (primaryProblem) return undefined
  return toRoutedTask(r.task, r, harnesses, {
    nearLimit: primaryUsage ? { name: primaryName, percent: Math.round(primaryUsage.percent), label: primaryUsage.label } : undefined,
  })
}

/** Effective routes taking usage limits and fallbacks into account. */
export const effectiveRoutes = (
  routing: Routing,
  harnesses: readonly Harness[],
  isCodexOn: boolean,
  limits: Limits | undefined,
  now: number,
): RoutedTask[] => {
  if (!routing.isOn) return []
  const threshold = routing.fallbackAt ?? DEFAULT_FALLBACK_AT
  const out: RoutedTask[] = []
  for (const r of routing.routes) {
    const resolved = effectiveRouteFor(r, harnesses, isCodexOn, limits, now, threshold)
    if (resolved) out.push(r.hint ? { ...resolved, hint: r.hint } : resolved)
  }
  return out
}

/** The routes Claude can follow: routing on, a target set, there and switched on. */
export const routedTasks = (routing: Routing, harnesses: readonly Harness[], isCodexOn: boolean): RoutedTask[] => {
  if (!routing.isOn) return []
  const out: RoutedTask[] = []
  for (const r of routing.routes) {
    if (!r.target || routeProblem(r, harnesses, isCodexOn)) continue
    const routed = toRoutedTask(r.task, r, harnesses)
    out.push(r.hint ? { ...routed, hint: r.hint } : routed)
  }
  return out
}

/** Plain reason a fallback was used (with exact percent), for the pane, toasts and agent_run replies. */
export const fallbackReason = (from: RouteFallbackFrom): string =>
  from.percent !== undefined
    ? `${from.name} is at ${Math.round(from.percent)}% of its ${from.label ?? 'limit'}`
    : from.problem
      ? `${from.name} is unavailable (${from.problem})`
      : `${from.name} is unavailable`

/** Stable fallback reason without exact percentages, so small quota changes don't resend the routing note. */
const fallbackNoteReason = (from: RouteFallbackFrom): string =>
  from.percent !== undefined
    ? `${from.name} is near its ${from.label ?? 'limit'}`
    : from.problem
      ? `${from.name} is unavailable (${from.problem})`
      : `${from.name} is unavailable`

const routeLine = (r: RoutedTask): string => {
  const hint = taskHint(r.task, r.hint)
  const what = `${r.task}${hint ? ` (${hint})` : ''}`
  const picks = `${r.model ? `, model ${r.model}` : ''}${r.effort ? `, effort ${r.effort}` : ''}`
  const base =
    r.kind === 'codex'
      ? `- ${what}: the codex tool (not \`codex exec\` through a shell, so the run shows in Agent Deck)${picks}`
      : r.kind === 'claude'
        ? `- ${what}: a Claude subagent (the Agent tool${picks})`
        : `- ${what}: agent_run with task "${r.task}" (${r.name}${picks})`
  if (r.fallbackFrom) return `${base} — fallback: ${fallbackNoteReason(r.fallbackFrom)}.`
  if (r.nearLimit) {
    return `${base} — ${r.nearLimit.name} is near its ${r.nearLimit.label} and no fallback is free; warn the person before starting large work.`
  }
  return `${base}.`
}

/** How planning runs when it is routed: the planner asks, the person answers here, the same planner carries on. */
export const PLANNING_LOOP =
  'Planning: brief the planning agent to change no files (the codex tool: sandbox read-only) and not to guess. ' +
  'It ends its report with the plan so far, then its open questions and recommendations, each with the options and its pick. ' +
  'When that report comes back, put those questions to the person here (AskUserQuestion where you have it, one question per decision, its pick first), ' +
  "then send the person's answers, in their words, back to the same planning agent so it finishes the plan: " +
  "the codex tool with `resume` set to the report's thread id, agent_run with `resume` set to its session id, or SendMessage to the Claude subagent. " +
  'Repeat until it has no open questions, then show the person the final plan before any work on it starts.'

/** The note that tells the main thread who does what; undefined when routing is off or nothing is routed. */
export const routingNote = (routes: readonly RoutedTask[]): string | undefined =>
  routes.length
    ? [
        'agent-deck task routing is on. The person picked who does each kind of task:',
        ...routes.map(routeLine),
        ...(routes.some(r => r.fallbackFrom) ? ['Use the fallback until the note changes.'] : []),
        ...(routes.some(r => r.task === 'planning') ? [PLANNING_LOOP] : []),
        'Hand matching work to that agent in the background with a complete brief, then carry on or end your turn while it runs. ' +
          'Keep quick questions and small edits yourself. Check a report before you tell the person the work is done. ' +
          'If the routed agent fails or is unavailable, say so and ask before using another. Place tasks not listed as usual.',
      ].join('\n')
    : undefined

export const ROUTING_OFF_NOTE = 'agent-deck task routing is now off: ignore the earlier routing note and place work as usual.'

/** What to tell the model with the next prompt, given the routing note it already has (`last`) and the one it should have. */
export const routingContext = (want: string | undefined, last: string | undefined): string | undefined =>
  want === last ? undefined : (want ?? (last ? ROUTING_OFF_NOTE : undefined))

/**
 * The harness and model an agent_run call runs on:
 * - an explicit harness resolves against its own matching route entry (primary or fallback) with that entry's model/effort;
 * - an explicit model override applies to the primary destination, is checked for quota there, and is never carried onto a different fallback harness;
 * - otherwise uses the task's effective route (primary or first free fallback).
 */
export const resolveRun = (
  input: { harness?: string; task?: string; model?: string; effort?: string },
  routing: Routing,
  harnesses: readonly Harness[],
  isCodexOn: boolean,
  limits?: Limits,
  now = 0,
): { harness: string; model?: string; effort?: string; fallbackFrom?: RouteFallbackFrom; nearLimit?: RouteNearLimit } | { error: string } => {
  const asked = { harness: input.harness!, model: input.model, effort: input.effort }
  if (!input.task) return input.harness ? asked : { error: 'Name a harness, or a routed task.' }
  const task = taskSlug(input.task)
  const r = routing.routes.find(x => x.task === task)
  if (!routing.isOn || !r?.target) {
    if (input.harness) return asked
    return { error: `No route for the task "${input.task}"${routing.isOn ? '' : ': task routing is off'}. Name a harness instead.` }
  }
  const effortFor = (entry: RouteTarget | undefined, harnessId: string, model: string | undefined): string | undefined => {
    if (input.effort !== undefined) return input.effort
    if (!entry) return undefined
    const h = harnesses.find(x => x.id === harnessId)
    const effectiveModel = model ?? h?.model
    // Plans may restrict Copilot Fusion effort to the CLI's default, so don't inherit a route's effort onto Fusion unless set explicitly.
    return !(h?.parser === 'copilot' && isFusionModel(effectiveModel)) ? routeEffort(entry, harnesses) : undefined
  }
  if (input.harness) {
    const matchedEntry: RouteTarget | undefined =
      r.target === input.harness ? r : (r.fallbacks ?? []).find(fb => fb.target === input.harness)
    const model = input.model ?? (matchedEntry?.model?.trim() || undefined)
    const effort = effortFor(matchedEntry, input.harness, model)
    return { harness: input.harness, model, effort }
  }
  const threshold = routing.fallbackAt ?? DEFAULT_FALLBACK_AT
  // Check primary quota with the caller's explicit model override when given (e.g. an Argon model on an Antigravity route).
  const primaryCandidate: TaskRoute = input.model ? { ...r, model: input.model } : r
  const eff = effectiveRouteFor(primaryCandidate, harnesses, isCodexOn, limits, now, threshold)
  if (!eff) {
    const problem = routeProblem(r, harnesses, isCodexOn) ?? 'unavailable'
    return { error: `The "${task}" route can't run: ${problem}. Tell the person, and ask before using another agent.` }
  }
  const effTarget = eff.kind === 'harness' ? eff.harness : eff.kind
  // Never carry a primary-targeted model override onto a different fallback harness.
  const model = !eff.fallbackFrom && input.model ? input.model : eff.model
  const effort =
    input.effort ??
    (eff.kind === 'harness'
      ? (() => {
          const h = harnesses.find(x => x.id === eff.harness)
          const effectiveModel = model ?? h?.model
          return !(h?.parser === 'copilot' && isFusionModel(effectiveModel)) ? eff.effort : undefined
        })()
      : eff.effort)
  const picks = [model ? `model ${model}` : '', effort ? `effort ${effort}` : ''].filter(Boolean).join(' and ')
  const fbNote = eff.fallbackFrom ? ` (fallback: ${fallbackReason(eff.fallbackFrom)})` : ''
  if (eff.kind === 'codex') {
    return { error: `The "${task}" task goes to the built-in Codex${fbNote}: use the codex tool${picks ? ` with ${picks}` : ''}.` }
  }
  if (eff.kind === 'claude') {
    return { error: `The "${task}" task goes to a Claude subagent${fbNote}: use the Agent tool${picks ? ` with ${picks}` : ''}.` }
  }
  return {
    harness: effTarget,
    model,
    effort,
    ...(eff.fallbackFrom ? { fallbackFrom: eff.fallbackFrom } : {}),
    ...(eff.nearLimit ? { nearLimit: eff.nearLimit } : {}),
  }
}

/** Why an effort can't go to a harness; undefined when it can, or none was asked. */
export const effortProblem = (h: Pick<Harness, 'name' | 'parser' | 'args'>, effort: string | undefined): string | undefined => {
  if (!effort) return undefined
  const levels = harnessEfforts(h)
  if (!levels.length) return `${h.name}'s CLI takes no effort setting; leave effort out.`
  return levels.includes(effort) ? undefined : `${h.name} takes effort ${levels.join(', ')}, not "${effort}".`
}

// ---------- usage limits: how old a reading is ----------

/** A reading older than this says how old it is. */
export const STALE_READING_MS = 15 * 60_000

/** 42m, 3h, 2d: a span in its largest whole unit, rounded. */
export const fmtSpan = (ms: number): string => {
  const mins = Math.max(0, Math.round(ms / 60000))
  return mins < 60 ? `${mins}m` : mins < 2880 ? `${Math.round(mins / 60)}h` : `${Math.round(mins / 1440)}d`
}

/** "updated 3h ago" for a reading older than a quarter hour (or always, with `isAlways`); undefined while fresh or never read. */
export const readingAge = (at: number | undefined, now: number, isAlways = false): string | undefined =>
  at === undefined || (!isAlways && now - at < STALE_READING_MS) ? undefined : `updated ${fmtSpan(now - at)} ago`

/** Whether a window's reset time has passed: the reading predates the reset, so it no longer says how much is used. */
export const isResetPast = (w: LimitWindow, now: number): boolean => w.resetsAt !== undefined && w.resetsAt <= now

/** What a window says about its reset: when it comes, or, once that time has passed, that it reset since this reading. */
export const resetNote = (w: LimitWindow, now: number): string | undefined =>
  w.resetsAt === undefined ? undefined : isResetPast(w, now) ? 'reset since this reading' : `resets in ${fmtSpan(w.resetsAt - now)}`

/** Each provider's highest percent, for the one-line view of collapsed usage limits; a window past its reset doesn't count. */
export const limitSummary = (rows: readonly { name: string; windows: readonly LimitWindow[] }[], now: number): { name: string; percent?: number }[] =>
  rows.map(r => {
    const live = r.windows.filter(w => !isResetPast(w, now))
    return { name: r.name, percent: live.length ? Math.max(...live.map(w => w.percent)) : undefined }
  })

// ---------- which usage windows show, and in what order ----------

/** The Antigravity meter views: the Select at the right of its title row. */
export const AGY_VIEWS: readonly { value: AgyView; label: string }[] = [
  { value: 'basic', label: 'Basic' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'all', label: 'All' },
]

/** A window's length: its stable span, else the last word of its tag (a reading saved before spans were kept). */
const spanOf = (w: LimitWindow): string => w.span ?? w.label.split(' ').pop() ?? w.label
const SPAN_RANK: Record<string, number> = { '5h': 0, '7d': 1 }
const spanRank = (w: LimitWindow) => SPAN_RANK[spanOf(w)] ?? 2

/** An Antigravity window's model family: its stable group, else read from its tag (a reading saved before groups were kept). */
export const agyFamily = (w: LimitWindow): AgyFamily =>
  w.group === 'gemini' || w.group === 'argon' || w.group === 'other' ? w.group : agyFamilyOf(w.label)
const FAMILY_RANK: Record<AgyFamily, number> = { gemini: 0, argon: 1, other: 2 }

/**
 * A provider's windows in the order the meters show them: the 5-hour window before the weekly one,
 * anything else after, as it came. `byFamily` groups Antigravity's by model family first: Gemini,
 * then Argon, then the rest (Claude & GPT).
 */
export const orderWindows = (ws: readonly LimitWindow[], byFamily = false): LimitWindow[] =>
  ws
    .map((w, i) => ({ w, i }))
    .sort((a, b) => (byFamily ? FAMILY_RANK[agyFamily(a.w)] - FAMILY_RANK[agyFamily(b.w)] : 0) || spanRank(a.w) - spanRank(b.w) || a.i - b.i)
    .map(x => x.w)

/** The Antigravity windows a view shows, in order. Basic: Gemini's. Gemini: Gemini's and Argon's. All: every one. */
export const agyWindows = (ws: readonly LimitWindow[], view: AgyView = 'basic'): LimitWindow[] =>
  orderWindows(
    ws.filter(w => view === 'all' || agyFamily(w) === 'gemini' || (view === 'gemini' && agyFamily(w) === 'argon')),
    true,
  )

/** The windows a provider's meters show: Antigravity's by its view, every other provider's all of them; each in order. */
export const shownWindows = (p: MeterProvider, ws: readonly LimitWindow[], agyView?: AgyView): LimitWindow[] =>
  p === 'antigravity' ? agyWindows(ws, agyView) : orderWindows(ws)

/**
 * Orders usage-meter entries: Claude first (this is Claude Code), then the rest
 * alphabetically by their shown name so any future provider slots in automatically.
 */
export const orderMeters = <T extends { name: string }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => {
    const ac = a.name.toLowerCase() === 'claude'
    const bc = b.name.toLowerCase() === 'claude'
    if (ac !== bc) return ac ? -1 : 1
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
  })

/** The single ordered list of usage-meter providers: Claude first, then alphabetical by shown name. */
export const METER_PROVIDERS: readonly { id: MeterProvider; name: string }[] = orderMeters([
  { id: 'claude' as const, name: 'Claude' },
  { id: 'codex' as const, name: 'Codex' },
  { id: 'copilot' as const, name: 'Copilot' },
  { id: 'antigravity' as const, name: 'Antigravity' },
])

/**
 * Whether an incoming Codex usage reading replaces the one already shown.
 * Newer timestamps win; at the same timestamp a live reading beats a rollout fallback.
 */
export const shouldTakeCodexLimits = (
  currentAt: number | undefined,
  currentSource: CodexLimitSource | undefined,
  incomingAt: number,
  incomingSource?: CodexLimitSource,
): boolean => {
  if (currentAt === undefined) return true
  if (incomingAt !== currentAt) return incomingAt > currentAt
  return !(currentSource === 'live' && incomingSource === 'rollout')
}

const CODEX_ERROR_MAX = 80

/** Short, safe reason for a failed live Codex limits read: max 80 chars, no raw responses or tokens. */
export const codexLiveError = (raw: string | undefined): string => {
  const s = redactSecrets(stripAnsi(raw ?? ''))
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!s) return 'could not read live'
  if (/timed? ?out|timeout/i.test(s)) return 'timed out'
  if (/enoent|not found|no such file/i.test(s)) return 'no codex CLI found'
  if (/not logged in|not signed in|unauthenticated|unauthorized/i.test(s)) return 'not logged in'
  return s.length <= CODEX_ERROR_MAX ? s : `${s.slice(0, CODEX_ERROR_MAX - 1).trimEnd()}…`
}

export type ParsedCodexLimits = {
  reading?: {
    ts: number
    limits: { windows: { minutes?: number; percent: number; resetsAt?: number }[]; plan?: string }
    source: CodexLimitSource
  }
  liveError?: string
}

/** Reads `bin/codex-limits.mjs`'s stdout and exit code into a reading and/or a short live failure reason. */
export const parseCodexLimitsOutput = (stdout: string, exitCode?: number, stderr?: string): ParsedCodexLimits => {
  try {
    const j = JSON.parse(stdout) as {
      ts?: unknown
      limits?: { windows?: unknown; plan?: string }
      source?: unknown
      liveError?: unknown
      error?: unknown
    }
    if (typeof j.ts === 'number' && Array.isArray(j.limits?.windows)) {
      const source: CodexLimitSource = j.source === 'rollout' ? 'rollout' : 'live'
      return {
        reading: {
          ts: j.ts,
          limits: j.limits as { windows: { minutes?: number; percent: number; resetsAt?: number }[]; plan?: string },
          source,
        },
        liveError: source === 'rollout' ? codexLiveError(str(j.liveError) ?? 'could not read live') : undefined,
      }
    }
    if (typeof j.error === 'string' && j.error.trim()) {
      return { liveError: codexLiveError(j.error) }
    }
  } catch {}
  if (typeof exitCode === 'number' && exitCode !== 0) {
    if (stderr && /enoent|not found/i.test(stderr)) return { liveError: 'no codex CLI found' }
    return { liveError: `reader exited ${exitCode}` }
  }
  return { liveError: 'no answer from Codex' }
}

// ---------- handing a finished run's report over, once ----------

/**
 * What a run's delivered.txt says: nothing yet (missing or empty), delivered (a time, as every
 * version has written it), or claimed by a copy of agent-deck that is handing the report over now.
 */
export type DeliveryMark = { state: 'none' } | { state: 'delivered' } | { state: 'claimed'; token: string; at: number }

/** A claim older than this is from a copy that stopped mid-delivery: another copy may take it over. */
export const DELIVERY_CLAIM_TTL_MS = 10 * 60_000

export const deliveryClaim = (token: string, at: number) => `claim ${token} ${at}`

export const readDeliveryMark = (text: string | undefined): DeliveryMark => {
  const t = (text ?? '').trim()
  if (!t) return { state: 'none' }
  const m = t.match(/^claim (\S+) (-?\d+)$/)
  return m ? { state: 'claimed', token: m[1]!, at: Number(m[2]) } : { state: 'delivered' }
}

/** Whether a copy should leave the report alone: it went out, or another copy is handing it over now. */
export const isDeliveryTaken = (mark: DeliveryMark, now: number): boolean =>
  mark.state === 'delivered' || (mark.state === 'claimed' && now - mark.at < DELIVERY_CLAIM_TTL_MS)

export const MAX_DELIVERED_RUNS = 200

/** Stable delivery identity for a background run, shared across reloads and concurrent copies. */
export const deliveryRunKey = (kind: 'codex' | 'harness', runId: string): string => `${kind}:${runId}`

/** Extracts the stable run key from a submitted `[agent-deck]` completion report, if any. */
export const reportRunKey = (text: string | undefined): string | undefined => {
  if (!text || !text.startsWith('[agent-deck] ')) return undefined
  const harnessFooterMatch = text.match(/\[[^\n\]]+ run (\S+) · harness [^\n\]]+\]\s*$/)
  if (harnessFooterMatch) return deliveryRunKey('harness', harnessFooterMatch[1]!)
  const codexFooterMatch = text.match(/\[codex run (\S+) · [^\n\]]+\]\s*$/)
  if (codexFooterMatch) return deliveryRunKey('codex', codexFooterMatch[1]!)
  const codexHeadMatch = text.match(/^\[agent-deck\] Background Codex run (\S+) \(/)
  if (codexHeadMatch) return deliveryRunKey('codex', codexHeadMatch[1]!)
  const harnessHeadMatch = text.match(/^\[agent-deck\] Background .+ run (\S+) \(/)
  if (harnessHeadMatch) return deliveryRunKey('harness', harnessHeadMatch[1]!)
  return undefined
}

/** Appends a delivered run key to a bounded history list (deduplicated). */
export const rememberDeliveredRun = (list: readonly string[], key: string, max = MAX_DELIVERED_RUNS): string[] =>
  list.includes(key) ? [...list] : [...list, key].slice(-max)

export const AGENT_RESULT_SPEC: ToolSpec = {
  name: 'agent_result',
  description: "Read a background agent_run's report (when finished) or its progress so far. Without `id`, lists this session's runs.",
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string', description: 'The run id agent_run returned.' } },
    additionalProperties: false,
  },
}

// ---------- which Codex CLI to start ----------

/** One Codex CLI bin/codex-find.mjs found: its path, version, install info and model list. */
export type CodexCandidate = {
  path: string
  version?: string
  models?: string[]
  viaNpm?: boolean
  isGlobalNpm?: boolean
  package?: string
  error?: string
}
export type CodexFind = { override?: string; candidates: CodexCandidate[]; latest?: string; updated?: boolean; updateError?: string; error?: string }

const splitPreRelease = (v: string): [string, string | undefined] => {
  const dash = v.indexOf('-')
  return dash < 0 ? [v, undefined] : [v.slice(0, dash), v.slice(dash + 1)]
}

/** Compares two dotted versions (0.170.0 vs 0.99.1) number by number; a pre-release sorts below its release. */
export const compareVersions = (a: string, b: string): number => {
  const [ma, pa] = splitPreRelease(a)
  const [mb, pb] = splitPreRelease(b)
  const na = ma.split('.').map(n => Number.parseInt(n, 10) || 0)
  const nb = mb.split('.').map(n => Number.parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const d = (na[i] ?? 0) - (nb[i] ?? 0)
    if (d) return d
  }
  if (pa && !pb) return -1
  if (pb && !pa) return 1
  return (pa ?? '').localeCompare(pb ?? '')
}

/** The Codex to start: the override when set, else the newest that answered `--version`. */
export const pickCodex = (f: CodexFind): CodexCandidate | undefined => {
  const ok = f.candidates.filter(c => c.version && !c.error)
  if (f.override) return ok.find(c => c.path === f.override)
  return ok.reduce<CodexCandidate | undefined>((best, c) => (!best || compareVersions(c.version!, best.version!) > 0 ? c : best), undefined)
}

export const CODEX_UPDATE_COMMAND = 'npm i -g @openai/codex@latest'

/** A warning when a newer Codex is published than the one agent-deck starts. */
export const codexUpdateNote = (chosen: CodexCandidate | undefined, latest: string | undefined): string | undefined =>
  chosen?.version && latest && compareVersions(latest, chosen.version) > 0
    ? `Codex ${latest} is out; agent-deck starts ${chosen.version}. Update with: ${CODEX_UPDATE_COMMAND}`
    : undefined

/** Extracts the first x.y or x.y.z (with optional pre-release) version from a CLI's `--version` output. */
export const parseCliVersion = (text: string): string | undefined =>
  stripAnsi(text).match(/(?:^|[^\w.])v?(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/)?.[1]

/** Validates a plain or scoped npm package name (no spaces, flags, or path traversal). */
export const isValidNpmPackageName = (pkg: string | undefined): pkg is string => {
  if (typeof pkg !== 'string') return false
  if (pkg.length === 0 || pkg.length > 214) return false
  if (pkg.includes('..')) return false
  return /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(pkg)
}

/** Version and install details used to decide how a harness CLI can be updated. */
export type HarnessUpdateInfo = {
  version?: string
  latest?: string
  viaNpm?: boolean
  isGlobalNpm?: boolean
  package?: string
}

/**
 * What an Update action will run for a CLI that has a newer version:
 * a verified global npm update, a preset CLI's own updater, or manual instructions.
 */
export type HarnessUpdateAction =
  | { kind: 'npm'; command: string; args: string[]; display: string }
  | { kind: 'self'; command: string; args: string[]; display: string }
  | { kind: 'manual'; note: string }

/** Self-updater subcommand per preset id. A custom harness's parser alone never authorizes running an updater. */
const SELF_UPDATER_ARG_BY_PRESET: Readonly<Record<string, 'update' | 'upgrade'>> = {
  copilot: 'update',
  'copilot-api': 'update',
  'claude-cli': 'update',
  opencode: 'upgrade',
}

const fmtDisplayArgv = (command: string, args: readonly string[]): string =>
  [(/\s/.test(command) ? `"${command}"` : command), ...args].join(' ')

/**
 * Decides how to update a harness's CLI when a newer version is published:
 * 1. Verified global npm install -> `npm i -g <detected-package>@latest` (detected package beats PRESET_NPM_PACKAGES);
 * 2. Known self-updating preset (Copilot, Claude Code, OpenCode) -> `<configured command> update|upgrade`;
 * 3. Anything else -> manual instructions.
 * Returns undefined when installed or latest version is unknown, or installed is already current/newer.
 */
export const harnessUpdateAction = (
  h: (Pick<Harness, 'preset'> & { command?: string; parser?: HarnessParser }) | undefined,
  info: HarnessUpdateInfo | undefined,
): HarnessUpdateAction | undefined => {
  if (!info?.version || !info.latest || compareVersions(info.latest, info.version) <= 0) return undefined
  if (info.isGlobalNpm) {
    const pkg = info.package !== undefined ? info.package : h ? harnessNpmPackage(h) : undefined
    if (isValidNpmPackageName(pkg)) {
      const args = ['i', '-g', `${pkg}@latest`]
      return { kind: 'npm', command: 'npm', args, display: `npm i -g ${pkg}@latest` }
    }
  }
  const selfArg = h?.preset ? SELF_UPDATER_ARG_BY_PRESET[h.preset] : undefined
  const cmd = h?.command?.trim()
  if (selfArg && cmd) {
    return { kind: 'self', command: cmd, args: [selfArg], display: fmtDisplayArgv(cmd, [selfArg]) }
  }
  return { kind: 'manual', note: `${info.latest} is out — update it the way you installed it` }
}

/**
 * Decides how to update the built-in Codex CLI when a newer version is published:
 * verified global npm install -> `npm i -g <detected-package>@latest`, otherwise manual instructions.
 */
export const codexUpdateAction = (
  chosen: Pick<CodexCandidate, 'version' | 'isGlobalNpm' | 'package'> | undefined,
  latest: string | undefined,
): HarnessUpdateAction | undefined => {
  if (!chosen?.version || !latest || compareVersions(latest, chosen.version) <= 0) return undefined
  if (chosen.isGlobalNpm) {
    const pkg = chosen.package !== undefined ? chosen.package : '@openai/codex'
    if (isValidNpmPackageName(pkg)) {
      const args = ['i', '-g', `${pkg}@latest`]
      return { kind: 'npm', command: 'npm', args, display: `npm i -g ${pkg}@latest` }
    }
  }
  return { kind: 'manual', note: `${latest} is out — update it the way you installed it` }
}

const updateActionNote = (latest: string, action: HarnessUpdateAction | undefined): string | undefined => {
  if (!action) return undefined
  return action.kind === 'manual' ? action.note : `${latest} is out — update with: ${action.display}`
}

/** Stable deduplication key for an npm/self update's install target so cards sharing a CLI/package share one run. */
export const updateTargetKey = (
  action: Extract<HarnessUpdateAction, { kind: 'npm' | 'self' }>,
  resolvedPath?: string,
): string => {
  if (action.kind === 'npm') {
    const pkg = (action.args[2] ?? '').replace(/@latest$/, '').toLowerCase()
    return `npm:${pkg}`
  }
  const norm = resolvedPath?.trim() ? normWatchPath(resolvedPath) : ''
  if (norm) return `path:${norm}`
  return `cmd:${action.command.trim().toLowerCase()}:${action.args[0] ?? ''}`
}

/**
 * Plain-English update note when a newer version of a harness's CLI is out:
 * agrees with `harnessUpdateAction`. Undefined when up to date or unknown.
 */
export const harnessUpdateNote = (
  h: (Pick<Harness, 'preset'> & { command?: string; parser?: HarnessParser }) | undefined,
  info: HarnessUpdateInfo | undefined,
): string | undefined => (info?.latest ? updateActionNote(info.latest, harnessUpdateAction(h, info)) : undefined)

/** The short update note for the built-in Codex, agreeing with `codexUpdateAction`. */
export const codexShortUpdateNote = (
  chosen: Pick<CodexCandidate, 'version' | 'isGlobalNpm' | 'package'> | undefined,
  latest: string | undefined,
): string | undefined => (latest ? updateActionNote(latest, codexUpdateAction(chosen, latest)) : undefined)

/**
 * Why `model` can't run on the chosen Codex, or undefined when it can (or can't be told:
 * no model list, or a custom model_provider whose models Codex doesn't list).
 */
export const codexModelProblem = (model: string | undefined, f: CodexFind, chosen: CodexCandidate | undefined, provider?: string): string | undefined => {
  if (!model || !chosen?.models?.length || (provider && provider !== 'openai')) return undefined
  if (chosen.models.includes(model)) return undefined
  const other = f.candidates.find(c => c !== chosen && c.models?.includes(model))
  return [
    `Codex ${chosen.version} (${chosen.path}) does not know the model "${model}".`,
    other ? `Codex ${other.version} at ${other.path} does.` : '',
    f.latest && compareVersions(f.latest, chosen.version!) > 0 ? `Codex ${f.latest} is out: update with ${CODEX_UPDATE_COMMAND}.` : '',
    `Models it knows: ${chosen.models.join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ')
}

// ---------- why a run failed (ANSI stripping, secret redaction, stderr summary) ----------

const ANSI_RE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g

/** Strips terminal escape codes (CSI, OSC, and 2-byte ESC sequences). */
export const stripAnsi = (text: string): string => text.replace(ANSI_RE, '')

const CRED_FIELD_PART =
  '(?:[A-Za-z0-9_-]*(?:api[-_]?key|[-_]token|[-_]secret|[-_]password|[-_]passwd)|(?:x-)?(?:api[-_]?key|authorization|access[-_]?token|refresh[-_]?token|auth[-_]?token|id[-_]?token|bearer[-_]?token|client[-_]?secret|api[-_]?secret|token|secret|password|passwd))'
const JSON_CRED_RE = new RegExp(`"(${CRED_FIELD_PART})"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, 'gi')
const KV_CRED_RE = new RegExp(
  `\\b(${CRED_FIELD_PART})\\s*=\\s*(?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|[^\\s&;,'"\`)\\]}]+)`,
  'gi',
)
const HEADER_CRED_RE = new RegExp(
  `\\b(${CRED_FIELD_PART})\\s*:\\s*(?:(?:Bearer|Basic|Token)\\s+)?(?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|[^\\s,;'"\`)\\]}]+)`,
  'gi',
)
const BEARER_SECRET_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi
const PREFIXED_SECRET_RE =
  /\b(?:sk-[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)*|gh[pousr]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{8,}|glpat-[A-Za-z0-9._-]{8,}|eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)*|AIza[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g
const LONG_HEX_RE = /\b[0-9a-fA-F]{32,}\b/g
const LONG_TOKEN_RE = /(?<![:/\\A-Za-z0-9_+-])([A-Za-z0-9+/_-]{32,}={0,2})(?![A-Za-z0-9+/_=-])/g

/**
 * Redacts API keys, tokens, credential fields (header, JSON and key=value forms),
 * exact known credential values, Bearer credentials and long hex/base64 secrets while
 * leaving ordinary error messages, file paths, URLs and UUIDs readable.
 */
export const redactSecrets = (text: string, knownSecrets?: readonly string[]): string => {
  let out = text
  if (knownSecrets?.length) {
    const sorted = [...new Set(knownSecrets.map(s => s.trim()).filter(Boolean))].sort((a, b) => b.length - a.length)
    for (const secret of sorted) {
      if (out.includes(secret)) out = out.split(secret).join('[redacted]')
    }
  }
  return out
    .replace(JSON_CRED_RE, '"$1": "[redacted]"')
    .replace(KV_CRED_RE, '$1=[redacted]')
    .replace(HEADER_CRED_RE, '$1: [redacted]')
    .replace(BEARER_SECRET_RE, '[redacted]')
    .replace(PREFIXED_SECRET_RE, '[redacted]')
    .replace(LONG_HEX_RE, '[redacted]')
    .replace(LONG_TOKEN_RE, match => {
      if (match.includes('/') && !/[+=]/.test(match) && match.split('/').every(seg => seg.length < 24)) return match
      const hasUpper = /[A-Z]/.test(match)
      const hasLower = /[a-z]/.test(match)
      const hasDigit = /\d/.test(match)
      const hasB64Punct = /[+/=]/.test(match)
      if ((hasUpper && hasLower && hasDigit) || (hasB64Punct && (hasUpper || hasLower) && (hasDigit || match.endsWith('=')))) {
        return '[redacted]'
      }
      return match
    })
}

const STDERR_SUMMARY_MAX = 500
const STDERR_NOISE_RE = /^(?:at\s+\S|Node\.js\s+v\d|[\^~]+$)/

/**
 * Turns a failed run's stderr.log into a short, safe reason: ANSI-stripped, secrets redacted,
 * last meaningful lines trimmed and capped to `maxChars` (default 500).
 */
export const summarizeStderr = (stderr: string, maxChars = STDERR_SUMMARY_MAX, knownSecrets?: readonly string[]): string => {
  const all = stripAnsi(stderr)
    .split(/\r?\n/)
    .map(raw => {
      const parts = raw.split('\r').map(p => p.trim()).filter(Boolean)
      return (parts.at(-1) ?? '').replace(/\s+/g, ' ')
    })
    .filter(Boolean)
  if (!all.length) return ''
  const meaningful = all.filter(l => !STDERR_NOISE_RE.test(l))
  const lines = (meaningful.length ? meaningful : all).map(l => redactSecrets(l, knownSecrets))
  const picked: string[] = []
  let len = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!
    const extra = picked.length ? line.length + 1 : line.length
    if (picked.length > 0 && len + extra > maxChars) break
    picked.unshift(line)
    len += extra
    if (picked.length >= 6) break
  }
  const joined = picked.join(' ')
  return joined.length <= maxChars ? joined : `${joined.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

const BARE_EXIT_RE = /^.+\s+exited\s+(?:-?\d+|\?)$/i
const COPILOT_PLAN_UNAVAILABLE_RE = /not available for the user's copilot plan|is disabled/i

export const COPILOT_MODEL_HINT = 'Pick another Copilot model in ⚙ Settings → Harnesses → Copilot.'

/** Plain next-step hint when a Copilot error says the chosen model or profile is disabled on the user's plan. */
export const copilotFailureHint = (parser: HarnessParser | undefined, message: string): string | undefined =>
  parser === 'copilot' && COPILOT_PLAN_UNAVAILABLE_RE.test(message) && !message.includes(COPILOT_MODEL_HINT)
    ? COPILOT_MODEL_HINT
    : undefined

/**
 * The error line for a failed harness run: its parsed event error when the events carried one,
 * otherwise "<name> exited <code>" followed by the summarized stderr.log when present.
 */
export const harnessFailure = (
  name: string,
  code: number | undefined,
  eventError: string | undefined,
  stderr: string,
  parser?: HarnessParser,
  knownSecrets?: readonly string[],
): string => {
  const cleaned = eventError ? redactSecrets(stripAnsi(eventError), knownSecrets).trim() : ''
  let message: string
  if (cleaned && !BARE_EXIT_RE.test(cleaned)) {
    message = cleaned
  } else {
    const base = cleaned || `${name} exited ${code !== undefined && !Number.isNaN(code) ? code : '?'}`
    const detail = summarizeStderr(stderr, STDERR_SUMMARY_MAX, knownSecrets)
    message = detail ? `${base}: ${detail}` : base
  }
  const hint = copilotFailureHint(parser, message)
  if (!hint) return message
  return /[.!?]$/.test(message) ? `${message} ${hint}` : `${message}. ${hint}`
}

/** A Codex error message, unwrapped when it is the API's JSON error body: "message (code)". */
export const codexErrorText = (message: string): string => {
  try {
    const j = JSON.parse(message) as J
    const e = obj(j.error)
    const text = str(e.message) ?? str(j.message)
    const code = str(e.code) ?? str(e.type)
    if (text) return `${text}${code ? ` (${code})` : ''}${typeof j.status === 'number' ? ` [HTTP ${j.status}]` : ''}`
  } catch {}
  return message
}

/**
 * The real reason a `codex exec --json` run failed: its turn.failed / error events first,
 * then stderr's last error lines (timestamped log lines included, MCP transport noise not).
 */
export const codexFailure = (events: string, stderr: string, code: number | undefined, knownSecrets?: readonly string[]): string => {
  const fromEvents: string[] = []
  for (const line of events.split('\n')) {
    if (!line.startsWith('{')) continue
    try {
      const e = JSON.parse(line) as J
      const msg = e.type === 'turn.failed' ? str(obj(e.error).message) : e.type === 'error' ? str(e.message) : undefined
      if (msg) {
        const text = redactSecrets(stripAnsi(codexErrorText(msg)), knownSecrets).trim()
        if (text && fromEvents.at(-1) !== text) fromEvents.push(text)
      }
    } catch {}
  }
  if (fromEvents.length) return fromEvents.slice(-2).join(' · ').slice(0, 800)
  const filtered = stripAnsi(stderr)
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('Reading additional input') && !/rmcp::transport/.test(l))
    .filter(l => !/^\d{4}-\d\d-\d\dT\S+\s+(INFO|DEBUG|TRACE|WARN)\b/.test(l))
    .map(l => l.replace(/^\d{4}-\d\d-\d\dT\S+\s+ERROR\s+/, ''))
    .join('\n')
  return summarizeStderr(filtered, STDERR_SUMMARY_MAX, knownSecrets) || `codex exited ${code ?? '?'} with no error output`
}

// ---------- detecting a harness runner process that died without writing exit.txt ----------

export const DEAD_RUNNER_REASON = 'The runner stopped without finishing (the process is gone).'

/** Parses a run folder's pid.txt into a positive integer PID, or undefined when missing or invalid. */
export const parseRunPid = (text: string | undefined): number | undefined => {
  const trimmed = (text ?? '').trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const pid = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
}

/**
 * Decides whether a running harness run whose exit.txt is still absent has lost its runner process.
 * Returns the plain failure reason once `pid` is confirmed dead (and no exit file appeared),
 * or undefined when the run should keep polling.
 */
export const deadRunnerFailure = (opts: {
  hasExit: boolean
  pid: number | undefined
  isPidAlive: boolean | undefined
}): string | undefined => {
  if (opts.hasExit || opts.pid === undefined || opts.isPidAlive !== false) return undefined
  return DEAD_RUNNER_REASON
}

// ---------- pruning finished run folders and stale codex-find files ----------

/** Finished, delivered run folders are kept for 7 days before being cleaned up. */
export const RUN_PRUNE_AFTER_MS = 7 * 86_400_000
/** Undelivered finished run folders are kept for 30 days before being cleaned up. */
export const RUN_PRUNE_UNDELIVERED_MS = 30 * 86_400_000
/** Leftover codex-find-*.json files are cleaned up once older than 1 hour. */
export const CODEX_FIND_PRUNE_MS = 60 * 60_000
/** At most one background prune pass runs per 24 hours across sessions. */
export const RUN_PRUNE_INTERVAL_MS = 24 * 60 * 60_000
/** Maximum number of run folders deleted in one prune pass. */
export const RUN_PRUNE_MAX_PER_PASS = 200

const RUN_ID_RE = /^[0-9a-z]{7,10}-[0-9a-z]{4}$/
const CODEX_FIND_FILE_RE = /^codex-find-[0-9a-zA-Z_-]+\.json$/

/** True when `name` matches the `<base36-ms>-<4-char>` run id format created by agent-deck. */
export const isRunFolderName = (name: string): boolean => RUN_ID_RE.test(name)

/** True when `name` is a `codex-find-*.json` temporary lookup file in `runs/`. */
export const isCodexFindFileName = (name: string): boolean => CODEX_FIND_FILE_RE.test(name)

/** Extracts the creation timestamp (ms) from a run id, or undefined when not a valid run id. */
export const runIdTimestamp = (id: string): number | undefined => {
  if (!isRunFolderName(id)) return undefined
  const dash = id.indexOf('-')
  const ts = Number.parseInt(id.slice(0, dash), 36)
  return Number.isSafeInteger(ts) && ts > 0 ? ts : undefined
}

/** True when enough time has passed since the last prune pass (default 24 hours). */
export const shouldRunPrune = (lastPruneAt: unknown, now: number, intervalMs = RUN_PRUNE_INTERVAL_MS): boolean =>
  typeof lastPruneAt !== 'number' || !Number.isFinite(lastPruneAt) || now - lastPruneAt >= intervalMs

export type PruneChildEntry = {
  name: string
  kind: 'file' | 'dir' | 'other'
  mtimeMs: number
  isLink: boolean
}

export type PruneFolderCandidate = {
  root: 'runs' | 'harness-runs'
  name: string
  kind: 'file' | 'dir' | 'other'
  isLink: boolean
  /** Direct entries inside the folder (when it is a non-link directory). */
  children?: readonly PruneChildEntry[]
  /** Contents of delivered.txt when present. */
  deliveredText?: string
  /** Contents of pid.txt when present. */
  pidText?: string
  /** Result of checking pid liveness via bin/pid-alive.mjs; undefined when unchecked or unavailable. */
  isPidAlive?: boolean
}

export type PruneCodexFindCandidate = {
  name: string
  kind: 'file' | 'dir' | 'other'
  mtimeMs: number
  isLink: boolean
}

export type RunPrunePlanInput = {
  now: number
  folders: readonly PruneFolderCandidate[]
  codexFindFiles?: readonly PruneCodexFindCandidate[]
  /** Run ids belonging to this session's current runs, harness runs or cards. */
  activeIds?: ReadonlySet<string> | readonly string[]
  /** Maximum run folders to remove in one pass (default 200). */
  maxFolders?: number
}

export type PlannedPruneFolder = {
  root: 'runs' | 'harness-runs'
  name: string
  lastActivityMs: number
  reason: 'delivered' | 'undelivered-expired'
}

export type RunPrunePlan = {
  /** Qualifying run folders to remove, oldest last-activity first, capped to `maxFolders`. */
  folders: PlannedPruneFolder[]
  /** Qualifying stale `codex-find-*.json` file names in `runs/` to remove. */
  codexFindFiles: string[]
  /** Total qualifying run folders before the per-pass cap was applied. */
  totalEligibleFolders: number
}

/**
 * Evaluates a single run-folder candidate against all prune rules.
 * Returns the planned removal record when ALL conditions hold, or undefined to keep it:
 *  - real directory (not a link), name matches the run-id pattern, not in `activeIds`
 *  - contains at least one file and no links or subdirectories
 *  - newest file mtime (`lastActivityMs`) is more than 7 days old
 *  - never has a live pid; finished via `exit.txt`, or missing `exit.txt` with a confirmed-dead pid (and > 7 days old)
 *  - delivered per `readDeliveryMark(delivered.txt)`, or older than 30 days
 */
export const evaluatePruneFolder = (
  folder: PruneFolderCandidate,
  now: number,
  activeIds: ReadonlySet<string>,
): PlannedPruneFolder | undefined => {
  if (folder.isLink || folder.kind !== 'dir') return undefined
  if (!isRunFolderName(folder.name)) return undefined
  if (activeIds.has(folder.name)) return undefined
  if (!folder.children || folder.children.length === 0) return undefined
  if (folder.children.some(c => c.isLink || c.kind !== 'file' || !c.name || c.name === '.' || c.name === '..' || /[\\/]/.test(c.name))) {
    return undefined
  }
  let lastActivityMs = 0
  for (const c of folder.children) {
    if (Number.isFinite(c.mtimeMs) && c.mtimeMs > lastActivityMs) lastActivityMs = c.mtimeMs
  }
  if (lastActivityMs <= 0) return undefined
  const ageMs = now - lastActivityMs
  if (ageMs <= RUN_PRUNE_AFTER_MS) return undefined

  if (folder.isPidAlive === true) return undefined
  const hasExit = folder.children.some(c => c.name === 'exit.txt')
  if (!hasExit) {
    const pid = parseRunPid(folder.pidText)
    if (deadRunnerFailure({ hasExit: false, pid, isPidAlive: folder.isPidAlive }) === undefined) return undefined
  }

  const hasDeliveredFile = folder.children.some(c => c.name === 'delivered.txt')
  const mark = hasDeliveredFile ? readDeliveryMark(folder.deliveredText) : ({ state: 'none' } as const)
  const isDelivered = mark.state === 'delivered'
  const isExpiredUndelivered = ageMs > RUN_PRUNE_UNDELIVERED_MS
  if (!isDelivered && !isExpiredUndelivered) return undefined

  return {
    root: folder.root,
    name: folder.name,
    lastActivityMs,
    reason: isDelivered ? 'delivered' : 'undelivered-expired',
  }
}

/**
 * Pure planner deciding which run folders under `runs/` and `harness-runs/` and which
 * stale `codex-find-*.json` files under `runs/` are safe to remove in one pass.
 */
export const planRunPrune = (input: RunPrunePlanInput): RunPrunePlan => {
  const activeSet: ReadonlySet<string> =
    input.activeIds instanceof Set ? input.activeIds : new Set(input.activeIds ?? [])
  const eligible: PlannedPruneFolder[] = []
  const seenFolders = new Set<string>()
  for (const f of input.folders) {
    const key = `${f.root}/${f.name}`
    if (seenFolders.has(key)) continue
    const planned = evaluatePruneFolder(f, input.now, activeSet)
    if (planned) {
      seenFolders.add(key)
      eligible.push(planned)
    }
  }
  eligible.sort(
    (a, b) => a.lastActivityMs - b.lastActivityMs || a.root.localeCompare(b.root) || a.name.localeCompare(b.name),
  )
  const cap = Math.max(0, Math.floor(input.maxFolders ?? RUN_PRUNE_MAX_PER_PASS))

  const staleFinds: { name: string; mtimeMs: number }[] = []
  const seenFinds = new Set<string>()
  for (const file of input.codexFindFiles ?? []) {
    if (file.isLink || file.kind !== 'file') continue
    if (!isCodexFindFileName(file.name) || seenFinds.has(file.name)) continue
    if (!Number.isFinite(file.mtimeMs) || file.mtimeMs <= 0) continue
    if (input.now - file.mtimeMs <= CODEX_FIND_PRUNE_MS) continue
    seenFinds.add(file.name)
    staleFinds.push({ name: file.name, mtimeMs: file.mtimeMs })
  }
  staleFinds.sort((a, b) => a.mtimeMs - b.mtimeMs || a.name.localeCompare(b.name))

  return {
    folders: eligible.slice(0, cap),
    codexFindFiles: staleFinds.map(f => f.name),
    totalEligibleFolders: eligible.length,
  }
}

/**
 * Plain-words message when `codex_result` or `agent_result` is asked for a run not in this session:
 * distinguishes a run older than 7 days whose folder has been cleaned up from an unknown id.
 */
export const missingRunResultMessage = (opts: {
  kind: 'codex' | 'harness'
  id: string
  now: number
  dirExists: boolean | undefined
}): string => {
  const ts = runIdTimestamp(opts.id)
  if (opts.dirExists !== true && ts !== undefined && opts.now - ts > RUN_PRUNE_AFTER_MS) {
    return opts.kind === 'codex'
      ? `Codex run ${opts.id} was older than 7 days and has been cleaned up.`
      : `Run ${opts.id} was older than 7 days and has been cleaned up.`
  }
  return opts.kind === 'codex'
    ? `No Codex run with id ${opts.id} in this session.`
    : `No agent_run with id ${opts.id} in this session.`
}

// ---------- observing shell commands that invoke `codex exec` directly ----------

/**
 * Normalizes file paths across Windows (`\\?\C:\`, `\\?\UNC\server\share`, `//?/`, `\\server\share`),
 * Git-Bash/MSYS (`/c/...`), `file:///` URIs, and POSIX paths identically to `bin/watch.mjs`.
 */
export const normWatchPath = (p: string): string => {
  let s = String(p ?? '')
    .trim()
    .replace(/^file:\/\/\/?/i, '')
    .replace(/\\/g, '/')
  if (!s) return ''
  const uncExt = /^\/\/[?.]\/unc\/([^/]+)\/([^/]+)(\/.*)?$/i.exec(s)
  if (uncExt) {
    s = `//${uncExt[1]}/${uncExt[2]}${uncExt[3] ?? ''}`
  } else {
    s = s.replace(/^\/\/[?.]\/([a-zA-Z]:(?:\/|$).*)$/, '$1')
  }
  s = s.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:')
  if (s.startsWith('//')) {
    s = '//' + s.slice(2).replace(/\/+/g, '/')
  } else {
    s = s.replace(/\/+/g, '/')
  }
  if (s.length > 1) s = s.replace(/\/+$/, '')
  return s.toLowerCase()
}

/** Resolves a (possibly relative) shell directory against `baseCwd`, collapsing `.` and `..` segments cleanly. */
export const resolveShellDir = (baseCwd: string, target: string): string | undefined => {
  const raw = target.trim()
  if (!raw) return undefined
  const isAbs = (p: string) =>
    /^(?:[a-zA-Z]:(?:[\\/]|$)|\\\\|\/\/|\/)/.test(p)
  const collapse = (full: string): string | undefined => {
    const n = normWatchPath(full)
    if (!n) return undefined
    let prefix = ''
    let rest = n
    const unc = /^(\/\/[^/]+\/[^/]+)(\/.*)?$/.exec(n)
    const drv = /^([a-z]:)(\/.*)?$/.exec(n)
    if (unc) {
      prefix = unc[1]!
      rest = unc[2] ?? ''
    } else if (drv) {
      prefix = drv[1]!
      rest = drv[2] ?? ''
    } else if (n.startsWith('/')) {
      prefix = '/'
      rest = n.slice(1)
    }
    const parts: string[] = []
    for (const seg of rest.split('/')) {
      if (!seg || seg === '.') continue
      if (seg === '..') {
        if (parts.length > 0) parts.pop()
      } else {
        parts.push(seg)
      }
    }
    if (prefix === '/') return '/' + parts.join('/')
    return parts.length ? `${prefix}/${parts.join('/')}` : prefix || undefined
  }
  if (isAbs(raw)) return collapse(raw)
  const normBase = normWatchPath(baseCwd)
  if (!normBase) return undefined
  return collapse(`${normBase}/${raw}`)
}

const CODEX_BIN_RE = /^codex(?:\.(?:cmd|exe))?$/i
const CODEX_VALUE_FLAGS = new Set([
  '-C', '--cd', '-m', '--model', '-c', '--config', '-p', '--profile', '-s', '--sandbox',
  '-a', '--ask-for-approval', '-o', '--output-last-message', '-i', '--image', '--output-schema', '--add-dir',
])

type ShellItem = { kind: 'stmt'; tokens: string[] } | { kind: 'push' } | { kind: 'pop' }

/** Splits a shell command into statements and subshell scope markers (`(` / `)`) on `;`, `&&`, `||`, `|`, and newlines. */
const splitShellItems = (command: string): ShellItem[] => {
  const items: ShellItem[] = []
  let tokens: string[] = []
  let cur = ''
  let has = false
  let quote: '"' | "'" | undefined
  let subDepth = 0
  const flushWord = () => {
    if (has || cur) tokens.push(cur)
    cur = ''
    has = false
  }
  const flushStmt = () => {
    flushWord()
    if (tokens.length) {
      items.push({ kind: 'stmt', tokens })
      tokens = []
    }
  }
  for (let i = 0; i < command.length; i++) {
    const ch = command[i]!
    if (quote === "'") {
      if (ch === "'") quote = undefined
      else cur += ch
      continue
    }
    if (quote === '"') {
      if (ch === '\\' && command[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') {
        quote = undefined
      } else {
        cur += ch
      }
      continue
    }
    if (ch === '$' && command[i + 1] === '(') {
      subDepth++
      cur += '$('
      has = true
      i++
      continue
    }
    if (subDepth > 0) {
      if (ch === '(') subDepth++
      else if (ch === ')') subDepth--
      cur += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      has = true
      continue
    }
    if (ch === '(') {
      flushStmt()
      items.push({ kind: 'push' })
      continue
    }
    if (ch === ')') {
      flushStmt()
      items.push({ kind: 'pop' })
      continue
    }
    if (ch === '\n' || ch === '\r' || ch === ';') {
      flushStmt()
      continue
    }
    if (ch === '&' && command[i + 1] === '&') {
      flushStmt()
      i++
      continue
    }
    if (ch === '|' && command[i + 1] === '|') {
      flushStmt()
      i++
      continue
    }
    if (ch === '|') {
      flushStmt()
      continue
    }
    if (/\s/.test(ch)) {
      flushWord()
      continue
    }
    cur += ch
  }
  flushStmt()
  return items
}

const resolveShellVarValue = (raw: string, vars: ReadonlyMap<string, string>): string | undefined => {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.includes('$(') || trimmed.includes('`') || /%[^%\s]+%/.test(trimmed)) return undefined
  let failed = false
  const resolved = trimmed.replace(/\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g, (_m, a: string | undefined, b: string | undefined) => {
    const name = a ?? b ?? ''
    const v = vars.get(name)
    if (v === undefined) {
      failed = true
      return ''
    }
    return v
  })
  if (failed || resolved.includes('$')) return undefined
  return resolved.trim() || undefined
}

const isCodexCommandToken = (token: string): boolean => {
  const base = token.split(/[\\/]/).pop() ?? token
  return CODEX_BIN_RE.test(base)
}

const LOOKS_LIKE_THREAD_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{5,}$/

/**
 * Inspects a Bash or PowerShell command for a direct `codex exec` (or `codex e`) invocation.
 * Tracks `cd`/`Set-Location` step by step from `baseCwd` across command boundaries and subshell
 * parentheses, recording only the resolved launch directory of each codex invocation (plus any
 * explicit `codex exec resume <thread-id>` thread ids). Returns `undefined` when not a codex exec call.
 */
export const parseCodexShellCommand = (
  command: string,
  baseCwd = '',
): { dirs: string[]; threads: string[] } | undefined => {
  if (!command || !/codex/i.test(command)) return undefined
  const items = splitShellItems(command)
  const vars = new Map<string, string>()
  const cwdStack: { cwd: string; unknown: boolean }[] = []
  let currentCwd = baseCwd ? normWatchPath(baseCwd) : ''
  let cwdUnknown = false
  const launchDirs: string[] = []
  const resumeThreads: string[] = []
  let foundCodexExec = false

  for (const item of items) {
    if (item.kind === 'push') {
      cwdStack.push({ cwd: currentCwd, unknown: cwdUnknown })
      continue
    }
    if (item.kind === 'pop') {
      const prev = cwdStack.pop()
      if (prev) {
        currentCwd = prev.cwd
        cwdUnknown = prev.unknown
      }
      continue
    }
    const stmt = item.tokens
    if (!stmt.length) continue
    let idx = 0
    if (stmt[idx] === 'export') idx++
    // PowerShell assignment: `$S = "value"` or `$S="value"`
    const psAssign = stmt[idx]?.match(/^\$([A-Za-z_][A-Za-z0-9_]*)(?:=(.*))?$/)
    if (psAssign) {
      if (psAssign[2] !== undefined) {
        const val = resolveShellVarValue(psAssign[2], vars)
        if (val !== undefined) vars.set(psAssign[1]!, val)
        continue
      }
      if (stmt[idx + 1] === '=' && stmt[idx + 2] !== undefined) {
        const val = resolveShellVarValue(stmt[idx + 2]!, vars)
        if (val !== undefined) vars.set(psAssign[1]!, val)
        continue
      }
    }
    // Bash assignments: `S="value"` (either standalone or leading env prefix before a command).
    while (idx < stmt.length) {
      const m = stmt[idx]!.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
      if (!m) break
      const val = resolveShellVarValue(m[2]!, vars)
      if (val !== undefined) vars.set(m[1]!, val)
      idx++
    }
    if (idx >= stmt.length) continue
    if (stmt[idx] === '&') idx++
    if (idx >= stmt.length) continue

    const cmd = stmt[idx]!
    const lowerCmd = cmd.toLowerCase()
    if (lowerCmd === 'cd' || lowerCmd === 'set-location' || lowerCmd === 'sl' || lowerCmd === 'pushd') {
      let argIdx = idx + 1
      while (argIdx < stmt.length && (stmt[argIdx] === '-P' || stmt[argIdx] === '-L' || stmt[argIdx] === '--' || stmt[argIdx]!.toLowerCase() === '-path')) {
        argIdx++
      }
      const rawArg = stmt[argIdx]
      if (!rawArg || rawArg === '-') {
        cwdUnknown = true
        continue
      }
      const expanded = resolveShellVarValue(rawArg, vars)
      if (!expanded) {
        cwdUnknown = true
        continue
      }
      const nextDir = resolveShellDir(cwdUnknown ? '' : currentCwd, expanded)
      if (nextDir) {
        currentCwd = nextDir
        cwdUnknown = false
      } else {
        cwdUnknown = true
      }
      continue
    }

    if (isCodexCommandToken(cmd)) {
      let isExec = false
      let isResume = false
      let sawSubcommand = false
      let explicitCdSpecified = false
      let explicitCdResolved: string | undefined
      let resumeThreadCandidate: string | undefined
      for (let j = idx + 1; j < stmt.length; j++) {
        const t = stmt[j]!
        if (t === '--') break
        if (t === '-C' || t === '--cd') {
          explicitCdSpecified = true
          const rawArg = stmt[j + 1]
          const expanded = rawArg ? resolveShellVarValue(rawArg, vars) : undefined
          explicitCdResolved = expanded ? resolveShellDir(cwdUnknown ? '' : currentCwd, expanded) : undefined
          j++
          continue
        }
        if (t.startsWith('--cd=')) {
          explicitCdSpecified = true
          const expanded = resolveShellVarValue(t.slice('--cd='.length), vars)
          explicitCdResolved = expanded ? resolveShellDir(cwdUnknown ? '' : currentCwd, expanded) : undefined
          continue
        }
        if (t.startsWith('-C=')) {
          explicitCdSpecified = true
          const expanded = resolveShellVarValue(t.slice('-C='.length), vars)
          explicitCdResolved = expanded ? resolveShellDir(cwdUnknown ? '' : currentCwd, expanded) : undefined
          continue
        }
        if (CODEX_VALUE_FLAGS.has(t)) {
          j++
          continue
        }
        if (t.startsWith('-')) continue
        if (!sawSubcommand) {
          sawSubcommand = true
          if (t === 'exec' || t === 'e') isExec = true
          continue
        }
        if (isExec && !isResume && t === 'resume') {
          isResume = true
          continue
        }
        if (isExec && isResume && !resumeThreadCandidate) {
          const expanded = resolveShellVarValue(t, vars)
          if (expanded && LOOKS_LIKE_THREAD_ID_RE.test(expanded)) resumeThreadCandidate = expanded
        }
      }
      if (isExec) {
        foundCodexExec = true
        if (explicitCdSpecified) {
          if (explicitCdResolved) launchDirs.push(explicitCdResolved)
        } else if (!cwdUnknown && currentCwd) {
          launchDirs.push(currentCwd)
        }
        if (resumeThreadCandidate) resumeThreads.push(resumeThreadCandidate)
      }
    }
  }

  if (!foundCodexExec) return undefined
  return { dirs: [...new Set(launchDirs)], threads: [...new Set(resumeThreads)] }
}
