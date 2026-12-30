// Delegation. Every score and price here is invented.
import { expect, mock, test } from 'claude-code/testing'

import {
  DEFAULT_DELEGATION,
  LIMITS_CLEAR,
  LIMITS_HEAD,
  MAX_MODELS,
  OFF_NOTE,
  agyModelFor,
  catalogue,
  checkStart,
  delegationContext,
  delegationNote,
  entryOf,
  limitFor,
  limitsMessage,
  loadDelegation,
  loadRatings,
  matchRating,
  mergeRatings,
  modelKey,
  nextLimitStates,
  paneLimitLines,
  scoreGap,
  scoreText,
  parseAa,
  parseOpenRouter,
  ratingRows,
  spawnReason,
  standInsFor,
  standingKeys,
  type Ctx,
  type StartRequest,
} from '../hooks/delegation'
import { priorityAt, priorityLayout, priorityStopAt } from '../hooks/cache'
import { PRESETS, fromPreset } from '../hooks/harness'
import type { Delegation, Harness, LimitStates, Limits, RatingRow } from '../types'

const preset = (id: string, patch: Partial<Harness> = {}): Harness => ({ ...fromPreset(PRESETS.find(p => p.id === id)!), ...patch })

const row = (id: string, int?: number, coding?: number, priceIn = 1, priceOut = 2): RatingRow => ({
  id,
  name: id,
  ...(int !== undefined ? { int } : {}),
  ...(coding !== undefined ? { coding } : {}),
  priceIn,
  priceOut,
})

const ROWS: RatingRow[] = [
  row('anthropic/claude-opus-5.6', 70, 66, 4, 20),
  row('anthropic/claude-sonnet-5.6', 60, 58, 2, 10),
  row('anthropic/claude-haiku-5.5', 30, 28, 1, 4),
  row('openai/gpt-6.1-terra', 69, 65, 3, 12),
  row('google/gemini-4-neon', 58, 56, 1, 6),
]

const AGY = preset('antigravity', { models: [{ id: 'gemini-4-neon-high' }, { id: 'gemini-4-neon-xhigh' }] })

const ctx = (patch: Partial<Delegation> = {}, harnesses: Harness[] = [AGY], rows: readonly RatingRow[] = ROWS): Ctx => ({
  delegation: { ...DEFAULT_DELEGATION, isOn: true, picks: { claude: ['opus', 'sonnet'], antigravity: ['gemini-4-neon-high'], codex: ['gpt-6.1-terra'] }, ...patch },
  harnesses,
  isCodexOn: true,
  codexModels: ['gpt-6.1-terra'],
  rows,
})

const NOW = Date.UTC(2026, 10, 28, 12)
const weekly = (percent: number, resetsAt = NOW + 4 * 86_400_000) => ({ label: '7d', percent, resetsAt })
const lim = (patch: Partial<Limits>): Limits => ({ codex: [], claude: [], readAt: { claude: NOW, codex: NOW, antigravity: NOW, copilot: NOW }, ...patch })
const states = (patch: Partial<Limits>, prev: LimitStates = {}, lowAt = 80) => nextLimitStates(prev, lim(patch), lowAt, NOW)
const entry = (c: Ctx, source: string, model?: string) => entryOf(c, source, model)!
const list = (c: Ctx) => catalogue(c).entries

test('stored delegation settings keep what they can read; a subagent says why in its first line', () => {
  expect(loadDelegation(undefined)).toEqual(DEFAULT_DELEGATION)
  expect(
    loadDelegation({ isOn: true, priority: 9, lowAt: 50, maxEffort: 'loud', picks: { claude: [], codex: ['a', 'a', 3] }, rules: ['  one\n two ', 7], models: { x: { coding: 200, note: ' n ' }, y: {} } }),
  ).toEqual({ ...DEFAULT_DELEGATION, isOn: true, picks: { claude: [], codex: ['a'] }, rules: ['one two'], models: { x: { note: 'n' } } })
  expect(spawnReason('Why this agent: a second look.\nDo it.')).toBe('a second look.')
  expect(spawnReason('Do it.\nWhy this agent: no')).toBeUndefined()
})

test("OpenRouter's list: variants, aliases and routers are left out, one score is kept, a next page stays on its host", () => {
  const model = (id: string, scores: Record<string, number>, prompt = '0.000001') => ({ id, name: `Maker: ${id}`, pricing: { prompt, completion: '0.000002' }, benchmarks: { artificial_analysis: scores } })
  const parsed = parseOpenRouter(
    JSON.stringify({
      data: [model('a/one', { intelligence_index: 11 }), model('a/two', { coding_agent_index: 12 }), model('a/one:batch', { intelligence_index: 1 }), model('~a/latest', {}), model('a/router', {}, '-1')],
      links: { next: '/api/v1/models?offset=2' },
    }),
  )
  expect(parsed).toEqual({
    rows: [
      { id: 'a/one', name: 'a/one', int: 11, priceIn: 1, priceOut: 2 },
      { id: 'a/two', name: 'a/two', coding: 12, priceIn: 1, priceOut: 2 },
    ],
    next: 'https://openrouter.ai/api/v1/models?offset=2',
  })
  expect(parseOpenRouter(JSON.stringify({ data: [], links: { next: 'https://elsewhere.test/x' } }))).toEqual({ rows: [] })
  expect('error' in parseOpenRouter('<html>')).toBe(true)
})

test('real model id shapes match their rating; routers and two candidates stay unrated; a manual match survives new rows', () => {
  expect(modelKey('github-copilot/claude-opus-5.6')).toBe('claude-opus-5-6')
  expect(modelKey('litellm/bedrock/us.anthropic.claude-opus-5-6-20260801-v1:0')).toBe('claude-opus-5-6')
  expect(modelKey('fireworks/kimi-k2p5')).toBe('kimi-k2-5')
  const rows = [row('openai/gpt-5.1-codex', 1), row('openai/gpt-5.1-codex-max', 2), row('google/gemini-4-neon', 3), row('a/twin', 4), row('b/twin', 5)]
  expect(matchRating('gpt-5.1-codex-max', rows)?.int).toBe(2)
  expect(matchRating('gemini-4-neon-xhigh', rows)?.int).toBe(3)
  expect(matchRating('opus', ROWS)?.id).toBe('anthropic/claude-opus-5.6')
  expect(matchRating('auto', [row('x/auto', 1)])).toBeUndefined()
  expect(matchRating('hydrafusion', [row('x/hydrafusion', 1)])).toBeUndefined()
  expect(matchRating('twin', rows)).toBeUndefined()
  expect(matchRating('twin', rows, 'b/twin')?.int).toBe(5)
  expect(matchRating('gemini-4-neon', rows, null)).toBeUndefined()
  // The person's score and match are settings, so a refresh with new rows leaves them.
  const own = { models: { 'gpt-6-1-terra': { coding: 90, ratingId: 'google/gemini-4-neon' } } }
  const before = entry(ctx(own), 'codex', 'gpt-6.1-terra')
  const after = entry(ctx(own, [AGY], [row('google/gemini-4-neon', 1, 2), row('openai/gpt-6.1-terra', 3, 4)]), 'codex', 'gpt-6.1-terra')
  expect([before.coding, before.int, after.coding, after.int]).toEqual([90, 58, 90, 1])
})

test("AA's per-effort figures lie over OpenRouter's rows, and only the efforts within the limit show", () => {
  const item = (name: string, int: number, cost: number) => ({ id: name, name, evaluations: { artificial_analysis_intelligence_index: int }, artificial_analysis_intelligence_index_cost: { cost_per_task: { total_cost: cost } } })
  const parsed = parseAa(
    JSON.stringify({ data: [item('Claude Opus 5.6 (medium)', 61, 1.2), item('Claude Opus 5.6 (high)', 63, 2.1), item('Claude Opus 5.6 (max)', 75, 9), item('Claude Opus 5.6 (non-reasoning)', 5, 1), item('Only AA (low)', 7, 1)], pagination: { page: 1, total_pages: 2 } }),
  )
  if ('error' in parsed) throw new Error(parsed.error)
  expect(parsed.hasMore).toBe(true)
  const rows = mergeRatings(ROWS, parsed.rows)
  expect(rows.find(r => r.id === 'anthropic/claude-opus-5.6')?.efforts).toEqual({ medium: { int: 61, cost: 1.2 }, high: { int: 63, cost: 2.1 }, max: { int: 75, cost: 9 } })
  expect(rows.some(r => r.id === 'aa:only-aa')).toBe(true)
  const c = ctx({}, [AGY], rows)
  expect(entry(c, 'claude', 'opus').efforts.map(e => e.effort)).toEqual(['medium', 'high'])
  expect(delegationNote(c)).toContain('- opus (Opus 5.6): medium 61 $1.20, high 63 $2.10; coding 66; $4/$20')
  expect(ratingRows(loadRatings('not json'))).toEqual([])
})

