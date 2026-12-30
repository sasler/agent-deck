// The usage record. Everything is written to a fake folder kept in memory.
import { expect, mock, test } from 'claude-code/testing'

import { DEFAULT_DELEGATION, delegationNote, spawnKind, spawnReason } from '../hooks/delegation'
import { PRESETS, cleanKind, fromPreset } from '../hooks/harness'
import { isOldUsageFile, limitRecords, mergeUsage, reportedTokens, usageFileName, type LimitRecord, type RunRecord, type UsageRecord } from '../hooks/usage'
import type { Harness, Limits } from '../types'

const NOW = Date.UTC(2026, 10, 28, 12)
const USAGE = 'C:/fake-home/.claude/agent-deck/usage'
const FILE = `${USAGE}/2026-11-sid-usage.jsonl`

const lim = (percent: number, readAt = NOW, resetsAt = NOW + 86_400_000): Limits => ({
  codex: [{ label: '7d', percent, resetsAt }],
  claude: [],
  readAt: { codex: readAt },
})
const run: RunRecord = { v: 1, at: NOW, type: 'run', runId: 'r1', sessionId: 's', pool: 'codex', source: 'codex', startedAt: NOW, endedAt: NOW, status: 'done' }
const lines = (text: string | undefined) => (text ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as UsageRecord)

test('a limit reading is written when it moves, and otherwise every 30 minutes at most', () => {
  const last = new Map<string, LimitRecord>()
  const read = (limits: Limits) => limitRecords(limits, last, limits.readAt!.codex!)
  expect(read(lim(10.25)).records).toEqual([{ v: 1, at: NOW, type: 'limit', pool: 'codex', window: '7d', percent: 10.25, resetsAt: NOW + 86_400_000, readAt: NOW }])
  expect(read(lim(10.25, NOW + 29 * 60_000)).records).toEqual([])
  expect(read(lim(10.25, NOW + 30 * 60_000, NOW + 86_400_000 + 5_000)).records).toHaveLength(1)
  const moved = read(lim(11, NOW + 31 * 60_000))
  expect([moved.records.length, [...moved.moved]]).toEqual([1, ['codex']])
  const agy = limitRecords({ codex: [], claude: [], antigravity: [{ label: 'Argon 7d', percent: 1, group: 'argon' }], readAt: { antigravity: NOW } }, new Map(), NOW)
  expect(agy.records[0]).toMatchObject({ pool: 'antigravity:argon', group: 'argon' })
})

test('a run already in the file and a repeated reading are not written again, also after a reload', () => {
  const first = mergeUsage('', [run, limitRecords(lim(10), new Map(), NOW).records[0]!])!
  expect(lines(first)).toHaveLength(2)
  // A reload forgets what it wrote; the file doesn't.
  expect(mergeUsage(first, [run, limitRecords(lim(10, NOW + 60_000), new Map(), NOW + 60_000).records[0]!])).toBeUndefined()
  expect(lines(mergeUsage(`${first}{"cut`, [{ ...run, runId: 'r2' }])!.replace('{"cut\n', ''))).toHaveLength(3)
})

test('unreported tokens are left out, unknown kinds too, and files over 12 months old go', () => {
  expect(reportedTokens({ input: 5, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 })).toEqual({ input: 5 })
  expect(reportedTokens({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 })).toBeUndefined()
  expect([cleanKind(' Review '), cleanKind('chores'), cleanKind(3)]).toEqual(['review', undefined, undefined])
  expect([spawnKind('Why this agent (debug): a crash'), spawnReason('Why this agent (debug): a crash')]).toEqual(['debug', 'a crash'])
  expect([spawnKind('Why this agent: a crash'), spawnReason('Why this agent: a crash'), spawnKind('Why this agent (tidy): x')]).toEqual([undefined, 'a crash', undefined])
  expect(usageFileName(NOW, 'a/b')).toBe('2026-11-a_b.jsonl')
  expect(['2025-10-a.jsonl', '2025-11-a.jsonl', 'notes.txt'].map(n => isOldUsageFile(n, NOW))).toEqual([true, false, false])
  const note = delegationNote({ delegation: { ...DEFAULT_DELEGATION, isOn: true }, harnesses: [], isCodexOn: false, codexModels: [], rows: [] })
  expect(note).toContain('"Why this agent (review): …", with the kind of work in the bracket: review, research, plan')
})

// ---------- in a session ----------

type TestBody = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type TestEngine = Parameters<TestBody>[0]
type TestOn = Parameters<TestBody>[1]