test('a stronger stand-in loses nothing, and among equals the cheaper goes first', () => {
  const agy = preset('antigravity', { models: [{ id: 'gemini-4-neon-high' }] })
  const priced = (id: string, int: number, price: number) => ({ ...row(id, int, int), priceIn: price, priceOut: price })
  const rows = [priced('google/gemini-4-neon', 50, 3), priced('anthropic/claude-fable-5.2', 50, 8), priced('anthropic/claude-opus-5.6', 53, 4), priced('anthropic/claude-sonnet-5.6', 48, 1)]
  const c = ctx({ picks: { claude: ['fable', 'opus', 'sonnet'], codex: [], antigravity: ['gemini-4-neon-high'] } }, [agy], rows)
  const found = standInsFor(c, entry(c, 'antigravity', 'gemini-4-neon-high'), list(c), {}, NOW)
  // Sonnet is cheapest but two points weaker; Fable is the closest score but dearer than the stronger Opus.
  expect(found.standIns.map(e => e.model)).toEqual(['opus', 'fable'])
})

test('stand-ins: the same model first, then close scores within the priority’s gap, on ticked plans with room', () => {
  const copilot = preset('copilot', { models: [{ id: 'claude-opus-5.6' }, { id: 'claude-haiku-5.5' }] })
  const agy = preset('antigravity', { models: [{ id: 'gemini-4-neon-high' }] })
  const hs = [copilot, agy]
  const picks = { claude: ['opus'], codex: ['gpt-6.1-terra'], copilot: ['claude-opus-5.6', 'claude-haiku-5.5'], antigravity: ['gemini-4-neon-high'] }
  const c = ctx({ picks }, hs)
  const low = states({ codex: [weekly(85)] })
  const names = (x: Ctx, s = low) => standInsFor(x, entry(x, 'codex', 'gpt-6.1-terra'), list(x), s, NOW).standIns.map(e => `${e.source}:${e.model}`)
  // terra averages 67: opus (68) is close, neon (57) too far, haiku never.
  expect(names(c)).toEqual(['claude:opus', 'copilot:claude-opus-5.6'])
  // Priority 1 and 2 allow 8 points, 3 allows 6, 4 and 5 allow 4.
  const near = [...ROWS.filter(r => !r.id.includes('neon')), row('google/gemini-4-neon', 60, 60)]
  const byPriority = ([1, 3, 4] as const).map(priority => names(ctx({ priority, picks: { codex: picks.codex, antigravity: picks.antigravity, claude: [] } }, hs, near)))
  expect(byPriority).toEqual([['antigravity:gemini-4-neon-high'], [], []])
  // The same model elsewhere comes before a closer score.
  const same = standInsFor(c, entry(c, 'claude', 'opus'), list(c), states({ claude: [weekly(85)] }), NOW)
  expect(same.standIns[0]?.source).toBe('copilot')
  // A low plan and an unticked model never stand in.
  expect(names(c, states({ codex: [weekly(85)], claude: [weekly(90)] }))).toEqual(['copilot:claude-opus-5.6'])
  expect(names(ctx({ picks: { ...picks, claude: [], copilot: [] } }, hs))).toEqual([])
})

test('pay per use and unknown billing never stand in; the closest is kept to ask about only when no plan has one', () => {
  const api = preset('opencode', { models: [{ id: 'openai/gpt-6.1-terra' }] })
  const unknown = preset('custom', { id: 'mine', command: 'mine', models: [{ id: 'gpt-6.1-terra' }] })
  const picks = { codex: ['gpt-6.1-terra'], opencode: ['openai/gpt-6.1-terra'], mine: ['gpt-6.1-terra'], claude: [] as string[] }
  const low = states({ codex: [weekly(85)] })
  const find = (patch: Partial<Delegation>) => {
    const c = ctx({ picks, ...patch }, [api, unknown])
    return standInsFor(c, entry(c, 'codex', 'gpt-6.1-terra'), list(c), low, NOW)
  }
  const found = find({})
  expect(found.standIns).toEqual([])
  expect(['api', 'unknown']).toContain(found.paid?.billing)
  expect(find({ picks: { ...picks, claude: ['opus'] } }).paid).toBeUndefined()
  // "Plan" chosen by the person makes it a normal stand-in.
  expect(find({ billing: { opencode: 'plan' } }).standIns.map(e => e.source)).toEqual(['opencode'])
  // Images: Codex can, a Claude subagent cannot.
  const c = ctx({ picks: { codex: ['gpt-6.1-terra'], claude: ['opus'] } }, [])
  expect(limitsMessage(c, list(c), low, NOW)).toContain('Instead of gpt-6.1-terra: opus as a Claude subagent (not for images).')
})

test('limit states hold, clear 10 points below or at a reset, and a plan about to reset is left alone', () => {
  const level = (s: LimitStates) => Object.values(s)[0]?.level
  const low = states({ codex: [weekly(80)] })
  expect(level(low)).toBe('low')
  expect(level(states({ codex: [weekly(71)] }, low))).toBe('low')
  expect(states({ codex: [weekly(70)] }, low)).toEqual({})
  expect(states({ codex: [weekly(79)] })).toEqual({})
  expect(level(states({ codex: [weekly(99)] }))).toBe('usedUp')
  expect(states({ codex: [weekly(95, NOW - 1)] }, low)).toEqual({})
  // An old reading neither sets nor clears a state.
  const old = nextLimitStates(low, lim({ codex: [weekly(1)], readAt: { codex: NOW - 7 * 3_600_000 } }), 80, NOW)
  expect(level(old)).toBe('low')
  const limit = (percent: number, span: '5h' | '7d', leftMs: number) =>
    limitFor(states({ codex: [{ label: span, percent, resetsAt: NOW + leftMs }] }), 'codex', undefined, [], NOW)?.level
  expect(limit(85, '5h', 19 * 60_000)).toBeUndefined()
  expect(limit(85, '5h', 21 * 60_000)).toBe('low')
  expect(limit(85, '7d', 11 * 3_600_000)).toBeUndefined()
  expect(limit(99, '5h', 19 * 60_000)).toBe('usedUp')
})

test('every pool has its own limit: Copilot through OpenCode, Antigravity by model group, another provider none', () => {
  const hs = [preset('copilot'), preset('opencode'), preset('antigravity')]
  const all = states({
    claude: [weekly(85)],
    codex: [weekly(85)],
    copilot: [{ label: 'mo', percent: 85, resetsAt: NOW + 9 * 86_400_000 }],
    antigravity: [{ ...weekly(85), label: 'Argon 7d', group: 'argon' }],
  })
  const has = (source: string, model?: string) => !!limitFor(all, source, model, hs, NOW)
  expect([has('claude', 'opus'), has('codex'), has('copilot'), has('opencode', 'github-copilot/x'), has('antigravity', 'gemini-4-argon-high')]).toEqual([true, true, true, true, true])
  expect([has('antigravity', 'gemini-4-neon-high'), has('opencode', 'openai/x')]).toEqual([false, false])
})

test('only what changed is sent: the note once, a limits change as the short message, an off note at the end', () => {
  const c = ctx()
  const want = (percent: number) => ({ note: delegationNote(c, list(c)), limits: limitsMessage(c, list(c), states({ codex: [weekly(percent)] }), NOW) })
  const first = delegationContext(want(10), {})
  expect(first.add).toHaveLength(1)
  const low = delegationContext(want(81), first.sent)
  expect(low.add).toHaveLength(1)
  expect(low.add[0]!.startsWith(LIMITS_HEAD)).toBe(true)
  expect(delegationContext(want(89), low.sent).add).toEqual([])
  expect(delegationContext(want(10), low.sent).add).toEqual([LIMITS_CLEAR])
  expect(delegationContext({}, low.sent)).toEqual({ add: [OFF_NOTE], sent: {} })
  expect(delegationContext({}, {}).add).toEqual([])
})

test('when every plan is low, or all but Claude used up, the message says to tell the person first', () => {
  const c = ctx()
  const message = (patch: Partial<Limits>) => limitsMessage(c, list(c), states(patch), NOW)!
  const agy = { ...weekly(85), label: 'Gemini 7d', group: 'gemini' }
  expect(message({ claude: [weekly(85)], codex: [weekly(85)], antigravity: [agy] })).toContain('Every plan is low: say so in your reply before starting anything large.')
  expect(message({ codex: [weekly(99)], antigravity: [{ ...agy, percent: 99 }] })).toContain('Every plan except Claude is used up: say so in your reply before starting anything large.')
  expect(delegationNote(c)).toContain('say so in your reply before starting anything large')
  expect(message({ codex: [weekly(85)] })).toContain('All other plans with a reading have room.')
})

const starter = (c: Ctx) => {
  const memory = new Set<string>()
  const attempt = (s: LimitStates, req: StartRequest, now = NOW) => {
    const r = checkStart(req, c, s, now, memory)
    for (const k of r.forget) memory.delete(k)
    for (const k of r.remember) memory.add(k)
    return r
  }
  return { memory, attempt }
}

test('a start on a low plan is refused once per source and model, a used-up one asks, pay per use too, resuming goes', () => {
  const api = preset('opencode', { models: [{ id: 'openai/gpt-6.1-terra' }] })
  const c = { ...ctx({ picks: { codex: ['gpt-6.1-terra'], claude: ['opus'], opencode: ['openai/gpt-6.1-terra'] } }, [api]), codexDefault: 'gpt-6.1-terra' }
  const { memory, attempt } = starter(c)
  const low = states({ codex: [weekly(85)] })
  expect(attempt(low, { source: 'codex' }).deny).toMatch(/Codex's weekly limit is low\. Use opus as a Claude subagent.*call again with the same model\./)
  expect(attempt(low, { source: 'codex' })).toMatchObject({ mention: "Codex's weekly limit is low." })
  expect(attempt(low, { source: 'codex' }).deny).toBeUndefined()
  expect(attempt(low, { source: 'codex', model: 'gpt-6.1-luna' }).deny).toMatch(/is low/)
  // Told in the limits message: every model starts.
  memory.clear()
  memory.add('told:codex:weekly limit:low')
  expect(attempt(low, { source: 'codex' }).deny).toBeUndefined()
  memory.clear()
  expect(attempt(low, { source: 'codex', isResume: true }).deny).toBeUndefined()
  // Used up: once, also when resuming.
  const up = states({ codex: [weekly(100)] })
  expect(attempt(up, { source: 'codex', isResume: true }).deny).toMatch(/used up and resets in 4 days\..*ask the person first/)
  expect(attempt(up, { source: 'codex' }).deny).toBeUndefined()
  // Pay per use while a plan is low.
  memory.clear()
  const paid = (s: LimitStates, isResume = false) => attempt(s, { source: 'opencode', model: 'openai/gpt-6.1-terra', isResume }).deny
  expect(paid(low)).toMatch(/is pay per use, and Codex is low/)
  expect(paid(low)).toBeUndefined()
  expect(paid(up)).toMatch(/pay per use/)
  memory.clear()
  expect(paid(low, true)).toBeUndefined()
  expect(paid({})).toBeUndefined()
  expect(standingKeys(low).has('told:codex:weekly limit:low')).toBe(true)
})

test('effort above the limit is refused, the same source, model and effort then goes once within 10 minutes', () => {
  const c = ctx({ maxEffortFor: { codex: 'medium' } })
  const { attempt } = starter(c)
  const codex = (effort: string, now = NOW, model = 'm') => attempt({}, { source: 'codex', effort, model }, now).deny
  expect(codex('high')).toMatch(/effort high is above the highest the person allows for codex \(medium\).*same model and effort/)
  expect(codex('xhigh')).toMatch(/effort xhigh/)
  expect(codex('high', NOW, 'other')).toMatch(/effort high/)
  expect(codex('high', NOW + 9 * 60_000)).toBeUndefined()
  // That was the one start it allowed.
  expect(codex('high', NOW + 9 * 60_000)).toMatch(/effort high/)
  expect(codex('high', NOW + 20 * 60_000)).toMatch(/effort high/)
  expect(attempt({}, { source: 'claude', effort: 'high' }).deny).toBeUndefined()
  expect(attempt({}, { source: 'antigravity', model: 'gemini-4-neon-xhigh' }).deny).toMatch(/effort xhigh/)
  expect(attempt({}, { source: 'codex', effort: 'max', isResume: true }).deny).toBeUndefined()
  expect(checkStart({ source: 'codex', effort: 'max' }, ctx({ isOn: false }), {}, NOW, new Set()).deny).toBeUndefined()
  expect(delegationNote(c)).toContain('Highest effort: high (codex: medium). Go above it only when the person asks for more effort in chat.')
})

test('a start that breaks both rules is refused once, and the refusal names both', () => {
  const { attempt } = starter({ ...ctx(), codexDefault: 'gpt-6.1-terra' })
  const low = states({ codex: [weekly(85)] })
  const start = { source: 'codex', effort: 'max' }
  expect(attempt(low, start).deny).toMatch(/weekly limit is low.*Also, effort max is above/)
  expect(attempt(low, start).deny).toBeUndefined()
})

test('AA-only models match by name, a "-max" model keeps its own figures, and only Bedrock versions are dropped', () => {
  const aa = (name: string, slug: string) => ({ id: slug, name, slug, effort: 'high' as const, int: 9 })
  expect(matchRating('only-aa', mergeRatings(ROWS, [aa('Only AA', 'only-aa')]))?.efforts?.high?.int).toBe(9)
  const rows = mergeRatings([row('openai/gpt-5.1-codex', 1), row('openai/gpt-5.1-codex-max', 2)], [aa('Codex Max 5.1', 'gpt-5-1-codex-max')])
  expect(rows.map(r => r.efforts?.high?.int)).toEqual([undefined, 9])
  expect(mergeRatings(ROWS, [aa('Terra', 'gpt-6-1-terra-high')]).find(r => r.id === 'openai/gpt-6.1-terra')?.efforts?.high?.int).toBe(9)
  expect([modelKey('deepseek/deepseek-v2'), modelKey('deepseek/deepseek-v3')]).toEqual(['deepseek-v2', 'deepseek-v3'])
  expect([modelKey('us.deepseek.v3-v1:0'), modelKey('us.anthropic.claude-opus-4-6-v1'), modelKey('claude-3-5-sonnet-20241022-v2')]).toEqual(['us-deepseek-v3', 'claude-opus-4-6', 'claude-3-5-sonnet'])
})

test('a model with only per-effort scores is not said to have none, and used up holds through a small drop', () => {
  const rows = mergeRatings([], [{ id: 'a', name: 'gpt-6.1-terra', effort: 'high', int: 9 }])
  const c = ctx({ picks: { codex: ['gpt-6.1-terra'], claude: [] } }, [], rows)
  expect(limitsMessage(c, list(c), states({ codex: [weekly(85)] }), NOW)).toContain('nothing similar is free on another plan')
  const level = (s: LimitStates) => Object.values(s)[0]?.level
  const up = states({ codex: [weekly(99)] })
  expect(level(states({ codex: [weekly(98)] }, up))).toBe('usedUp')
  expect(level(states({ codex: [weekly(97)] }, up))).toBe('low')
  expect(states({ codex: [weekly(98, NOW - 1)] }, up)).toEqual({})
})

test('the note has a block for each priority, and lists 24 models at most, some from every source', () => {
  const blocks = ([1, 2, 3, 4, 5] as const).map(priority => delegationNote(ctx({ priority })).match(/^Priority: \w+/m)?.[0])
  expect(blocks).toEqual(['Priority: cost', 'Priority: saving', 'Priority: balanced', 'Priority: strong', 'Priority: intelligence'])
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `openai/m-${i}` }))
  const c = ctx({ picks: { opencode: many.map(m => m.id), claude: ['opus'], codex: ['gpt-6.1-terra'] } }, [preset('opencode', { models: many })])
  const cat = catalogue(c)
  expect(cat.entries).toHaveLength(MAX_MODELS)
  expect(cat.left).toHaveLength(42 - MAX_MODELS)
  expect([...new Set(cat.entries.map(e => e.source))]).toEqual(['claude', 'codex', 'opencode'])
})

// ---------- in a session ----------

type TestBody = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type TestEngine = Parameters<TestBody>[0]
type TestOn = Parameters<TestBody>[1]