const preset = (id: string): Harness => fromPreset(PRESETS.find(p => p.id === id)!)

const session = (on: TestOn, entries: Record<string, unknown>, seed: Record<string, string> = {}) => {
  const store = new Map(Object.entries(entries))
  const files = new Map(Object.entries(seed))
  const state = { isWriteFailing: false, percent: 10, failing: '' }
  const norm = (p: string) => p.replace(/\\/g, '/')
  on('store.get', (_$, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_$, e) => {
    store.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('session.id', () => ({ value: 'sid-usage' }))
  on('session.cwd', () => ({ value: 'C:/private/project' }))
  on('session.root', () => ({ value: 'C:/private/project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-6' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sid-usage' }))
  on('session.usage', () => ({
    value: { startedAt: NOW, context: { tokens: 0 }, rateLimits: [{ kind: 'seven_day', percentUsed: state.percent, resetsAt: new Date(NOW + 4 * 86_400_000).toISOString() }] } as never,
  }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:/fake-home' : undefined }))
  on('fs.exists', (_$, e) => ({ value: files.has(norm(e.path)) }))
  on('fs.read', (_$, e) => {
    const text = files.get(norm(e.path))
    return (text === undefined ? { deny: 'not found' } : { value: text }) as never
  })
  on('fs.write', (_$, e) => {
    if ((state.isWriteFailing && norm(e.path).startsWith(USAGE)) || (state.failing && e.path.includes(state.failing))) return { deny: 'disk full' } as never
    files.set(norm(e.path), e.text)
    return { value: undefined }
  })
  on('fs.remove', (_$, e) => {
    files.delete(norm(e.path))
    return { value: undefined } as never
  })
  on('fs.list', (_$, e) => ({
    value: [...files.keys()].filter(p => p.startsWith(`${norm(e.path)}/`)).map(p => ({ name: p.slice(norm(e.path).length + 1), kind: 'file' })),
  }) as never)
  on('process.run', (_$, e) => {
    const find = e.argv.findIndex(a => a.endsWith('/bin/codex-find.mjs'))
    if (find >= 0) files.set(norm(e.argv[find + 1]!), JSON.stringify({ candidates: [{ path: 'codex', version: '0.170.0' }] }))
    return { value: { exitCode: e.argv[0] === 'node' ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'agent-u' }))
  on('turn.complete', () => ({ text: '' }))
  const records = () => [...files].filter(([p]) => p.startsWith(USAGE)).flatMap(([, text]) => lines(text))
  return { store, files, state, records }
}

const start = ($: TestEngine) => $.session.start({ cwd: 'C:/private/project', surface: 'desktop', isInteractive: true })
const usage = { model: 'claude-haiku-5-5', input_tokens: 7, output_tokens: 8, cache_read_input_tokens: 0, cache_creation_input_tokens: 2 }
const complete = ($: TestEngine, turnId: string, agentId?: string) =>
  $.turn.complete({ turnId, answer: 'SECRET-REPORT', durationMs: 1000, isAborted: false, reason: 'answer', usage, ...(agentId ? { agentId } : {}) } as never)

test('runs of Codex, a harness and a subagent are recorded once, with their kind and nothing private', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const s = session(on, { harnesses: [preset('antigravity')], 'codex-enabled': true }, { [`${USAGE}/2024-01-old.jsonl`]: '' })
  await start($)
  await clock.settle()
  expect(s.files.has(`${USAGE}/2024-01-old.jsonl`)).toBe(false)
  const call = async (tool: string, input: Record<string, unknown>) =>
    JSON.stringify(await $.tool.call({ tool: `mcp__agent-deck__${tool}`, tool_use_id: tool, prompt: 'SECRET-PROMPT', title: 'SECRET-TITLE', reason: 'SECRET-REASON', ...input } as never))
  expect(await call('codex', { kind: 'Implement' })).toMatch(/started in the background/)
  expect(await call('agent_run', { harness: 'antigravity', model: 'gemini-4-neon-high', kind: 'chores' })).toMatch(/started in the background/)
  await $.agent.spawn({ subagentType: 'general-purpose', description: 'SECRET-TITLE', prompt: 'Why this agent (review): SECRET-REASON\nSECRET-PROMPT' } as never)
  await complete($, 't1', 'agent-u')
  await complete($, 't2', 'agent-u')
  await complete($, 't3')
  for (const dir of [...s.files.keys()].filter(p => p.endsWith('/spec.json')).map(p => p.slice(0, -'/spec.json'.length))) {
    s.files.set(`${dir}/exit.txt`, '0')
    s.files.set(`${dir}/last.txt`, 'SECRET-REPORT')
  }
  await clock.advance(5_000)
  await clock.advance(40_000)
  const records = s.records()
  const runs = records.filter((r): r is RunRecord => r.type === 'run')
  expect(runs.map(r => `${r.source}:${r.kind ?? '-'}`).sort()).toEqual(['antigravity:-', 'claude:review', 'claude:review', 'codex:implement'])
  const claude = runs.filter(r => r.source === 'claude')
  expect(claude[0]?.tokens).toEqual({ input: 7, output: 8, cacheRead: 0, cacheWrite: 2 })
  expect(claude.map(r => !!r.resumed)).toEqual([false, true])
  expect(runs.find(r => r.source === 'codex')?.tokens).toBeUndefined()
  expect(runs.find(r => r.source === 'antigravity')?.pool).toBe('antigravity:gemini')
  expect(records.filter(r => r.type === 'main')).toHaveLength(1)
  expect(records.filter(r => r.type === 'limit')).toHaveLength(1)
  const text = JSON.stringify(records)
  expect(text).not.toMatch(/SECRET|private|project|fake-home/)
  // More polls write nothing more.
  await clock.advance(120_000)
  expect(s.records().filter(r => r.type === 'run')).toHaveLength(4)
})

test('a failed write is tried again; Off stops writing and keeps the files; Delete asks first', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const s = session(on, { harnesses: [], 'codex-enabled': false })
  s.state.isWriteFailing = true
  await start($)
  await complete($, 't1')
  await clock.advance(40_000)
  expect(s.records()).toEqual([])
  s.state.isWriteFailing = false
  await complete($, 't2')
  await clock.advance(40_000)
  expect(s.records().filter(r => r.type === 'main')).toHaveLength(2)
  const ui = await $.ui.mount({ plugin: 'agent-deck', surface: 'desktop', component: 'Pane', requestId: 'agent-deck-settings', props: { title: 'Settings', isFocused: true, bodyColumns: 60, placement: 'dock' } as never })
  const press = async (key: string) => {
    await ui.press({ key } as never)
    await clock.settle()
    await ui.redraw()
  }
  await press('s-tab-meters')
  expect(await ui.find({ text: USAGE })).toBeDefined()
  await press('u-toggle')
  expect(s.store.get('usage-record')).toBe(false)
  const before = s.files.get(FILE)
  await complete($, 't3')
  await clock.advance(40_000)
  expect(s.files.get(FILE)).toBe(before)
  await press('u-delete')
  await press('u-delete-no')
  expect(s.files.has(FILE)).toBe(true)
  await press('u-delete')
  await press('u-delete-yes')
  expect(s.files.has(FILE)).toBe(false)
  await ui.unmount()
})

test('a running agent says how far it got when its pool’s limit moves', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('turn.step', async function* (_$, e) {
    yield { kind: 'stop', stopReason: 'end_turn', usage } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const s = session(on, { harnesses: [], 'codex-enabled': false })
  await start($)
  await $.agent.spawn({ subagentType: 'general-purpose', description: 'work', prompt: 'Work.' } as never)
  for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-haiku-5-5', messageCount: 1, agentId: 'agent-u' } as never)) {
    // The stream is read to its end, as the engine reads it.
  }
  s.state.percent = 12
  await complete($, 'main')
  await clock.advance(40_000)
  expect(s.records().filter(r => r.type === 'progress')).toEqual([
    expect.objectContaining({ runId: 'agent-u', pool: 'claude', tokens: { input: 7, output: 8, cacheWrite: 2 } }),
  ])
  await $.session.end({ reason: 'prompt_input_exit' } as never)
})

test('after a write that failed in part, what did reach its file is not written again', async ($, on) => {
  const end = Date.UTC(2026, 10, 30, 23, 59, 50)
  const clock = mock.clock(on, { now: end })
  const s = session(on, { harnesses: [], 'codex-enabled': false })
  s.state.failing = '2026-12-'
  await start($)
  await complete($, 'november')
  await clock.advance(20_000)
  await complete($, 'december')
  await clock.advance(40_000)
  s.state.failing = ''
  await complete($, 'again')
  await clock.advance(40_000)
  expect(s.records().filter(r => r.type === 'main')).toHaveLength(3)
})