const session = (on: TestOn, entries: Record<string, unknown>, opts: { percent?: () => number; files?: Map<string, string>; argv?: string[][]; onRun?: (argv: readonly string[]) => string | undefined | Promise<string | undefined>; windows?: () => object[]; sid?: () => string } = {}) => {
  const store = new Map(Object.entries(entries))
  const files = opts.files ?? new Map<string, string>()
  const written: string[] = []
  const atoms: string[] = []
  const toasts: string[] = []
  on('store.get', (_$, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_$, e) => {
    store.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('store.delete', (_$, e) => {
    store.delete(e.key)
    return { value: undefined } as never
  })
  on('state.set', (_$, e, next) => {
    atoms.push(JSON.stringify(e))
    return next(e)
  })
  on('session.id', () => ({ value: opts.sid?.() ?? 'sid-delegation' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-6' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: { startedAt: NOW, context: { tokens: 0 }, rateLimits: opts.windows ? opts.windows() : opts.percent ? [{ kind: 'seven_day', percentUsed: opts.percent(), resetsAt: new Date(NOW + 4 * 86_400_000).toISOString() }] : [] } as never,
  }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', (_$, e) => {
    toasts.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:/fake-home' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('fs.read', (_$, e) => {
    const text = files.get(e.path.replace(/\\/g, '/'))
    return (text === undefined ? { deny: 'not found' } : { value: text }) as never
  })
  on('fs.write', (_$, e) => {
    const path = e.path.replace(/\\/g, '/')
    files.set(path, e.text)
    written.push(`${path}\n${e.text}`)
    return { value: undefined }
  })
  on('process.run', async (_$, e) => {
    written.push(e.argv.join(' '))
    opts.argv?.push([...e.argv])
    return { value: { exitCode: e.argv[0] === 'node' ? 0 : 1, stdout: (await opts.onRun?.(e.argv)) ?? '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { store, files, written, atoms, toasts }
}

const start = ($: TestEngine) => $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
const command = async ($: TestEngine, args: string) =>
  JSON.stringify(await $.command.run({ command: 'agent-deck', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }))
const pane = ($: TestEngine, requestId = 'agent-deck-settings', surface: 'desktop' | 'mobile' = 'desktop') =>
  $.ui.mount({ plugin: 'agent-deck', surface, component: 'Pane', requestId, props: { title: 'Agent Deck', isFocused: true, bodyColumns: surface === 'mobile' ? 38 : 70, placement: 'dock' } as never })
const settingsTab = async ($: TestEngine, surface: 'desktop' | 'mobile' = 'desktop') => {
  const ui = await pane($, 'agent-deck-settings', surface)
  await ui.press({ key: 's-tab-delegation' } as never)
  await ui.redraw()
  return ui
}
type Slider = { key: (e: { key: string; in: string }) => Promise<void>; pointer: (e: { type: 'down' | 'move' | 'up'; x: number; y: number; button: 'left'; in: string }) => Promise<void>; resize: (e: { columns: number; rows: number; in: string }) => Promise<unknown>; redraw: () => Promise<unknown> }
const SLIDER = 'd-priority-slider'
/** Presses a key in the cost-or-intelligence slider, which only the terminal and the desktop app draw. */
const key = async (ui: unknown, name: string) => {
  await (ui as Slider).key({ key: name, in: SLIDER })
  await (ui as Slider).redraw()
}
const RATINGS_FILE = 'C:/fake-home/.claude/agent-deck/ratings.json'

test('the note goes with the first prompt, again after a compaction, and an off note follows; the old routing key goes', async ($, on) => {
  mock.clock(on, { now: NOW })
  const seen: string[][] = []
  on('prompt.submit', (_$, e) => {
    seen.push([...(e.context ?? [])])
    return { text: e.text }
  })
  on('session.compact', (_$, e) => ({ messages: (e as unknown as { messages?: unknown[] }).messages ?? [] }) as never)
  const s = session(on, { harnesses: [], 'codex-enabled': false, routing: { isOn: true, routes: [] } })
  await start($)
  expect(s.store.has('routing')).toBe(false)
  const send = (text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
  await send('one')
  expect(seen[0]).toEqual([])
  expect(await command($, 'delegation on')).toMatch(/Delegation is on\. Priority 3/)
  await send('two')
  expect(seen[1]).toHaveLength(1)
  expect(seen[1]![0]).toMatch(/agent-deck delegation is on/)
  await send('three')
  expect(seen[2]).toEqual([])
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'summary', toolUses: [] }] } as never)
  await send('four')
  expect(seen[3]?.[0]).toMatch(/agent-deck delegation is on/)
  expect(await command($, 'delegation 5')).toMatch(/Priority 5 \(most intelligent\)/)
  await send('five')
  expect(seen[4]?.[0]).toMatch(/Priority: intelligence/)
  await command($, 'delegation off')
  await send('six')
  expect(seen[5]).toEqual([OFF_NOTE])
  expect(await command($, 'delegation nonsense')).toMatch(/takes on, off, status or a priority/)
})

test('a subagent on a low plan is refused once, then starts with its reason on the card', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-6', agentId: 'agent-why' }))
  const s = session(on, { harnesses: [], 'codex-enabled': false, delegation: { ...DEFAULT_DELEGATION, isOn: true } }, { percent: () => 85 })
  await start($)
  const spawn = () => $.agent.spawn({ subagentType: 'general-purpose', description: 'review', prompt: 'Why this agent: a fresh pair of eyes\nReview it.', model: 'sonnet' } as never)
  expect(JSON.stringify(await spawn())).toMatch(/Claude's weekly limit is low/)
  expect(await spawn()).toMatchObject({ agentId: 'agent-why' })
  expect(s.toasts.join('\n')).toMatch(/Claude weekly limit low/)
  const ui = await pane($, 'agent-deck')
  expect(await ui.find({ text: /a fresh pair of eyes/ })).toBeDefined()
  expect(await ui.find({ text: /^Claude weekly limit low/ })).toBeDefined()
  await ui.unmount()
})

test('agent_run keeps the reason with the run, is refused above the effort limit once, and then runs', async ($, on) => {
  mock.clock(on, { now: NOW })
  const s = session(on, { harnesses: [preset('antigravity')], 'codex-enabled': false, delegation: { ...DEFAULT_DELEGATION, isOn: true } })
  await start($)
  const run = async () =>
    JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__agent_run', tool_use_id: 'r', harness: 'antigravity', effort: 'max', prompt: 'go', reason: 'hard\n bug' } as never))
  expect(await run()).toMatch(/effort max is above the highest/)
  expect(await run()).toMatch(/started in the background/)
  const meta = s.written.find(w => w.split('\n')[0]!.endsWith('/meta.json'))!
  expect(meta).toMatch(/"reason": "hard bug"/)
})

const orList = JSON.stringify({
  data: [{ id: 'anthropic/claude-opus-5.6', name: 'Anthropic: Claude Opus 5.6', pricing: { prompt: '0.000004', completion: '0.00002' }, benchmarks: { artificial_analysis: { intelligence_index: 41, coding_agent_index: 42 } } }],
})
const aaList = JSON.stringify({ data: [{ id: 'x', name: 'Claude Opus 5.6 (high)', evaluations: { artificial_analysis_intelligence_index: 43 } }], pagination: { has_more: false } })

test('Refresh keeps old figures when a source fails, and the AA key reaches only its host: never an atom, file, argv or toast', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const old = JSON.stringify({ openRouter: { at: NOW - 86_400_000, rows: [row('old/model', 5, 6)] } })
  let isUp = false
  const asked: { url: string; seen: string }[] = []
  on('http.fetch', (_$, e) => {
    const url = (e as unknown as { url: string }).url
    asked.push({ url, seen: JSON.stringify(e) })
    if (!isUp) return { value: { ok: false, status: 500, text: 'secret-key-123', headers: {} } } as never
    return { value: { ok: true, status: 200, text: url.includes('openrouter') ? orList : aaList, headers: {} } } as never
  })
  const s = session(on, { harnesses: [], 'codex-enabled': false }, { files: new Map([[RATINGS_FILE, old]]) })
  await start($)
  const ui = await settingsTab($)
  expect(await ui.find({ key: 'd-key' })).toBeUndefined()
  await ui.press({ key: 'd-key-add' } as never)
  await ui.redraw()
  await ui.input({ key: 'd-key', text: 'secret-key-123', kind: 'submit' } as never)
  await ui.redraw()
  expect(s.store.get('ratings-key')).toBe('secret-key-123')
  expect(await ui.find({ text: 'Key saved' })).toBeDefined()
  expect(await ui.find({ key: 'd-key' })).toBeUndefined()
  await ui.press({ key: 'd-refresh' } as never)
  await clock.settle()
  await ui.redraw()
  expect(await ui.find({ text: /Refresh failed for OpenRouter/ })).toBeDefined()
  expect(s.files.get(RATINGS_FILE)).toBe(old)
  isUp = true
  await ui.press({ key: 'd-refresh' } as never)
  await clock.settle()
  await ui.redraw()
  expect(s.files.get(RATINGS_FILE)).toContain('claude-opus-5.6')
  expect(await ui.find({ text: /Refresh failed/ })).toBeUndefined()
  const keyed = asked.filter(a => a.seen.includes('secret-key-123'))
  expect(keyed.length).toBeGreaterThan(0)
  expect(keyed.every(a => a.url.startsWith('https://artificialanalysis.ai/') && a.seen.includes('"manual"'))).toBe(true)
  await command($, 'delegation on')
  const status = await command($, 'delegation status')
  await ui.redraw()
  await ui.press({ key: 'd-told-toggle' } as never)
  await ui.redraw()
  const told = JSON.stringify(await ui.findAll({}))
  expect([s.atoms.join(), s.written.join(), s.toasts.join(), status, told].join()).not.toContain('secret-key-123')
  await ui.press({ key: 'd-key-remove' } as never)
  await ui.redraw()
  expect(s.store.has('ratings-key')).toBe(false)
  expect(s.files.get(RATINGS_FILE)).not.toContain('"aa"')
  await ui.unmount()
})

test('the Delegation tab changes every setting', async ($, on) => {
  mock.clock(on, { now: NOW })
  const s = session(on, { harnesses: [preset('antigravity', { models: [{ id: 'gemini-4-neon-high' }, { id: 'gemini-4-neon-low' }] })], 'codex-enabled': false })
  await start($)
  const ui = await settingsTab($)
  const saved = () => s.store.get('delegation') as Delegation
  const press = async (key: string) => {
    await ui.press({ key } as never)
    await ui.redraw()
  }
  await press('d-toggle')
  await key(ui, 'right')
  await press('d-low-90')
  await ui.select({ key: 'd-effort', value: 'xhigh' })
  await ui.redraw()
  // Billing and a source's own effort wait behind Options.
  expect(await ui.find({ key: 'd-bill-antigravity-api' })).toBeUndefined()
  await press('d-more-antigravity')
  await press('d-bill-antigravity-api')
  expect(saved()).toMatchObject({ isOn: true, priority: 4, lowAt: 90, maxEffort: 'xhigh', billing: { antigravity: 'api' } })
  await press('d-bill-antigravity-api')
  expect(saved().billing).toBeUndefined()
  await ui.select({ key: 'd-effort-for-antigravity', value: 'medium' })
  await ui.redraw()
  expect(saved().maxEffortFor).toEqual({ antigravity: 'medium' })
  expect(await ui.find({ text: /^Highest effort for .*Antigravity: medium\.$/ })).toBeDefined()
  await press('d-rm-claude-fable')
  expect(saved().picks.claude).toEqual(['opus', 'sonnet', 'haiku'])
  await ui.select({ key: 'd-add-antigravity', value: 'gemini-4-neon-low' })
  await ui.redraw()
  expect(saved().picks.antigravity).toEqual(['gemini-4-neon-low'])
  await press('d-more-claude')
  await press('d-reset-claude')
  expect(saved().picks.claude).toBeUndefined()
  await press('d-open-claude-opus')
  await ui.input({ key: 'd-note-claude-opus', text: 'careful', kind: 'submit' } as never)
  await ui.redraw()
  await ui.input({ key: 'd-coding-claude-opus', text: '77', kind: 'submit' } as never)
  await ui.redraw()
  await press('d-nomatch-claude-opus')
  expect(saved().models['claude-opus-5-6']).toEqual({ note: 'careful', coding: 77, ratingId: null })
  await ui.input({ key: 'd-rule-add', text: 'Images always go to Codex.', kind: 'submit' } as never)
  await ui.redraw()
  expect(saved().rules).toEqual(['Images always go to Codex.'])
  await press('d-rule-rm-0')
  expect(saved().rules).toEqual([])
  expect(await ui.find({ text: /agent-deck delegation is on/ })).toBeUndefined()
  await press('d-told-toggle')
  expect(await ui.find({ text: /agent-deck delegation is on/ })).toBeDefined()
  await ui.unmount()
})

test('on a phone the steps, On/Off, Remove, Refresh and add buttons work, and text entry says where to go', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('http.fetch', () => ({ value: { ok: true, status: 200, text: orList, headers: {} } }) as never)
  const s = session(on, { harnesses: [], 'codex-enabled': false })
  await start($)
  const ui = await settingsTab($, 'mobile')
  const press = async (key: string) => {
    await ui.press({ key } as never)
    await clock.settle()
    await ui.redraw()
  }
  for (const key of ['d-toggle', 'd-priority-2', 'd-low-95', 'd-rm-claude-fable', 'd-refresh']) await press(key)
  expect(s.store.get('delegation')).toMatchObject({ isOn: true, priority: 2, lowAt: 95, picks: { claude: ['opus', 'sonnet', 'haiku'] } })
  expect(s.files.get(RATINGS_FILE)).toContain('claude-opus-5.6')
  await press('d-addb-claude-fable')
  expect((s.store.get('delegation') as Delegation).picks.claude).toContain('fable')
  expect(await ui.find({ text: 'To add a rule, use the desktop app or the terminal.' })).toBeDefined()
  expect(await ui.find({ text: 'To enter a key, use the desktop app or the terminal.' })).toBeDefined()
  await ui.unmount()
})

test("Copilot's meter keeps trying after a first reading that failed", async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const argv: string[][] = []
  session(on, { harnesses: [preset('copilot')], 'codex-enabled': false }, { argv })
  const calls = () => argv.filter(a => a.includes('copilot_internal/user')).length
  await start($)
  await clock.settle()
  const first = calls()
  expect(first).toBeGreaterThan(0)
  await clock.advance(10 * 60_000)
  expect(calls()).toBeGreaterThan(first)
})

// ---------- the settings tab and the pane, as drawn ----------

test('the slider splits its room into five even stops, and names steps and ends only where they fit', () => {
  expect(priorityLayout(56)).toEqual({ track: 33, hasName: true, hasEnds: true })
  expect(priorityLayout(38)).toEqual({ track: 21, hasName: true, hasEnds: true })
  expect(priorityLayout(32)).toEqual({ track: 13, hasName: true, hasEnds: false })
  expect(priorityLayout(20)).toEqual({ track: 13, hasName: false, hasEnds: false })
  // Before its first layout.
  expect(priorityLayout(0)).toEqual(priorityLayout(38))
  for (const cols of [13, 20, 26, 32, 38, 56, 200]) {
    const { track } = priorityLayout(cols)
    expect(([1, 2, 3, 4, 5] as const).map(p => priorityAt(priorityStopAt(p, track), track))).toEqual([1, 2, 3, 4, 5])
    expect(priorityStopAt(5, track)).toBe(track - 1)
  }
  expect([priorityAt(-4, 21), priorityAt(2, 21), priorityAt(3, 21), priorityAt(99, 21)]).toEqual([1, 1, 2, 5])
})

test('the slider sets the priority by pointer and keys, on the desktop and in the terminal', async ($, on) => {
  mock.clock(on, { now: NOW })
  const s = session(on, { harnesses: [], 'codex-enabled': false })
  await start($)
  const priority = () => (s.store.get('delegation') as Delegation | undefined)?.priority
  for (const surface of ['desktop', 'terminal'] as const) {
    await command($, 'delegation 3')
    const ui = await settingsTab($, surface as 'desktop')
    const slider = ui as unknown as Slider
    await slider.resize({ columns: 38, rows: 2, in: SLIDER })
    expect(await ui.find({ in: SLIDER, text: 'Balanced' } as never)).toBeDefined()
    expect(await ui.find({ in: SLIDER, text: /^Cost +Intelligence$/ } as never)).toBeDefined()
    expect(await ui.find({ key: 'd-priority-3' })).toBeUndefined()

    // A drag shows the step it is over, and saves it on release.
    const at = (type: 'down' | 'move' | 'up', x: number) => slider.pointer({ type, x, y: 0, button: 'left', in: SLIDER })
    await at('down', 10)
    await at('move', 16)
    expect(await ui.find({ in: SLIDER, text: 'Strong' } as never)).toBeDefined()
    expect(priority()).toBe(3)
    await at('move', 30)
    await at('up', 30)
    await ui.redraw()
    expect(priority()).toBe(5)
    expect(await ui.find({ text: /^The strongest suitable model/ })).toBeDefined()

    // The name beside the track is no target.
    await command($, 'delegation 2')
    await ui.redraw()
    expect(await ui.find({ in: SLIDER, text: 'Save' } as never)).toBeDefined()
    await at('down', 26)
    await at('up', 26)
    expect(priority()).toBe(2)

    for (const [name, step] of [['right', 3], ['up', 4], ['left', 3], ['down', 2], ['end', 5], ['right', 5], ['home', 1], ['4', 4]] as const) {
      await key(ui, name)
      expect(priority()).toBe(step)
    }
    // Back to an earlier step from outside: the slider follows, and doesn't fall back to its own last pick.
    for (const [step, name] of [[1, 'Lowest cost'], [4, 'Strong'], [1, 'Lowest cost']] as const) {
      await command($, `delegation ${step}`)
      await ui.redraw()
      expect(await ui.find({ in: SLIDER, text: name } as never)).toBeDefined()
    }
    await ui.unmount()
  }
})

test('where no slider draws, step buttons name the step, and long lists wait behind one button', async ($, on) => {
  mock.clock(on, { now: NOW })
  const s = session(on, {
    harnesses: [preset('copilot', { models: Array.from({ length: 12 }, (_, i) => ({ id: `cop-${i}` })) }), preset('opencode', { models: Array.from({ length: 90 }, (_, i) => ({ id: `a/m-${i}` })) })],
    'codex-enabled': false,
  })
  await start($)
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await settingsTab($, surface as 'mobile')
    const press = async (k: string) => {
      await ui.press({ key: k } as never)
      await ui.redraw()
    }
    expect(await ui.find({ key: SLIDER })).toBeUndefined()
    await press('d-priority-5')
    expect(await ui.find({ text: 'Most intelligent' })).toBeDefined()
    await press('d-priority-3')
    expect(await ui.find({ text: 'Balanced' })).toBeDefined()
    await ui.unmount()
  }
  const phone = await settingsTab($, 'mobile')
  const press = async (k: string) => {
    await phone.press({ key: k } as never)
    await phone.redraw()
  }
  await press('d-effort-medium')
  expect((s.store.get('delegation') as Delegation).maxEffort).toBe('medium')
  expect(await phone.find({ key: 'd-addb-copilot-cop-3' })).toBeUndefined()
  await press('d-adding-copilot')
  await press('d-addb-copilot-cop-3')
  expect((s.store.get('delegation') as Delegation).picks.copilot).toContain('cop-3')
  expect(await phone.find({ text: 'To add one of its 90 models, use the desktop app or the terminal.' })).toBeDefined()
  await press('d-open-claude-opus')
  expect(await phone.find({ text: /^To add a note, a coding score or another match, use the desktop app/ })).toBeDefined()
  await phone.unmount()
})

test('the tab says what scores mean, what is not rated, and where work goes on a low plan', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  const agy = preset('antigravity', { models: [{ id: 'gemini-4-neon-low' }, { id: 'gemini-4-neon-high' }, { id: 'gemini-4-neon-xhigh' }] })
  const picks = { claude: ['opus', 'haiku'], antigravity: ['gemini-4-neon-low', 'gemini-4-neon-high', 'gemini-4-neon-xhigh'] }
  const openRouter = { at: NOW, rows: [row('anthropic/claude-opus-5.6', 41, 40, 3, 9), row('google/gemini-4-neon', 42, 41, 2, 8)] }
  const files = new Map<string, string>()
  const s = session(on, { harnesses: [agy], 'codex-enabled': false, delegation: { ...DEFAULT_DELEGATION, isOn: true, picks } }, { percent: () => 85, files })
  await start($)
  const none = await settingsTab($)
  expect(await none.find({ text: /^No scores or prices yet: press Refresh/ })).toBeDefined()
  expect(await none.find({ text: 'not rated' })).toBeUndefined()
  expect(await none.find({ text: 'Low now: no score to compare, so Claude judges by name and your notes' })).toBeDefined()
  await none.unmount()

  files.set(RATINGS_FILE, JSON.stringify({ openRouter }))
  s.store.set('ratings-at', NOW)
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'composer' } })
  const ui = await settingsTab($)
  const press = async (k: string) => {
    await ui.press({ key: k } as never)
    await ui.redraw()
  }
  expect(await ui.find({ text: /at each model's highest effort.*Not rated doesn't mean weak/ })).toBeDefined()
  expect(await ui.find({ text: /^Opus 5\.6 +overall 41 · coding 40 · \$3\/\$9$/ })).toBeDefined()
  expect(await ui.find({ text: /^Haiku 5\.5 +not rated$/ })).toBeDefined()
  expect(await ui.find({ text: /^⚠ Weekly limit low · resets in 4d$/ })).toBeDefined()
  expect(await ui.find({ text: /^Low now: gemini-4-neon-high on .*Antigravity$/ })).toBeDefined()
  expect(await ui.find({ text: /^gemini-4-neon \(low, high, extra high\)/ })).toBeDefined()
  expect(await ui.find({ text: 'Extra high not used: above the highest effort (high).' })).toBeDefined()
  // One effort of a shared row can go by itself.
  await press('d-open-antigravity-gemini-4-neon-low')
  await press('d-rm-one-antigravity-gemini-4-neon-xhigh')
  expect((s.store.get('delegation') as Delegation).picks.antigravity).toEqual(['gemini-4-neon-low', 'gemini-4-neon-high'])
  // The list of matches shows only once asked for, and a pick is kept.
  await press('d-open-claude-haiku')
  expect(await ui.find({ key: 'd-match-claude-haiku' })).toBeUndefined()
  await press('d-rematch-claude-haiku')
  await ui.select({ key: 'd-match-claude-haiku', value: 'google/gemini-4-neon' })
  await ui.redraw()
  expect(Object.values((s.store.get('delegation') as Delegation).models)).toEqual([{ ratingId: 'google/gemini-4-neon' }])
  await ui.unmount()

  // The deck: on, the step, and the low plan; a narrow pane keeps the step alone.
  const text = async (cols: number) => {
    const deck = await $.ui.mount({ plugin: 'agent-deck', surface: 'desktop', component: 'Pane', requestId: 'agent-deck', props: { title: 'Agent Deck', isFocused: true, bodyColumns: cols, placement: 'dock' } as never })
    const shown = (await deck.find({ key: 'd-toggle-main' }))?.text
    expect(await deck.find({ text: /^Claude weekly limit low\. Claude is told to use .* instead\.$/ })).toBeDefined()
    await deck.press({ key: 'd-toggle-main' } as never)
    await deck.redraw()
    expect((await deck.find({ key: 'd-toggle-main' }))?.text).toMatch(/Delegation off/)
    expect(await deck.find({ text: /^Claude weekly limit low/ })).toBeUndefined()
    await deck.press({ key: 'd-toggle-main' } as never)
    await deck.unmount()
    return shown
  }
  expect(await text(80)).toMatch(/Delegation · Balanced/)
  expect(await text(44)).toMatch(/^\S+ Balanced$/)
})

// ---------- Claude subagents: one check, at the spawn ----------

const RESETS = new Date(NOW + 4 * 86_400_000).toISOString()

const subagents = async ($: TestEngine, on: TestOn, delegation: Partial<Delegation>, windows: object[] = []) => {
  mock.clock(on, { now: NOW })
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-6', agentId: 'agent-x' }))
  let spawn: Record<string, unknown> = {}
  const denials: string[] = []
  // The Agent tool as the engine runs it: its call raises the spawn.
  on('tool.call', { tool: 'Agent' }, async (_$, e) => {
    const input = e as unknown as Record<string, unknown>
    const r = (await $.agent.spawn({ tool_use_id: e.tool_use_id, subagentType: 'general-purpose', description: 'work', prompt: input.prompt, parentModel: 'claude-opus-5-6', ...spawn } as never)) as { deny?: string }
    if (r.deny) denials.push(r.deny)
    return { result: 'done' } as never
  })
  session(on, { harnesses: [], 'codex-enabled': false, delegation: { ...DEFAULT_DELEGATION, isOn: true, ...delegation } }, { windows: () => windows })
  await start($)
  let n = 0
  const run = async (input: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
    spawn = extra
    const before = denials.length
    const ran = await $.tool.call({ tool: 'Agent', tool_use_id: `a-${n++}`, description: 'work', prompt: `p${n}`, ...input } as never)
    return { deny: denials[before], context: JSON.stringify((ran as { context?: string[] }).context ?? []) }
  }
  return run
}

test('a subagent over both rules is refused once, naming both, and a reworded retry starts', async ($, on) => {
  const run = await subagents($, on, {}, [{ kind: 'seven_day', percentUsed: 85, resetsAt: RESETS }])
  expect((await run({ effort: 'max' })).deny).toMatch(/weekly limit is low.*Also, effort max is above/)
  const again = await run({ effort: 'max' })
  expect(again.deny).toBeUndefined()
  expect(again.context).toContain("Claude's weekly limit is low.")
})

test('resumed agents, teammates and forks are not refused over effort', async ($, on) => {
  const run = await subagents($, on, {})
  expect((await run({ effort: 'max' }, { resume: { agentId: 'agent-x' } })).deny).toBeUndefined()
  expect((await run({ effort: 'max' }, { isTeammate: true })).deny).toBeUndefined()
  expect((await run({ effort: 'max' }, { fork: true })).deny).toBeUndefined()
  expect((await run({ effort: 'max' })).deny).toMatch(/effort max/)
})

test("with no model given, the low-plan check covers the parent model's own window", async ($, on) => {
  const run = await subagents($, on, {}, [{ kind: 'seven_day_opus', percentUsed: 85, resetsAt: RESETS }])
  expect((await run()).deny).toMatch(/limit is low/)
  expect((await run()).context).toMatch(/limit is low/)
})

test('a slash command does not count as telling Claude: the note goes again with the next prompt', async ($, on) => {
  mock.clock(on, { now: NOW })
  const seen: number[] = []
  on('prompt.submit', (_$, e) => {
    seen.push((e.context ?? []).length)
    return { text: e.text }
  })
  session(on, { harnesses: [], 'codex-enabled': false, delegation: { ...DEFAULT_DELEGATION, isOn: true } })
  await start($)
  const send = (text: string, command?: string) =>
    $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...(command ? { command: { name: command, args: '' } } : {}) } as never)
  await send('/review', 'review')
  await send('one')
  await send('two')
  expect(seen).toEqual([1, 1, 0])
})

test('the codex tool sees a switch made in another session before it refuses', async ($, on) => {
  mock.clock(on, { now: NOW })
  const s = session(on, { harnesses: [], 'codex-enabled': false })
  await start($)
  const call = async () => JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__codex', tool_use_id: 'c', prompt: 'go' } as never).catch(e => String(e)))
  expect(await call()).toMatch(/switched off/)
  s.store.set('codex-enabled', true)
  expect(await call()).not.toMatch(/switched off/)
})

test('asking a CLI for its models keeps harness edits made meanwhile, and brings no deleted harness back', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  let store: Map<string, unknown> | undefined
  const agy = preset('antigravity', { models: [] })
  const oc = preset('opencode', { models: [] })
  const s = session(on, { harnesses: [agy, oc], 'codex-enabled': false }, {
    onRun: argv => {
      if (!argv.some(a => a.endsWith('/bin/models.mjs'))) return undefined
      // Another session renames one harness and deletes the other while the CLI answers.
      store?.set('harnesses', [{ ...agy, name: 'Renamed' }])
      return JSON.stringify({ models: [{ id: 'fresh-model' }] })
    },
  })
  store = s.store
  await start($)
  const ui = await settingsTab($)
  await clock.settle()
  expect(s.store.get('harnesses')).toEqual([expect.objectContaining({ id: 'antigravity', name: 'Renamed', models: [{ id: 'fresh-model' }] })])
  await ui.unmount()
})

test('removing the AA key keeps newer figures on disk, and a refresh under way does not bring its figures back', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  let release: (() => void) | undefined
  on('http.fetch', async (_$, e) => {
    const url = (e as unknown as { url: string }).url
    if (url.includes('openrouter')) return { value: { ok: true, status: 200, text: orList, headers: {} } } as never
    await new Promise<void>(done => (release = done))
    return { value: { ok: true, status: 200, text: aaList, headers: {} } } as never
  })
  const s = session(on, { harnesses: [], 'codex-enabled': false, 'ratings-key': 'k' })
  await start($)
  const ui = await settingsTab($)
  await ui.press({ key: 'd-refresh' } as never)
  await clock.settle()
  await ui.redraw()
  await ui.press({ key: 'd-key-remove' } as never)
  await clock.settle()
  release!()
  await clock.settle()
  expect(s.files.get(RATINGS_FILE)).toContain('claude-opus-5.6')
  expect(s.files.get(RATINGS_FILE)).not.toContain('"aa"')
  // Another session's newer rows survive removing a key.
  await ui.redraw()
  await ui.press({ key: 'd-key-add' } as never)
  await ui.redraw()
  await ui.input({ key: 'd-key', text: 'k2', kind: 'submit' } as never)
  await clock.settle()
  release?.()
  await clock.settle()
  s.files.set(RATINGS_FILE, JSON.stringify({ openRouter: { at: NOW, rows: [row('newer/model', 1, 1)] }, aa: { at: NOW, rows: [] } }))
  await ui.redraw()
  await ui.press({ key: 'd-key-remove' } as never)
  await clock.settle()
  expect(s.files.get(RATINGS_FILE)).toContain('newer/model')
  expect(s.files.get(RATINGS_FILE)).not.toContain('"aa"')
  await ui.unmount()
})

test('a Copilot reading that returns after the session ended starts no timer', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  let release: (() => void) | undefined
  let calls = 0
  on('session.end', () => ({ sessionId: 'sid-delegation' }))
  session(on, { harnesses: [preset('copilot')], 'codex-enabled': false }, {
    onRun: async argv => {
      if (!argv.includes('copilot_internal/user')) return undefined
      calls++
      await new Promise<void>(done => (release = done))
      return undefined
    },
  })
  await start($)
  await clock.settle()
  await $.session.end({ reason: 'prompt_input_exit' } as never)
  release!()
  await clock.advance(60 * 60_000)
  expect(calls).toBe(1)
})

test('a score with no effort stated is labelled so, is never compared, and the pane says there is none to compare', () => {
  const rows = mergeRatings([row('openai/gpt-6.1-sol', 40)], [{ id: 'a', name: 'gpt-6.1-terra', int: 40 }])
  const c = ctx({ picks: { codex: ['gpt-6.1-terra'], claude: [], opencode: ['openai/gpt-6.1-sol'] } }, [preset('opencode', { models: [{ id: 'openai/gpt-6.1-sol' }] })], rows)
  const [terra, sol] = ['gpt-6.1-terra', 'openai/gpt-6.1-sol'].map(id => list(c).find(e => e.model === id)!)
  expect(scoreText(terra!)).toContain('40 (effort not stated)/')
  expect(scoreText(sol!)).not.toContain('not stated')
  expect(scoreGap(terra!, sol!)).toBeUndefined()
  const low = states({ codex: [weekly(85)] })
  expect(limitsMessage(c, list(c), low, NOW)).toContain('no scores to compare')
  expect(paneLimitLines(c, list(c), low, NOW)[0]).toContain('There is no score to compare')
})

// ---------- Antigravity's effort in the id, and models that aren't listed ----------

const NEONS = ['gemini-4-neon-low', 'gemini-4-neon-medium', 'gemini-4-neon-high', 'gemini-4-neon-xhigh'].map(id => ({ id }))

test('the sibling id runs for another effort, when it is listed and within the limit', () => {
  const ids = NEONS.map(m => m.id)
  expect(agyModelFor('gemini-4-neon-medium', 'low', ids, 'high')).toBe('gemini-4-neon-low')
  expect(agyModelFor('gemini-4-neon-medium', 'xhigh', ids, 'high')).toBe('gemini-4-neon-medium')
  expect(agyModelFor('gemini-4-neon-medium', 'xhigh', ids, undefined)).toBe('gemini-4-neon-xhigh')
  expect(agyModelFor('gemini-4-neon-medium', 'max', ids, undefined)).toBe('gemini-4-neon-medium')
  expect(agyModelFor('gemini-4-neon', 'low', ids, 'high')).toBe('gemini-4-neon')
})

test('the note names only the ways that have a listed model, and says how an id with its effort is chosen', () => {
  const agy = preset('antigravity', { models: NEONS })
  const none = delegationNote({ ...ctx({ picks: { claude: ['opus'], codex: [], antigravity: [] } }, [agy]), codexDefault: 'gpt-6.1-terra' })
  expect(none).toContain('- Claude subagent: the Agent tool')
  expect(none).not.toContain('- Codex: the codex tool')
  expect(none).not.toContain('agent_run with')
  expect(none).not.toContain('ends in its effort')
  expect(none).toContain('No model is listed for Codex, antigravity: use them only when the person names one.')
  const some = delegationNote(ctx({ picks: { claude: [], antigravity: ['gemini-4-neon-medium'] } }, [agy]))
  expect(some).not.toContain('- Claude subagent: the Agent tool')
  expect(some).toContain('- The others: agent_run with')
  expect(some).toContain('give no separate `effort` with it')
})

test('a model that is not listed is refused once per source and model, together with the other rules', () => {
  const agy = preset('antigravity', { models: NEONS })
  const oc = preset('opencode', { models: [{ id: 'openai/gpt-6.1-terra' }, { id: 'azure/gpt-6.1-terra' }] })
  const c = { ...ctx({ picks: { claude: ['opus'], codex: [], antigravity: ['gemini-4-neon-medium'], opencode: ['openai/gpt-6.1-terra'] } }, [agy, oc]), codexDefault: 'gpt-6.1-terra' }
  const { attempt } = starter(c)
  const ask = (req: StartRequest) => attempt({}, req).deny
  expect(ask({ source: 'codex' })).toMatch(/the default model, gpt-6\.1-terra, on codex isn't on the person's list\. No model is listed there.*if the person named it, call again/)
  expect(ask({ source: 'codex' })).toBeUndefined()
  expect(ask({ source: 'claude', model: 'haiku', effort: 'max' })).toMatch(/haiku on claude isn't on the person's list\. Listed there: opus\..*Also, effort max/)
  expect(ask({ source: 'claude', model: 'haiku', effort: 'max' })).toBeUndefined()
  expect(ask({ source: 'claude', model: 'claude-opus-5-6' })).toBeUndefined()
  expect(ask({ source: 'claude', model: 'claude-fable-5-2', isInherited: true })).toBeUndefined()
  expect(ask({ source: 'claude', model: 'sonnet', isResume: true })).toBeUndefined()
  // Antigravity's variants go with their family; another provider's copy of a model is another model.
  expect(ask({ source: 'antigravity', model: 'gemini-4-neon-low' })).toBeUndefined()
  expect(ask({ source: 'opencode', model: 'azure/gpt-6.1-terra' })).toMatch(/isn't on the person's list/)
  // A default that isn't known counts as listed only where something is.
  const bare = preset('gemini', { id: 'bare', model: undefined, models: [] })
  const b = ctx({ picks: { claude: [], bare: [] } }, [bare])
  expect(starter(b).attempt({}, { source: 'bare' }).deny).toMatch(/the default model on bare isn't on/)
  expect(starter(ctx({ picks: {} }, [bare])).attempt({}, { source: 'bare' }).deny).toBeUndefined()
  expect(checkStart({ source: 'codex' }, ctx({ isOn: false, picks: { codex: [] } }), {}, NOW, new Set()).deny).toBeUndefined()
})

test('agent_run picks the Antigravity id by the effort asked, and passes no effort flag beside it', async ($, on) => {
  mock.clock(on, { now: NOW })
  const agy = preset('antigravity', { models: NEONS })
  const s = session(on, { harnesses: [agy], 'codex-enabled': false, delegation: { ...DEFAULT_DELEGATION, isOn: true, picks: { antigravity: ['gemini-4-neon-medium'] } } })
  await start($)
  const run = async (model: string, effort: string) => {
    const before = s.written.length
    const out = JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__agent_run', tool_use_id: `n-${before}`, harness: 'antigravity', prompt: 'go', model, effort } as never))
    const spec = s.written.slice(before).find(w => w.includes('/spec.json\n'))
    return { out, argv: (JSON.parse(spec!.slice(spec!.indexOf('\n') + 1)) as { argv: string[] }).argv }
  }
  const sibling = await run('gemini-4-neon-medium', 'low')
  expect(sibling.out).toContain('gemini-4-neon-low runs, not gemini-4-neon-medium')
  expect(sibling.argv).toEqual(expect.arrayContaining(['--model', 'gemini-4-neon-low']))
  expect(sibling.argv).not.toContain('--effort')
  // Above the highest effort: the model named runs.
  const kept = await run('gemini-4-neon-medium', 'max')
  expect(kept.out).toContain('gemini-4-neon-medium sets its own effort, so it runs at medium, not max.')
  expect(kept.argv).toEqual(expect.arrayContaining(['--model', 'gemini-4-neon-medium']))
  expect(kept.argv).not.toContain('--effort')
})

test('a subagent with an unlisted model is refused once; one with no model given is not', async ($, on) => {
  const run = await subagents($, on, { picks: { claude: ['opus'] } })
  expect((await run()).deny).toBeUndefined()
  expect((await run({}, { parentModel: 'claude-fable-5-2' })).deny).toBeUndefined()
  expect((await run({}, { model: 'haiku', isTeammate: true })).deny).toBeUndefined()
  expect((await run({}, { model: 'haiku' })).deny).toMatch(/haiku on claude isn't on the person's list/)
  expect((await run({}, { model: 'haiku' })).deny).toBeUndefined()
})

// ---------- after /clear and resume ----------

const switching = async ($: TestEngine, on: TestOn) => {
  const clock = mock.clock(on, { now: NOW })
  let sid = 'sid-delegation'
  let percent = 10
  let reads = 0
  const sent: { text: string; context: string[] }[] = []

  on('session.end', () => ({ sessionId: sid }))
  on('classic.SessionStart', () => ({}) as never)
  on('prompt.submit', (_$, e) => {
    sent.push({ text: e.text, context: [...(e.context ?? [])] })
    return { text: e.text }
  })
  const s = session(on, { harnesses: [preset('gemini')], 'codex-enabled': false, delegation: { ...DEFAULT_DELEGATION, isOn: true } }, {
    sid: () => sid,
    windows: () => (reads++, [{ kind: 'seven_day', percentUsed: percent, resetsAt: RESETS }]),
  })
  await start($)
  const begin = async (prompt: string) => {
    const out = JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__agent_run', tool_use_id: prompt, harness: 'gemini', prompt } as never))
    return /run (\S+) started/.exec(out)![1]!
  }
  const runFile = (id: string, name: string) => `C:/fake-home/.claude/agent-deck/harness-runs/${id}/${name}`
  const end = (reason: string) => $.session.end({ reason, sessionId: sid, resume: { id: sid } } as never)
  const switchTo = async (reason: 'clear' | 'resume', next: string) => {
    await end(reason)
    sid = next
    await $.classic.SessionStart({ source: reason } as never)
    await clock.settle()
  }
  const say = async (text: string) => {
    await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
  }
  return { clock, s, sent, begin, runFile, end, switchTo, say, reads: () => reads, use: (p: number) => (percent = p) }
}

test('after /clear the limits are still read, earlier runs report to the new conversation, and the note goes again', async ($, on) => {
  const t = await switching($, on)
  await t.say('one')
  const id = await t.begin('work')
  await t.switchTo('clear', 'sid-two')
  expect(JSON.parse(t.s.files.get(t.runFile(id, 'meta.json'))!)).toMatchObject({ sessionId: 'sid-two' })
  expect((t.s.store.get('cards:sid-two') as unknown)).toBeDefined()
  const before = t.reads()
  t.use(90)
  await t.clock.advance(61_000)
  expect(t.reads()).toBeGreaterThan(before)
  // The usage record goes on under the new session.
  await t.clock.advance(31_000)
  expect([...t.s.files.keys()].some(k => k.includes('/usage/') && k.includes('sid-two'))).toBe(true)
  t.s.files.set(t.runFile(id, 'exit.txt'), '0')
  await t.clock.advance(5_000)
  expect(t.sent.map(m => m.text).join('\n')).toMatch(/run \S+ \("work"\), started before \/clear, /)
  await t.say('two')
  expect(t.sent.at(-1)!.context.join('\n')).toContain('agent-deck delegation is on')
})

test('a resume leaves the other conversation’s runs for when it is resumed, and a real exit stops the readings', async ($, on) => {
  const t = await switching($, on)
  const id = await t.begin('work')
  await t.switchTo('resume', 'sid-other')
  t.s.files.set(t.runFile(id, 'exit.txt'), '0')
  await t.clock.advance(5_000)
  expect(t.sent).toEqual([])
  expect(JSON.parse(t.s.files.get(t.runFile(id, 'meta.json'))!)).toMatchObject({ sessionId: 'sid-delegation' })
  let before = t.reads()
  await t.clock.advance(61_000)
  expect(t.reads()).toBeGreaterThan(before)
  await t.end('prompt_input_exit')
  before = t.reads()
  await t.clock.advance(3_600_000)
  expect(t.reads()).toBe(before)
})
