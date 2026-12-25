import type { EngineInterface } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import {
  applyStrataRecord,
  applyToCard,
  askHarnessUpdate,
  barSvg,
  cancelHarnessUpdate,
  checkHarnessVersions,
  claudeLimits,
  confirmHarnessUpdate,
  copilotLimits,
  fmtCredits,
  harnessUpdatesAtom,
  harnessVersionsAtom,
  isMeterShown,
  cacheHitPercent,
  clip,
  codexArgs,
  codexBinaryLabel,
  costOf,
  newCodexCard,
  newStrataCard,
  parseCodexConfig,
  refreshHarnessVersions,
  shortCommand,
  staleFor,
  strataTitle,
  toLimitWindows,
} from '../hooks/register'
import { cacheView, clampKeepWarmHours, fmtDuration, freshCache, isCold, isGatewayUrl, keepWarmHoursOf, parseDuration, sliderHoursAt, sliderLayout, sliderPointerX, sliderThumbAt, ttlFor } from '../hooks/cache'
import { CODEX_FIND_PRUNE_MS, RUN_PRUNE_AFTER_MS, RUN_PRUNE_INTERVAL_MS, RUN_PRUNE_MAX_PER_PASS, RUN_PRUNE_UNDELIVERED_MS, isCodexFindFileName, isRunFolderName, missingRunResultMessage, planRunPrune, runIdTimestamp, shouldRunPrune, type PruneChildEntry, type PruneFolderCandidate } from '../hooks/harness'
import { PLANNING_LOOP, withDefaultTasks } from '../hooks/harness'
import { cardMarkdown, cardOutcome, cardTally, clipMessage, currentStep, describeStep, firstSentence, latestThought, messageOf, outputParts, plainCommand, recentSteps, recordStep, shortPath, stripMarkdown } from '../hooks/harness'
import { DEFAULT_FALLBACK_AT, DELIVERY_CLAIM_TTL_MS, deliveryClaim, effectiveRoutes, fallbackReason, harnessTaskNames, isDeliveryTaken, normWatchPath, parseCodexShellCommand, readDeliveryMark, routeMeterProvider, targetUsage } from '../hooks/harness'
import { AGY_VIEWS, CODEX_EFFORTS, METER_PROVIDERS, SUBAGENT_EFFORTS, agyWindows, buildModelTree, capSelectOptions, cardModelName, codexLiveError, effortLabel, filterModels, groupModels, orderWindows, parseCodexLimitsOutput, pickerLevels, shownWindows, effortProblem, harnessEfforts, isResetPast, limitSummary, orderMeters, readingAge, resetNote, routeEffortChoices, shouldTakeCodexLimits } from '../hooks/harness'
import { CARD_STALE_MS, CARD_TTL_MS, COPILOT_MODEL_HINT, DEAD_RUNNER_REASON, DEFAULT_ROUTING, PARSERS, PRESETS, ROUTING_OFF_NOTE, agentRunSpec, agyLimits, deadRunnerFailure, loadRouting, loadSessionCards, mergeSavedCards, parseRunPid, planCardsSave, reconcileCardsIndex, cardsIndexEntryOf, resolveRun, restoreCard, routeModelChoices, routeProblem, routedTasks, routingContext, routingNote, applyHarnessEvent, codexErrorText, codexFailure, codexModelProblem, codexShortUpdateNote, codexUpdateAction, codexUpdateNote, cliVersionLabel, compareVersions, pickCodex, copilotFailureHint, copilotOptionsError, expandArgs, fromPreset, harnessArgs, harnessCommand, harnessError, harnessFailure, harnessIdHint, harnessNpmPackage, harnessTitle, harnessUpdateAction, harnessUpdateNote, harnessVendor, isFusionModel, isValidNpmPackageName, modelQuery, parseCliVersion, parseLine, parseModels, productName, providerEnv, redactSecrets, slugId, storedHarnesses, stripAnsi, summarizeStderr, tokenizeArgs, updateTargetKey, withFusion } from '../hooks/harness'
import type { AgentCard } from '../types'

test('builds codex exec arguments for new and resumed runs', async () => {
  const base = { id: 'r1', title: 't', cwd: 'C:/p', sessionId: 's', startedAt: 0 }
  expect(codexArgs({ ...base, effort: 'low', sandbox: 'read-only' }, 'C:\\runs\\r1\\last.txt')).toEqual([
    'exec', '--json', '--skip-git-repo-check', '-c', 'model_reasoning_effort=low', '-c', 'sandbox_mode=read-only',
    '-o', 'C:\\runs\\r1\\last.txt', '-',
  ])
  expect(codexArgs({ ...base, resume: 'thread-9', model: 'gpt-x' }, 'last.txt')).toEqual([
    'exec', 'resume', '--json', '--skip-git-repo-check', '-m', 'gpt-x', '-o', 'last.txt', 'thread-9', '-',
  ])
})

test('watcher events build an external Codex card', async () => {
  const card = newCodexCard('codex-thread-ext', 'Codex', 0, { threadId: 'thread-ext', isExternal: true })
  const f = 'thread-ext'
  applyToCard(card, { t: 'meta', f, ts: 1000, cwd: 'C:/src/project' })
  applyToCard(card, { t: 'prompt', f, ts: 1001, text: 'Refresh the cheat panel\nmore detail' })
  applyToCard(card, { t: 'ctx', f, ts: 1002, model: 'gpt-6.1-sol', effort: 'high' })
  applyToCard(card, { t: 'act', f, ts: 1003, id: 'a1', label: '$ git status', status: 'running' })
  applyToCard(card, { t: 'act', f, ts: 1004, id: 'a1', label: '$ git status', status: 'done' })
  applyToCard(card, { t: 'msg', f, ts: 1005, text: 'All tests pass.' })
  applyToCard(card, { t: 'tok', f, ts: 1006, tokens: { input: 100, cacheRead: 900, cacheWrite: 0, output: 50, reasoning: 0 } })
  applyToCard(card, { t: 'task', f, ts: 2000, state: 'done' })

  expect(card.title).toBe('Refresh the cheat panel')
  expect([card.model, card.effort]).toEqual(['gpt-6.1-sol', 'high'])
  expect(card.activity).toEqual([{ id: 'a1', label: '$ git status', status: 'done' }])
  expect(card.output).toBe('All tests pass.\n')
  expect(card.tokens.cacheRead).toBe(900)
  expect([card.status, card.startedAt, card.endedAt]).toEqual(['done', 1000, 2000])
})

test("a run's card is finished by its exit file, not by the rollout", async () => {
  const card = newCodexCard('codex-run-r1', 'mine', 0, { runId: 'r1' })
  applyToCard(card, { t: 'task', f: 't', ts: 5, state: 'done' })
  expect(card.status).toBe('running')
})

test('agent-deck tools stay visible without changing other tools', async ($, on) => {
  on('tool.describe', (_$, e) => ({ description: e.description, isDeferred: true }))
  const provider = { plugin: 'agent-deck', tier: 'user' } as const
  for (const name of ['codex', 'codex_result', 'agent_run', 'agent_result']) {
    const result = await $.tool.describe({ tool: `mcp__agent-deck__${name}`, description: name, isDeferred: true, provider })
    expect(result).toEqual({ description: name, isDeferred: false })
  }
  const other = await $.tool.describe({ tool: 'Bash', description: 'other', isDeferred: true, provider })
  expect(other.isDeferred).toBe(true)
})

test('converts Codex rate-limit windows to labels', async () => {
  expect(toLimitWindows({ windows: [{ minutes: 300, percent: 12 }, { minutes: 10080, percent: 29 }] })).toEqual([
    { label: '5h', percent: 12, resetsAt: undefined },
    { label: '7d', percent: 29, resetsAt: undefined },
  ])
})

test('reads top-level defaults from config.toml', async () => {
  const cfg = parseCodexConfig('model = "gpt-6.1-sol"\nmodel_reasoning_effort = "high"\n[profiles.x]\nmodel = "other"\n')
  expect(cfg).toEqual({ model: 'gpt-6.1-sol', effort: 'high' })
})

test('strips the shell wrapper from Codex commands', async () => {
  expect(shortCommand(`"C:\\pwsh.exe" -NoProfile -Command 'echo hi'`)).toBe('echo hi')
  expect(shortCommand(`/bin/bash -lc 'ls -la'`)).toBe('ls -la')
})

test('estimates Claude cost per model', async () => {
  const t = { input: 1_000_000, output: 1_000_000, cacheRead: 0, cacheWrite: 0 }
  expect(costOf('claude-sonnet-5-5', t)).toBe(12)
  expect(costOf('claude-sonnet-5-6', t)).toBe(12)
  expect(costOf('claude-opus-5-6', t)).toBe(24)
  expect(costOf('claude-fable-5-2', t)).toBe(48)
  expect(costOf('claude-mythos-5-2', t)).toBe(48)
  const read = { input: 0, output: 0, cacheRead: 1_000_000, cacheWrite: 0 }
  expect(['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-fable-5-2', 'claude-mythos-5-2'].map(m => costOf(m, read))).toEqual([0.2, 0.1, 0.2, 0.2])
  expect(costOf('claude-haiku-5-5', t)).toBe(0.6)
  expect(costOf('gpt-6.1-sol', t)).toBe(undefined)
})

test('a Claude subagent gets a card in the Agents pane', async ($, on) => {
  mock.clock(on)
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'agent-1' }))
  await $.agent.spawn({
    tool_use_id: 'tool-1', prompt: 'look around', description: 'scan repo', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({
      plugin: 'agent-deck',
      surface,
      component: 'Pane',
      requestId: 'agent-deck',
      props: { title: 'Agents', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
      viewport: { columns: 80, rows: 30 },
    })
    // The task is the title; who does it, its type and its model by name are the line under it.
    expect(await ui.find({ type: 'Text', text: /^scan repo$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Claude · Explore · Haiku 5\.5$/ })).toBeDefined()
    await ui.unmount()
  }
})

test('the pane says so when there are no agents', async ($, on) => {
  mock.clock(on)
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  })
  expect(await ui.find({ text: /No subagents yet/ })).toBeDefined()
})


test('the band above the prompt offers an Agents button', async ($, on) => {
  mock.clock(on)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({
      plugin: 'agent-deck',
      surface,
      component: 'AbovePrompt',
      props: { hasSurvey: false, isWorking: true, maxRows: 3, bodyColumns: 100, scroll: { offset: 0, bodyRows: 3 }, view: {} },
    })
    expect(await ui.find({ key: 'agent-deck-open' })).toBeDefined()
    expect(await ui.find({ text: /no agents running/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a held cold send goes out from the band with Send anyway', async ($, on) => {
  mock.clock(on, { now: Date.UTC(2026, 9, 30, 12) })
  mock.store(on)
  on('session.id', () => ({ value: 'sid-held' }))
  const toasts: string[] = []
  on('ui.toast', (_$, e) => {
    toasts.push(String((e as { text?: string }).text ?? e))
    return { value: undefined } as never
  })
  on('env.get', () => ({ value: undefined }))
  on('classic.SessionStart', () => ({}) as never)
  const sent: string[] = []
  on('prompt.submit', (_$, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  await $.classic.SessionStart({ source: 'resume', context_tokens: 197_817, seconds_since_last_response: 3 * 3600, model: 'claude-opus-5-5' } as never)
  const first = await $.prompt.submit({ text: 'fix the parser', wait: false, origin: { kind: 'composer' } })
  expect(first.drop).toMatch(/Send anyway/)
  expect(sent).toEqual([])

  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isWorking: false, maxRows: 3, bodyColumns: 100, scroll: { offset: 0, bodyRows: 3 }, view: {} },
  })
  expect(await ui.find({ text: /Held: “fix the parser”/ })).toBeDefined()
  await ui.press({ key: 'held-send' })
  await ui.redraw()
  expect(sent).toEqual(['fix the parser'])
  expect(await ui.find({ key: 'held-send' })).toBeUndefined()
  expect(await ui.find({ text: /✓ Sent “fix the parser” · re-writing 198k tokens/ })).toBeDefined()
  expect(toasts.join(' ')).toMatch(/sent\. Re-writing/)
  await ui.unmount()
})

test('the cold-send guard never holds the message that continues after a usage limit reset', async ($, on) => {
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 18, 14) })
  mock.store(on)
  on('session.id', () => ({ value: 'sid-limit' }))
  on('ui.toast', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))
  on('classic.SessionStart', () => ({}) as never)
  const sent: string[] = []
  on('prompt.submit', (_$, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const text = 'I hit my usage limit while you were working, but it has reset now. Please continue from where you left off.'
  const goCold = () => $.classic.SessionStart({ source: 'resume', context_tokens: 237_730, seconds_since_last_response: 5 * 3600, model: 'claude-opus-5-6' } as never)
  // Every reset goes through, not only the first one.
  for (let i = 1; i <= 3; i++) {
    await goCold()
    const r = await $.prompt.submit({ text, wait: false, origin: { kind: 'sdk' } })
    expect(r.drop).toBeUndefined()
    expect(sent).toHaveLength(i)
    await clock.advance(5 * 3_600_000)
  }
  // A typed message from the same origin is still held once.
  await goCold()
  const typed = await $.prompt.submit({ text: 'fix the parser', wait: false, origin: { kind: 'sdk' } })
  expect(typed.drop).toMatch(/Send anyway/)
  expect(sent).toHaveLength(3)
})

test('the cache reads its TTL from the merged settings object', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-ttl' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('env.get', () => ({ value: undefined }))
  on('settings.read', () => ({ value: { promptCacheTtl: '5m' } }))
  await $.session.start({ cwd: 'C:\\project', surface: 'desktop', isInteractive: true })
  const result = await $.command.run({ command: 'cache', args: 'status', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  expect(result.text).toMatch(/5m cache/)
})

test('a Strata request becomes a live card, then a finished one', async () => {
  const input = JSON.stringify({
    model: 'strata-qwen-coder',
    messages: [
      { role: 'user', content: [{ type: 'text', text: '<system-reminder>ctx</system-reminder>\nFix the login bug\nmore' }] },
    ],
  })
  expect(strataTitle(input)).toBe('Fix the login bug')
  expect(strataTitle(undefined)).toBe('Strata request')

  const card = newStrataCard({ id: 'abc', path: '/v1/messages', model: 'strata-qwen-coder', started_at: 10, input })
  expect([card.id, card.provider, card.model, card.startedAt]).toEqual(['strata-abc', 'strata', 'strata-qwen-coder · Anthropic API', 10000])

  applyStrataRecord(card, { id: 'abc', state: 'generating', reasoning: 'think', output: 'Hel' })
  expect([card.status, card.output, card.isThinking]).toEqual(['running', '∴ think\nHel', false])
  expect(card.activity).toEqual([{ id: 'state', label: 'generating', status: 'running' }])

  applyStrataRecord(card, {
    id: 'abc', state: 'completed', finished_at: 12.5, output: 'Hello', usage: { input_tokens: 21, output_tokens: 6 },
  })
  expect([card.status, card.endedAt, card.output, card.tokens.input, card.tokens.output]).toEqual(['done', 12500, 'Hello', 21, 6])
  expect(card.activity).toEqual([])
})

test('cache view: warm, cold and unknown', async () => {
  const s = { ...freshCache('sid'), model: 'claude-opus-5-5', ctx: 200_000 }
  expect(cacheView(s, 1000).tone).toBe('unknown')
  const warm = cacheView({ ...s, lastRequestAt: 0 + 1 }, 20 * 60_000)
  expect([warm.tone, warm.label]).toEqual(['warm', 'warm · 40m left'])
  const cold = cacheView({ ...s, lastRequestAt: 1 }, 90 * 60_000)
  expect([cold.tone, cold.label]).toEqual(['cold', 'cold · 30m ago'])
  // Opus 5.5: 1h write at $8/MTok, read at $0.20/MTok.
  expect([cold.coldUsd, cold.warmUsd]).toEqual([1.6, 0.04])
  expect(isCold({ ...s, lastRequestAt: 1, isReset: true }, 90 * 60_000)).toBe(false)
  const kw = cacheView({ ...s, lastRequestAt: 1, deadline: 2 * 3_600_000 }, 20 * 60_000)
  expect(kw.keepwarm?.next).toBe('next ping in 30m')
})

test('parses keep-warm windows and clips titles', async () => {
  expect([parseDuration('90m'), parseDuration('2h'), parseDuration('1h30m'), parseDuration('x'), parseDuration('0m')]).toEqual([
    5_400_000, 7_200_000, 5_400_000, undefined, undefined,
  ])
  expect(fmtDuration(125 * 60_000)).toBe('2h05m')
  expect(clip('Build Display and Graphics settings', 12)).toBe('Build Displ…')
  expect(clip('short', 12)).toBe('short')
  expect(cacheHitPercent({ input: 50, cacheRead: 150, cacheWrite: 0, output: 9, reasoning: 0 })).toBe(75)
})

test('a long title shows in full on an open card', async ($, on) => {
  mock.clock(on)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'agent-long' }))
  await $.agent.spawn({
    prompt: 'x',
    description: 'Build Display and Graphics settings for the station glass cockpit panes',
    subagentType: 'general-purpose',
  } as never)
  const mount = () =>
    $.ui.mount({
      plugin: 'agent-deck',
      surface: 'desktop',
      component: 'Pane',
      requestId: 'agent-deck',
      props: { title: 'Agents', isFocused: false, bodyColumns: 44, placement: 'dock' } as never,
      viewport: { columns: 160, rows: 40 },
    })
  const ui = await mount()
  const leaf = async () => {
    const found = await ui.findAll({ type: 'Text', text: /^Build Display/ })
    return found[found.length - 1]?.text
  }
  expect(await leaf()).toBe('Build Display and Graphics settings for the station glass cockpit panes')
  expect(await ui.find({ type: 'Text', text: /^Claude · general-purpose · Sonnet 5\.5$/ })).toBeDefined()
  await ui.unmount()
})

test('the pane arms and stops keep-warm via the Client slider (pointer and keys)', async ($, on) => {
  mock.clock(on)
  mock.store(on)
  on('session.id', () => ({ value: 'sid-1' }))
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({
      plugin: 'agent-deck',
      surface,
      component: 'Pane',
      requestId: 'agent-deck',
      props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
    })
    // 38 cells: the widest track (25 cells, one per hour) and room for the long label.
    await ui.resize({ columns: 38, rows: 1, in: 'kw-slider' })
    expect(await ui.find({ text: /Prompt cache/ })).toBeDefined()
    expect(await ui.find({ text: /keep-warm off/ })).toBeDefined()
    expect(await ui.find({ in: 'kw-slider', text: 'Off' })).toBeDefined()

    // Dragging updates the local label immediately without arming until pointer up.
    await ui.pointer({ type: 'down', x: 10, y: 0, button: 'left', in: 'kw-slider' })
    expect(await ui.find({ text: /keep-warm off/ })).toBeDefined()
    await ui.pointer({ type: 'move', x: 24, y: 0, button: 'left', in: 'kw-slider' })
    expect(await ui.find({ in: 'kw-slider', text: '24h' })).toBeDefined()
    await ui.pointer({ type: 'up', x: 24, y: 0, button: 'left', in: 'kw-slider' })
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm 24h00m/ })).toBeDefined()

    // Left/right arrow keys step by 1h and post immediately.
    await ui.key({ key: 'left', in: 'kw-slider' })
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm 23h00m/ })).toBeDefined()
    await ui.key({ key: 'right', in: 'kw-slider' })
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm 24h00m/ })).toBeDefined()

    // Pointer to x=0 turns keep-warm off.
    await ui.pointer({ type: 'down', x: 0, y: 0, button: 'left', in: 'kw-slider' })
    await ui.pointer({ type: 'up', x: 0, y: 0, button: 'left', in: 'kw-slider' })
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm off/ })).toBeDefined()
    await ui.unmount()
  }
})

test('keep-warm slider pure helpers clamp hours, ceil remaining time and map cells', () => {
  expect(clampKeepWarmHours(-3)).toBe(0)
  expect(clampKeepWarmHours(0)).toBe(0)
  expect(clampKeepWarmHours(5.6)).toBe(6)
  expect(clampKeepWarmHours(99)).toBe(24)
  expect(clampKeepWarmHours(Number.NaN)).toBe(0)

  expect(keepWarmHoursOf(undefined)).toBe(0)
  expect(keepWarmHoursOf(0)).toBe(0)
  expect(keepWarmHoursOf(-5000)).toBe(0)
  expect(keepWarmHoursOf(110 * 60_000)).toBe(2)
  expect(keepWarmHoursOf(3 * 3_600_000)).toBe(3)
  expect(keepWarmHoursOf(5.5 * 3_600_000)).toBe(6)
  expect(keepWarmHoursOf(30 * 3_600_000)).toBe(24)

  expect(sliderHoursAt(-2, 25)).toBe(0)
  expect(sliderHoursAt(0, 25)).toBe(0)
  expect(sliderHoursAt(12, 25)).toBe(12)
  expect(sliderHoursAt(24, 25)).toBe(24)
  expect(sliderHoursAt(50, 25)).toBe(24)
  expect(sliderThumbAt(0, 25)).toBe(0)
  expect(sliderThumbAt(12, 25)).toBe(12)
  expect(sliderThumbAt(24, 25)).toBe(24)

  // The region splits into track and label by its width alone.
  expect(sliderLayout(0)).toEqual({ track: 12, label: 3, isLong: false })
  expect(sliderLayout(10)).toEqual({ track: 6, label: 3, isLong: false })
  expect(sliderLayout(16)).toEqual({ track: 12, label: 3, isLong: false })
  expect(sliderLayout(24)).toEqual({ track: 20, label: 3, isLong: false })
  expect(sliderLayout(25)).toEqual({ track: 12, label: 12, isLong: true })
  expect(sliderLayout(38)).toEqual({ track: 25, label: 12, isLong: true })
  expect(sliderLayout(80)).toEqual({ track: 25, label: 12, isLong: true })
  // A 12-cell track: about 2h a cell, every hour reachable with a fine pointer.
  expect([...Array(12).keys()].map(x => sliderHoursAt(x, 12))).toEqual([0, 2, 4, 7, 9, 11, 13, 15, 17, 20, 22, 24])
  const fineHours = new Set<number>()
  for (let f = 0; f <= 12; f += 0.05) fineHours.add(sliderHoursAt(sliderPointerX(Math.floor(f), f), 12))
  expect([...fineHours].sort((a, b) => a - b)).toEqual([...Array(25).keys()])
  expect(sliderPointerX(3)).toBe(3)
  expect(sliderPointerX(3, 3.75)).toBe(3.25)
})

test('a narrow keep-warm slider keeps every hour reachable and holds its mapping through a drag', async ($, on) => {
  mock.clock(on)
  mock.store(on)
  on('session.id', () => ({ value: 'sid-narrow' }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 46, placement: 'dock' } as never,
  })
  // 16 cells: a 12-cell track and the short label.
  await ui.resize({ columns: 16, rows: 1, in: 'kw-slider' })
  expect(await ui.find({ in: 'kw-slider', text: 'Off' })).toBeDefined()

  // A whole cell lands on its own hour: cell 3 of 12 is 7h, cell 2 is 4h. (The sub-cell
  // position, where a surface reports one, is covered by the sliderPointerX helper test.)
  await ui.pointer({ type: 'down', x: 3, y: 0, button: 'left', in: 'kw-slider' })
  await ui.pointer({ type: 'up', x: 3, y: 0, button: 'left', in: 'kw-slider' })
  await ui.redraw()
  expect(await ui.find({ text: /keep-warm 7h00m/ })).toBeDefined()
  await ui.pointer({ type: 'down', x: 2, y: 0, button: 'left', in: 'kw-slider' })
  await ui.pointer({ type: 'up', x: 2, y: 0, button: 'left', in: 'kw-slider' })
  await ui.redraw()
  expect(await ui.find({ text: /keep-warm 4h00m/ })).toBeDefined()
  // The hours between cells are a key press away.
  await ui.key({ key: 'right', in: 'kw-slider' })
  await ui.key({ key: 'right', in: 'kw-slider' })
  await ui.redraw()
  expect(await ui.find({ text: /keep-warm 6h00m/ })).toBeDefined()
  // The short label leaves the time left to the prompt cache box.
  expect(await ui.find({ in: 'kw-slider', text: '6h' })).toBeDefined()

  // The arrow keys step one hour at a time.
  await ui.key({ key: 'right', in: 'kw-slider' })
  await ui.redraw()
  expect(await ui.find({ text: /keep-warm 7h00m/ })).toBeDefined()
  await ui.key({ key: 'left', in: 'kw-slider' })
  await ui.key({ key: 'left', in: 'kw-slider' })
  await ui.redraw()
  expect(await ui.find({ text: /keep-warm 5h00m/ })).toBeDefined()

  // A drag keeps the track it started on, even if the region widens mid-drag.
  await ui.pointer({ type: 'down', x: 11, y: 0, button: 'left', in: 'kw-slider' })
  await ui.resize({ columns: 38, rows: 1, in: 'kw-slider' })
  await ui.pointer({ type: 'move', x: 11, y: 0, button: 'left', in: 'kw-slider' })
  await ui.pointer({ type: 'up', x: 11, y: 0, button: 'left', in: 'kw-slider' })
  await ui.redraw()
  expect(await ui.find({ text: /keep-warm 24h00m/ })).toBeDefined()
  await ui.unmount()
})

test('mobile and vscode, without Client, render keep-warm − / + / Off fallback buttons', async ($, on) => {
  mock.clock(on)
  mock.store(on)
  on('session.id', () => ({ value: 'sid-1' }))
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({
      plugin: 'agent-deck',
      surface,
      component: 'Pane',
      requestId: 'agent-deck',
      props: { title: 'Agents', isFocused: false, bodyColumns: 40, placement: 'dock' } as never,
    })
    expect(await ui.find({ key: 'kw-slider' })).toBeUndefined()
    expect(await ui.find({ key: 'kw-dec' })).toBeDefined()
    expect(await ui.find({ key: 'kw-inc' })).toBeDefined()
    // Off shows as the value; the Off button appears only while keep-warm runs.
    expect(await ui.find({ key: 'kw-off' })).toBeUndefined()
    expect(await ui.find({ text: 'Off' })).toBeDefined()
    // Decrementing at 0 stays off.
    await ui.press({ key: 'kw-dec' } as never)
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm off/ })).toBeDefined()
    // Increment twice -> 2h.
    await ui.press({ key: 'kw-inc' } as never)
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm 1h00m/ })).toBeDefined()
    expect(await ui.find({ key: 'kw-off' })).toBeDefined()
    await ui.press({ key: 'kw-inc' } as never)
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm 2h00m/ })).toBeDefined()
    expect(await ui.find({ text: '2h' })).toBeDefined()
    // Decrement once -> 1h.
    await ui.press({ key: 'kw-dec' } as never)
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm 1h00m/ })).toBeDefined()
    // Off button stops keep-warm.
    await ui.press({ key: 'kw-off' } as never)
    await ui.redraw()
    expect(await ui.find({ text: /keep-warm off/ })).toBeDefined()
    await ui.unmount()
  }
})

test('harness args: placeholders fill in, empty ones drop their flag', () => {
  expect(tokenizeArgs(`-p {prompt} --title "two words" ''`)).toEqual(['-p', '{prompt}', '--title', 'two words', ''])
  const copilot = PRESETS.find(p => p.id === 'copilot')!
  expect(expandArgs(copilot.args, { prompt: 'fix it\nnow' })).toEqual(['-p', 'fix it\nnow', '--output-format', 'json', '--allow-all-tools'])
  expect(expandArgs(copilot.args, { prompt: 'x', model: 'gpt-6.1', session: 's1' })).toEqual([
    '-p', 'x', '--output-format', 'json', '--allow-all-tools', '--model', 'gpt-6.1', '--resume', 's1',
  ])
  expect(expandArgs('run --model={model} {prompt}', { prompt: 'x' })).toEqual(['run', 'x'])
  expect(expandArgs('--dry-run --model={model} {prompt}', { prompt: 'x' })).toEqual(['--dry-run', 'x'])
  expect(expandArgs('-p {prompt} --resume {session}', { prompt: 'x' })).toEqual(['-p', 'x'])
})

test('harness edits are checked', () => {
  const h = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  expect(harnessError(h, [])).toBeUndefined()
  expect(harnessError(h, [h])).toMatch(/already has the id/)
  expect(harnessError({ ...h, id: 'codex' }, [])).toMatch(/built-in/)
  expect(harnessError({ ...h, args: '-p' }, [])).toMatch(/\{prompt\}/)
  expect(harnessError({ ...h, command: 'copilot -p' }, [])).toMatch(/one word/)
  expect(fromPreset(PRESETS.find(p => p.id === 'copilot')!, ['copilot']).id).toBe('copilot-2')
  expect(slugId('My Agent!')).toBe('my-agent')
})

test('Copilot routing and limits use current flags, also with old saved templates', () => {
  const h = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  // Fusion model ids pass straight through as --model <id>, with no --auto-tier and no --experimental.
  expect(harnessArgs(h, { prompt: 'fix %PATH% and "$x"', model: 'hydrafusion' })).toEqual([
    '-p', 'fix %PATH% and "$x"', '--output-format', 'json', '--allow-all-tools', '--model', 'hydrafusion', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(harnessArgs({ ...h, model: 'hydrafusion' }, { prompt: 'hello' })).toEqual([
    '-p', 'hello', '--output-format', 'json', '--allow-all-tools', '--model', 'hydrafusion', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(harnessArgs({ ...h, args: '-p {prompt}', model: 'hydrafusion-max' }, { prompt: 'hello' })).toEqual([
    '-p', 'hello', '--model', 'hydrafusion-max', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(harnessArgs({ ...h, model: 'auto', autoTier: 'balance', maxAiCredits: 30 }, { prompt: 'x', autoTier: 'intelligence', maxAiCredits: 60 })).toEqual([
    '-p', 'x', '--output-format', 'json', '--allow-all-tools', '--model', 'auto', '--auto-tier', 'intelligence', '--max-ai-credits', '60', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(harnessArgs({ ...h, args: '-p {prompt}' }, { prompt: 'x', autoTier: 'hydrafusion-max' })).toEqual([
    '-p', 'x', '--model', 'auto', '--auto-tier', 'hydrafusion-max', '--experimental', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(copilotOptionsError(h, { maxAiCredits: 29 })).toMatch(/at least 30/)
  expect(copilotOptionsError(h, { maxAiCredits: NaN })).toMatch(/at least 30/)
  expect(copilotOptionsError(h, { maxAiCredits: Infinity })).toMatch(/at least 30/)
  expect(copilotOptionsError(h, { autoTier: 'two words' })).toMatch(/without spaces/)
  expect(copilotOptionsError({ ...h, model: 'gpt-5.4', autoTier: 'balance' })).toMatch(/Pick Auto/)
  expect(copilotOptionsError(h, { model: 'hydrafusion', autoTier: 'balance' })).toMatch(/Pick Auto/)
  expect(copilotOptionsError({ ...h, parser: 'claude' }, { autoTier: 'balance' })).toMatch(/Copilot harness/)
  expect(copilotOptionsError({ ...h, provider: { type: 'openai', baseUrl: 'http://localhost/v1' } }, { model: 'auto' })).toMatch(/not your own API/)
  expect(copilotOptionsError(h, { autoTier: 'future-profile', maxAiCredits: 30.5 })).toBeUndefined()
  const other = { ...fromPreset(PRESETS.find(p => p.id === 'opencode')!), model: 'hydrafusion' }
  expect(copilotOptionsError(other)).toBeUndefined()
  expect(harnessArgs(other, { prompt: 'x' })).toEqual(['run', '--format', 'json', '--model', 'hydrafusion', 'x'])
})

test('Copilot run overrides replace routing flags without changing option-shaped prompts', () => {
  const h = { ...fromPreset(PRESETS.find(p => p.id === 'copilot')!), model: 'auto', autoTier: 'balance', maxAiCredits: 30 }
  expect(harnessArgs(h, { prompt: '--model', model: 'gpt-4' })).toEqual([
    '--prompt=--model', '--output-format', 'json', '--allow-all-tools', '--model', 'gpt-4', '--max-ai-credits', '30', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(harnessArgs({ ...h, model: 'gpt-4', autoTier: undefined }, { prompt: '--usage-output-file=not-a-flag', autoTier: 'hydrafusion', usageFile: 'C:\\runs\\usage.json' })).toEqual([
    '--prompt=--usage-output-file=not-a-flag', '--output-format', 'json', '--allow-all-tools', '--model', 'auto', '--auto-tier', 'hydrafusion', '--experimental', '--max-ai-credits', '30', '--secret-env-vars=COPILOT_PROVIDER_API_KEY', '--usage-output-file', 'C:\\runs\\usage.json',
  ])
  expect(harnessArgs({ ...h, args: '--prompt {prompt}' }, { prompt: '-x', model: 'gpt-4' })).toEqual([
    '--prompt=-x', '--model', 'gpt-4', '--max-ai-credits', '30', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  const custom = { ...h, args: '-p {prompt} --model gpt-4 --auto-tier=efficiency --max-ai-credits 90 --no-experimental' }
  expect(harnessArgs(custom, { prompt: 'x', autoTier: 'hydrafusion', maxAiCredits: 30 })).toEqual([
    '-p', 'x', '--model', 'auto', '--auto-tier', 'hydrafusion', '--max-ai-credits', '30', '--experimental', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(copilotOptionsError(h, { model: 'gpt-4', autoTier: 'balance' })).toMatch(/Pick Auto/)
  expect(harnessArgs({ ...h, args: '-p {prompt} --usage-output-file=custom.json' }, { prompt: 'x', usageFile: 'ignored.json' }).filter(a => a.startsWith('--usage-output-file'))).toEqual(['--usage-output-file=custom.json'])
  expect(harnessArgs(custom, { prompt: 'x', model: 'gpt-4' })).toEqual([
    '-p', 'x', '--model', 'gpt-4', '--max-ai-credits', '30', '--no-experimental', '--secret-env-vars=COPILOT_PROVIDER_API_KEY',
  ])
  expect(harnessCommand(h, { prompt: '--usage-output-file=not-a-flag', usageFile: 'C:\\runs\\usage.json' }).usageFile).toBe('C:\\runs\\usage.json')
  expect(harnessCommand({ ...h, args: '-p {prompt} --usage-output-file={cwd}/custom.json' }, { prompt: '--usage-output-file', cwd: 'C:\\project', usageFile: 'ignored.json' }).usageFile).toBe('C:\\project/custom.json')
  expect(harnessCommand({ ...h, args: '-p {prompt} --usage-output-file first.json --usage-output-file=second.json' }, { prompt: 'x', usageFile: 'ignored.json' }).usageFile).toBe('second.json')
})

test('Copilot BYOK supports deployment mapping and Responses transport without exposing keys in argv', () => {
  const h = {
    ...fromPreset(PRESETS.find(p => p.id === 'copilot-api')!),
    model: 'gpt-5.4',
    provider: { type: 'azure' as const, baseUrl: 'https://resource.openai.azure.com', apiKey: 'test-key', wireApi: 'responses' as const, transport: 'websockets' as const, modelId: 'gpt-5.4', wireModel: 'my-deployment' },
  }
  expect(harnessError(h, [])).toBeUndefined()
  expect(providerEnv(h, h.model)).toEqual({
    COPILOT_PROVIDER_BASE_URL: 'https://resource.openai.azure.com',
    COPILOT_PROVIDER_TYPE: 'azure',
    COPILOT_PROVIDER_API_KEY: 'test-key',
    COPILOT_PROVIDER_WIRE_API: 'responses',
    COPILOT_PROVIDER_TRANSPORT: 'websockets',
    COPILOT_PROVIDER_MODEL_ID: 'gpt-5.4',
    COPILOT_PROVIDER_WIRE_MODEL: 'my-deployment',
    COPILOT_MODEL: 'gpt-5.4',
  })
  expect(harnessArgs(h, { prompt: 'x' }).includes('test-key')).toBe(false)
  expect(harnessArgs(h, { prompt: 'x' }).includes('--secret-env-vars=COPILOT_PROVIDER_API_KEY')).toBe(true)
  expect(harnessArgs({ ...h, args: '-p {prompt} --secret-env-vars=OTHER_KEY' }, { prompt: 'x' })).toEqual([
    '-p', 'x', '--secret-env-vars=OTHER_KEY,COPILOT_PROVIDER_API_KEY',
  ])
  expect(harnessArgs({ ...h, args: '-p {prompt} --secret-env-vars=COPILOT_PROVIDER_API_KEY --secret-env-vars OTHER_KEY' }, { prompt: 'x' })).toEqual([
    '-p', 'x', '--secret-env-vars=COPILOT_PROVIDER_API_KEY', '--secret-env-vars', 'OTHER_KEY,COPILOT_PROVIDER_API_KEY',
  ])
  expect(providerEnv(h, 'other-model')).toEqual({
    COPILOT_PROVIDER_BASE_URL: 'https://resource.openai.azure.com',
    COPILOT_PROVIDER_TYPE: 'azure',
    COPILOT_PROVIDER_API_KEY: 'test-key',
    COPILOT_PROVIDER_WIRE_API: 'responses',
    COPILOT_PROVIDER_TRANSPORT: 'websockets',
    COPILOT_MODEL: 'other-model',
  })
  expect(harnessError({ ...h, provider: { ...h.provider, wireApi: 'completions' } }, [])).toMatch(/WebSockets/)
})

test('a harness on its own API gets the env its CLI reads, and is checked', () => {
  const byok = fromPreset(PRESETS.find(p => p.id === 'copilot-api')!)
  expect(harnessError(byok, [])).toMatch(/base URL/)
  const h = { ...byok, model: 'qwen3-coder', provider: { type: 'openai' as const, baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-test', wireApi: 'responses' as const } }
  expect(harnessError(h, [])).toBeUndefined()
  expect(harnessError({ ...h, model: undefined }, [])).toMatch(/default model/)
  expect(providerEnv(h, 'qwen3-coder')).toEqual({
    COPILOT_PROVIDER_BASE_URL: 'https://openrouter.ai/api/v1',
    COPILOT_PROVIDER_TYPE: 'openai',
    COPILOT_PROVIDER_API_KEY: 'sk-test',
    COPILOT_PROVIDER_WIRE_API: 'responses',
    COPILOT_MODEL: 'qwen3-coder',
  })
  const anthropic = { ...h, provider: { type: 'anthropic' as const, baseUrl: 'https://api.anthropic.com/v1/', apiKey: 'k' } }
  expect(providerEnv(anthropic, h.model).COPILOT_PROVIDER_BASE_URL).toBe('https://api.anthropic.com')
  expect(providerEnv({ ...anthropic, provider: { ...anthropic.provider, baseUrl: 'https://example.com/gateway/v1' } }, h.model).COPILOT_PROVIDER_BASE_URL).toBe('https://example.com/gateway')
  expect(providerEnv({ ...anthropic, provider: { ...anthropic.provider, baseUrl: 'http://v1' } }, h.model).COPILOT_PROVIDER_BASE_URL).toBe('http://v1')
  const claude = { ...fromPreset(PRESETS.find(p => p.id === 'claude-cli')!), provider: { type: 'anthropic' as const, baseUrl: 'https://gw.example.com', apiKey: 'k' } }
  expect(harnessError(claude, [])).toBeUndefined()
  expect(providerEnv(claude)).toEqual({ ANTHROPIC_BASE_URL: 'https://gw.example.com', ANTHROPIC_API_KEY: 'k' })
  expect(harnessError({ ...claude, provider: { ...claude.provider, type: 'openai' } }, [])).toMatch(/takes an anthropic API/)
  const gemini = { ...fromPreset(PRESETS.find(p => p.id === 'gemini')!), provider: claude.provider }
  expect(harnessError(gemini, [])).toMatch(/Only Copilot and Claude Code/)
  expect(providerEnv(fromPreset(PRESETS.find(p => p.id === 'copilot')!))).toEqual({})
})

test('the edit form sets up a Copilot on its own API', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  // Settings has a visible label as well as a gear.
  const gear = (await ui.findAll({ type: 'Button' } as never)).find(b => (b as { key?: string }).key === 'h-open') as { text?: string; props?: { label?: string } } | undefined
  expect(gear?.text).toBe('⚙\uFE0E Settings')
  expect(gear?.props?.label).toBe('⚙\uFE0E Settings')
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  expect(await ui.find({ text: 'Settings' })).toBeDefined()
  await ui.select({ key: 'h-add', value: 'copilot-api' })
  await ui.redraw()
  expect(await ui.find({ text: /BYOK/ })).toBeDefined()
  await ui.press({ key: 'h-save' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /base URL/ })).toBeDefined()
  await ui.input({ key: 'h-provider-url', text: 'http://127.0.0.1:11434/v1/', kind: 'change' })
  await ui.input({ key: 'h-provider-key', text: 'sk-test', kind: 'change' })
  await ui.input({ key: 'h-provider-model-id', text: 'gpt-5.4', kind: 'change' })
  await ui.input({ key: 'h-provider-wire-model', text: 'my-deployment', kind: 'change' })
  await ui.select({ key: 'h-provider-wire', value: 'responses' })
  await ui.redraw()
  await ui.select({ key: 'h-provider-transport', value: 'websockets' })
  await ui.input({ key: 'h-model', text: 'qwen3-coder', kind: 'change' })
  await ui.redraw()
  expect(await ui.find({ text: /against http:\/\/127\.0\.0\.1:11434/ })).toBeDefined()
  await ui.press({ key: 'h-save' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /^copilot · qwen3-coder · API http:\/\/127\.0\.0\.1:11434\/v1$/ })).toBeDefined()
  await ui.press({ key: 'h-edit-copilot-api' } as never)
  await ui.redraw()
  expect((await ui.find({ key: 'h-provider-model-id' }))?.props.value).toBe('gpt-5.4')
  expect((await ui.find({ key: 'h-provider-wire-model' }))?.props.value).toBe('my-deployment')
  expect((await ui.find({ key: 'h-provider-transport' }))?.props.value).toBe('websockets')
  await ui.select({ key: 'h-provider-type', value: '' })
  await ui.redraw()
  expect(await ui.find({ key: 'h-provider-url' } as never)).toBeUndefined()
  await ui.unmount()
})

test('failed runner and model-query starts clear temporary credentials', async ($, on) => {
  mock.clock(on, { now: 10_000 })
  const harness = {
    ...fromPreset(PRESETS.find(p => p.id === 'copilot')!),
    model: 'gpt-4',
    provider: { type: 'openai' as const, baseUrl: 'https://api.example.com/v1', apiKey: 'fixture-key' },
  }
  mock.store(on, { harnesses: [harness], 'codex-enabled': false })
  on('session.id', () => ({ value: 'secret-session' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  const files = new Map<string, string>()
  const writes: { path: string; text: string }[] = []
  let denyClear: 'env' | 'query' | undefined
  let deniedClears = 0
  on('fs.write', (_$, e) => {
    const path = e.path.replace(/\\/g, '/')
    if (!e.text && (denyClear === 'env' && path.endsWith('/env.json') || denyClear === 'query' && /\/models-[^/]+\.json$/.test(path))) {
      deniedClears++
      return { deny: 'access denied' }
    }
    files.set(path, e.text)
    writes.push({ path, text: e.text })
    return { value: undefined }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(e.path.replace(/\\/g, '/')) }))
  on('fs.read', (_$, e) => {
    const text = files.get(e.path.replace(/\\/g, '/'))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: 'node not found', isStdoutTruncated: false, isStderrTruncated: false } }))
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  const run = async () => {
    try {
      return JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__agent_run', tool_use_id: 'start-1', harness: 'copilot', prompt: 'test' }))
    } catch (error) {
      return String(error)
    }
  }
  expect(await run()).toMatch(/HooksError/)
  const env = writes.find(write => write.path.endsWith('/env.json') && write.text.includes('fixture-key'))
  expect(env).toBeDefined()
  expect(files.get(env!.path)).toBe('')

  denyClear = 'env'
  expect(await run()).toMatch(/HooksError/)
  expect(deniedClears).toBe(1)
  denyClear = undefined

  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.press({ key: 'h-edit-copilot' } as never)
  await ui.redraw()
  const query = writes.find(write => /\/models-[^/]+\.json$/.test(write.path) && write.text.includes('fixture-key'))
  expect(query).toBeDefined()
  expect(files.get(query!.path)).toBe('')
  expect(await ui.find({ text: /Could not list models: node not found/ })).toBeDefined()
  denyClear = 'query'
  await ui.press({ key: 'h-models-list' } as never)
  await ui.redraw()
  expect(deniedClears).toBe(2)
  expect(await ui.find({ text: /Could not list models: Could not clear the temporary credentials.*Remove the file/ })).toBeDefined()
  await ui.unmount()
})

test('each harness has a way to list its models', () => {
  const of = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)
  expect(modelQuery(of('copilot'))).toEqual({ query: { source: 'acp', command: 'copilot' } })
  expect(modelQuery(of('opencode'))).toEqual({ query: { source: 'lines', command: 'opencode', args: ['models'] } })
  expect(PRESETS.some(p => p.id === 'codex-cli')).toBe(false)
  expect(PARSERS.some(p => p.value === 'codex')).toBe(false)
  expect('models' in (modelQuery(of('claude-cli')) ?? {})).toBe(true)
  expect(modelQuery(of('antigravity'))).toEqual({ query: { source: 'lines', command: 'agy', args: ['models'] } })
  expect(modelQuery(of('gemini'))).toBeUndefined()
  const provider = { type: 'openai' as const, baseUrl: 'http://127.0.0.1:11434/v1' }
  expect(modelQuery({ ...of('copilot'), provider })).toEqual({ query: { source: 'api', provider } })
  expect(parseModels('{"models":[{"id":"a"},{"id":"a"},{"id":"b","name":"B"}]}')).toEqual({ models: [{ id: 'a' }, { id: 'b', name: 'B' }] })
  expect(parseModels('{"error":"401"}')).toEqual({ error: '401' })
  expect(parseModels('{"models":[]}')).toEqual({ error: 'It reported no models.' })
  const spec = agentRunSpec([{ ...of('copilot'), models: [{ id: 'gpt-6-luna' }, { id: 'claude-sonnet-5.5' }] }])
  expect(spec.description).toMatch(/models gpt-6-luna, claude-sonnet-5\.5/)
})

test('the Copilot edit form saves an Auto profile and validates its credit limit', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agent Deck', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.select({ key: 'h-add', value: 'copilot' })
  await ui.redraw()
  await ui.select({ key: 'h-auto-tier', value: 'hydrafusion-max' })
  await ui.redraw()
  expect(await ui.find({ text: /--model auto --auto-tier hydrafusion-max --experimental/ })).toBeDefined()
  await ui.input({ key: 'h-max-credits', text: '29', kind: 'change' })
  await ui.press({ key: 'h-save' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /at least 30/ })).toBeDefined()
  await ui.input({ key: 'h-max-credits', text: '30', kind: 'change' })
  await ui.press({ key: 'h-save' } as never)
  await ui.redraw()
  await ui.press({ key: 'h-edit-copilot' } as never)
  await ui.redraw()
  expect((await ui.find({ key: 'h-auto-tier' }))?.props.value).toBe('hydrafusion-max')
  expect((await ui.find({ key: 'h-max-credits' }))?.props.value).toBe('30')
  await ui.unmount()
})

test('the edit form lists a harness\'s models and picks one', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agent Deck', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /Model API, or add the Copilot \(own API\) preset/ })).toBeDefined()
  await ui.select({ key: 'h-add', value: 'claude-cli' })
  await ui.redraw()
  // A fixed list fills in as the form opens: one dropdown, no extra field.
  const options = (await ui.find({ key: 'h-model-pick' }))?.props.options
  if (!Array.isArray(options)) throw new Error('Model picker has no options')
  expect(options.map((o: unknown) => o && typeof o === 'object' && 'value' in o ? o.value : undefined)).toEqual(['', 'opus', 'sonnet', 'haiku', 'claude-fable-5-2', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-opus-5-5', 'claude-sonnet-5-5', '__other__'])
  expect(await ui.find({ key: 'h-model' } as never)).toBeUndefined()
  await ui.select({ key: 'h-model-pick', value: 'claude-sonnet-5-5' })
  await ui.redraw()
  expect(await ui.find({ text: /--model claude-sonnet-5-5/ })).toBeDefined()
  await ui.select({ key: 'h-model-pick', value: '__other__' })
  await ui.redraw()
  await ui.input({ key: 'h-model', text: 'claude-next', kind: 'change' })
  await ui.redraw()
  expect(await ui.find({ text: /--model claude-next/ })).toBeDefined()
  await ui.press({ key: 'h-save' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /^claude · claude-next$/ })).toBeDefined()
  // Editing it again keeps the typed model in Other…'s field.
  await ui.press({ key: 'h-edit-claude-cli' } as never)
  await ui.redraw()
  expect((await ui.find({ key: 'h-model' }))?.props.value).toBe('claude-next')
  await ui.press({ key: 'h-cancel' } as never)
  await ui.redraw()
  // A query that fails says why, offers Try again, and leaves the field to type in.
  await ui.select({ key: 'h-add', value: 'copilot' })
  await ui.redraw()
  expect(await ui.find({ text: /Could not list models: no home directory/ })).toBeDefined()
  expect(await ui.find({ key: 'h-models-list' } as never)).toBeDefined()
  expect(await ui.find({ key: 'h-model' } as never)).toBeDefined()
  await ui.press({ key: 'h-cancel' } as never)
  await ui.redraw()
  await ui.select({ key: 'h-add', value: 'gemini' })
  await ui.redraw()
  expect(await ui.find({ text: /can't list its models/ })).toBeDefined()
  await ui.unmount()
})

test('Copilot JSON events fill a card', () => {
  const card = { id: 'c', provider: 'harness', title: 't', model: 'Copilot', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  const lines = [
    '{"type":"session.auto_mode_resolved","data":{"chosenModel":"gpt-6-luna"}}',
    '{"type":"tool.execution_start","data":{"toolCallId":"t1","toolName":"powershell","arguments":{"command":"echo hi"}}}',
    '{"type":"tool.execution_complete","data":{"toolCallId":"t1","success":true}}',
    '{"type":"assistant.message","data":{"model":"gpt-6-luna","content":"done"}}',
    '{"type":"session.usage_checkpoint","data":{"totalNanoAiu":174368250,"totalPremiumRequests":1,"accountingSnapshot":{"modelMetrics":{"gpt-6-luna":{"usage":{"inputTokens":15408,"outputTokens":23,"cacheReadTokens":0,"cacheWriteTokens":15405,"reasoningTokens":16}}}}}}',
    '{"type":"result","sessionId":"67e5","exitCode":0,"usage":{"premiumRequests":1}}',
  ]
  let final = ''
  for (const l of lines) for (const ev of parseLine('copilot', l)) ev.kind === 'final' ? (final = ev.text) : applyHarnessEvent(card, ev)
  expect(card.model).toBe('gpt-6-luna')
  expect(card.activity).toEqual([{ id: 't1', label: 'powershell echo hi', status: 'done' }])
  expect(card.output).toBe('done\n')
  expect(card.tokens).toEqual({ input: 3, output: 23, cacheRead: 0, cacheWrite: 15405, reasoning: 16 })
  expect(card.aiCredits).toBe(0.17436825)
  expect(card.sessionRef).toBe('67e5')
  expect(final).toBe('done')
})

test('Antigravity stream-json events fill a card', () => {
  const card = { id: 'a', provider: 'harness', title: 't', model: 'Antigravity', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  const lines = [
    '{"event":"init","conversation_id":"08db","init":{"model":"gemini-3.8-flash-low","cwd":"C:\\\\p","tools":["run_command"],"permission_mode":"always-proceed"}}',
    '{"event":"step_update","step_update":{"conversation_id":"08db","step_index":0,"state":"DONE","step_type":"user_input"}}',
    '{"event":"step_update","step_update":{"conversation_id":"08db","step_index":1,"state":"DONE","step_type":"agent_response","usage":{"input_tokens":8988,"output_tokens":119,"thinking_tokens":0,"cache_read_tokens":0,"total_tokens":9107}}}',
    '{"event":"step_update","step_update":{"conversation_id":"08db","step_index":2,"state":"ACTIVE","step_type":"tool","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"echo hi"}}}}',
    '{"event":"step_update","step_update":{"conversation_id":"08db","step_index":2,"state":"DONE","step_type":"tool","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"echo hi"},"output":"hi"}}}',
    '{"event":"step_update","step_update":{"conversation_id":"08db","step_index":3,"state":"ACTIVE","step_type":"tool","tool_name":"read_file","tool_info":{"name":"read_file","parameters":{"Path":"f.txt"}}}}',
    '{"event":"step_update","step_update":{"conversation_id":"08db","step_index":4,"state":"ACTIVE","step_type":"agent_response","text_delta":"It says"}}',
    '{"event":"step_update","step_update":{"conversation_id":"08db","step_index":4,"state":"DONE","step_type":"agent_response","text_delta":" hello\\n","usage":{"input_tokens":2336,"output_tokens":99,"thinking_tokens":5,"cache_read_tokens":6942,"total_tokens":2435}}}',
    '{"event":"result","result":{"conversation_id":"08db","status":"SUCCESS","response":"It says hello\\n","num_turns":1,"usage":{"input_tokens":11324,"output_tokens":218}}}',
  ]
  let final = ''
  for (const l of lines) for (const ev of parseLine('antigravity', l)) ev.kind === 'final' ? (final = ev.text) : applyHarnessEvent(card, ev)
  expect(card.model).toBe('gemini-3.8-flash-low')
  expect(card.sessionRef).toBe('08db')
  expect(card.activity).toEqual([
    { id: 'step:2', label: '$ echo hi', status: 'done' },
    { id: 'step:3', label: 'read_file f.txt', status: 'running' },
  ])
  expect(card.output).toBe('It says hello\n')
  expect(card.tokens).toEqual({ input: 11324, output: 218, cacheRead: 6942, cacheWrite: 0, reasoning: 5 })
  expect(final).toBe('It says hello\n')
})

test('an Antigravity error result shows its first line', () => {
  const evs = parseLine('antigravity', '{"event":"result","result":{"conversation_id":"","status":"ERROR","response":"","error":"invalid model selection: model nope is not recognized\\nAvailable models:\\n  Gemini 4 Neon (High)","finished_reason":"error"}}')
  expect(evs).toEqual([{ kind: 'error', text: 'invalid model selection: model nope is not recognized' }])
  const h = fromPreset(PRESETS.find(p => p.id === 'antigravity')!)
  expect(harnessArgs(h, { prompt: '-x', model: 'gemini-4-neon-high', session: 'abc' })).toEqual([
    '--output-format', 'stream-json', '--disable-slash-commands', '--dangerously-skip-permissions',
    '--model', 'gemini-4-neon-high', '--conversation', 'abc', '-p', '-x',
  ])
  expect(harnessArgs(h, { prompt: 'hi' })).toEqual(['--output-format', 'stream-json', '--disable-slash-commands', '--dangerously-skip-permissions', '-p', 'hi'])
})

test('a reloaded Copilot run rebuilds its final per-model usage from events', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'reload-session' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  const home = 'test-home'
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? home : undefined }))
  const root = `/${home}/.claude/agent-deck/harness-runs`
  const dir = `${root}/run-reload`
  const missingDir = `${root}/run-missing`
  const files: Record<string, string> = {
    [`${dir}/meta.json`]: JSON.stringify({ id: 'run-reload', harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'Reloaded run', cwd: 'project', sessionId: 'reload-session', startedAt: 9000, model: 'auto' }),
    [`${dir}/exit.txt`]: '0',
    [`${dir}/delivered.txt`]: '9500',
    [`${dir}/stderr.log`]: '',
    [`${dir}/events.jsonl`]: [
      JSON.stringify({ type: 'assistant.message', data: { content: 'Finished.' } }),
      JSON.stringify({ type: 'session.usage_checkpoint', data: { accountingSnapshot: { totalNanoAiu: 250_000_000, aiCreditsStatus: 'complete', modelMetrics: { 'fixture-model': { totalNanoAiu: 250_000_000, usage: { inputTokens: 11, outputTokens: 3 } } } } } }),
      '',
    ].join('\n'),
    [`${missingDir}/meta.json`]: JSON.stringify({ id: 'run-missing', harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'Missing subtotal', cwd: 'project', sessionId: 'reload-session', startedAt: 9000, model: 'auto' }),
    [`${missingDir}/exit.txt`]: '0',
    [`${missingDir}/delivered.txt`]: '9500',
    [`${missingDir}/stderr.log`]: '',
    [`${missingDir}/events.jsonl`]: [
      JSON.stringify({ type: 'assistant.message', data: { content: 'Finished without billing.' } }),
      JSON.stringify({ type: 'session.usage_checkpoint', data: { accountingSnapshot: { aiCreditsStatus: 'partial', modelMetrics: { 'fixture-model': { usage: { inputTokens: 11, outputTokens: 3 } } } } } }),
      '',
    ].join('\n'),
  }
  const listed: string[] = []
  on('fs.list', (_$, e) => {
    const path = e.path.replace(/\\/g, '/')
    listed.push(path)
    return { value: path.endsWith(root) ? ['run-reload', 'run-missing'].map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })) : [] }
  })
  on('fs.read', (_$, e) => {
    const path = e.path.replace(/\\/g, '/')
    const key = Object.keys(files).find(file => path.endsWith(file))
    const text = key ? files[key] : undefined
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', () => ({ value: true }))
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  expect(listed.some(path => path.endsWith(root))).toBe(true)
  await clock.advance(1000)
  await clock.advance(250)
  const result = await $.tool.call({ tool: 'mcp__agent-deck__agent_result', tool_use_id: 'result-1', id: 'run-reload' })
  const text = JSON.stringify(result)
  expect(text).toMatch(/Finished/)
  expect(text).toMatch(/0\.25 AI credits/)
  expect(text).toMatch(/fixture-model in 11 out 3/)
  const missing = await $.tool.call({ tool: 'mcp__agent-deck__agent_result', tool_use_id: 'result-2', id: 'run-missing' })
  expect(JSON.stringify(missing)).toMatch(/AI credits not reported/)
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 80, placement: 'dock' } as never,
  })
  await ui.press({ key: 't-h-run-run-missing' } as never)
  await ui.redraw()
  expect(await ui.find({ text: 'AI credits not reported' })).toBeDefined()
  await ui.unmount()
})

test('Copilot per-call, checkpoint and shutdown accounting includes every model exactly once', () => {
  const card = { id: 'c', provider: 'harness', title: 't', model: 'auto', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  const fold = (type: string, data: object, extra: object = {}) => {
    for (const event of parseLine('copilot', JSON.stringify({ type, data, ...extra }))) applyHarnessEvent(card, event)
  }
  fold('assistant.usage', { model: 'draft-model', inputTokens: 100, outputTokens: 10, cacheReadTokens: 70, copilotUsage: { totalNanoAiu: 500_000_000 }, cost: 2 })
  fold('assistant.usage', { model: 'critic-model', inputTokens: 50, outputTokens: 5, cacheWriteTokens: 40, copilotUsage: { totalNanoAiu: 250_000_000 }, cost: 1 }, { agentId: 'critic' })
  expect(card.tokens).toEqual({ input: 40, output: 15, cacheRead: 70, cacheWrite: 40, reasoning: 0 })
  expect(card.aiCredits).toBe(0.75)
  expect(card.costUsd).toBeUndefined()
  const metrics = {
    'draft-model': { totalNanoAiu: 500_000_000, usage: { inputTokens: 100, outputTokens: 10, cacheReadTokens: 70, cacheWriteTokens: 0 } },
    'critic-model': { totalNanoAiu: 250_000_000, usage: { inputTokens: 50, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 40 } },
  }
  fold('session.usage_checkpoint', { totalNanoAiu: 750_000_000, accountingSnapshot: { modelMetrics: metrics, aiCreditsStatus: 'complete', totalPremiumRequestCost: 3 } })
  fold('session.shutdown', { modelMetrics: metrics, totalNanoAiu: 750_000_000, totalPremiumRequests: 3 })
  expect(card.tokens).toEqual({ input: 40, output: 15, cacheRead: 70, cacheWrite: 40, reasoning: 0 })
  expect(card.aiCredits).toBe(0.75)
  expect(card.modelUsage?.['critic-model']?.aiCredits).toBe(0.25)
  fold('assistant.usage', { model: 'draft-model', inputTokens: 10, outputTokens: 2, copilotUsage: { totalNanoAiu: 100_000_000 } })
  expect(card.tokens.output).toBe(17)
  expect(card.aiCredits).toBe(0.85)
  fold('assistant.usage', { model: 'draft-model', inputTokens: 900, outputTokens: 900, copilotUsage: { totalNanoAiu: 1e9 } }, { checkpoint: true })
  expect(card.tokens.output).toBe(17)
  expect(card.aiCredits).toBe(0.85)
})

test('missing Copilot billing is unavailable or partial, not zero USD or free BYOK', () => {
  const card = { id: 'c', provider: 'harness', title: 't', model: 'byok', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  const fold = (type: string, data: object) => {
    for (const event of parseLine('copilot', JSON.stringify({ type, data }))) applyHarnessEvent(card, event)
  }
  fold('assistant.usage', { model: 'byok', inputTokens: 10, outputTokens: 5, isByok: true, cost: 0 })
  expect(card.aiCredits).toBeUndefined()
  expect(card.aiCreditsStatus).toBe('unavailable')
  expect(card.costUsd).toBeUndefined()
  fold('assistant.usage', { model: 'byok', inputTokens: 10, outputTokens: 5, copilotUsage: { totalNanoAiu: 200_000_000 } })
  expect(card.aiCredits).toBe(0.2)
  expect(card.aiCreditsStatus).toBe('partial')
  expect(card.modelUsage?.byok?.aiCreditsStatus).toBe('partial')
  fold('session.usage_checkpoint', { totalNanoAiu: 0, accountingSnapshot: { totalNanoAiu: 0, aiCreditsStatus: 'unavailable', modelMetrics: { byok: { totalNanoAiu: 0, usage: { inputTokens: 20, outputTokens: 10 } } } } })
  expect(card.aiCredits).toBeUndefined()
  expect(card.modelUsage?.byok?.aiCredits).toBeUndefined()
  expect(card.tokens.output).toBe(10)
  fold('session.usage_checkpoint', { totalNanoAiu: 0, accountingSnapshot: { totalNanoAiu: 0, aiCreditsStatus: 'complete' } })
  expect(card.aiCredits).toBe(0)
  expect(card.aiCreditsStatus).toBe('complete')
  expect(parseLine('copilot', '{"type":"result","exitCode":1}').some(e => e.kind === 'error')).toBe(true)
  const missing = parseLine('copilot', '{"type":"agent-deck.usage_error","data":{"message":"file missing"}}')
  expect(missing).toEqual([
    { kind: 'copilot-usage', creditsStatus: 'unavailable', isAdded: true },
    { kind: 'act', id: 'copilot-usage', label: 'Copilot usage unavailable: file missing', status: 'error' },
  ])
  for (const event of missing) applyHarnessEvent(card, event)
  expect(card.aiCredits).toBe(0)
  expect(card.aiCreditsStatus).toBe('partial')
})

test('a later Copilot subtotal without a billing status is still shown', () => {
  const card = { id: 'c', provider: 'harness', title: 't', model: 'auto', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  for (const event of parseLine('copilot', JSON.stringify({ type: 'assistant.usage', data: { model: 'm', inputTokens: 10, outputTokens: 1 } }))) applyHarnessEvent(card, event)
  expect(card.aiCreditsStatus).toBe('unavailable')
  for (const event of parseLine('copilot', JSON.stringify({
    type: 'session.usage_checkpoint',
    data: { totalNanoAiu: 250_000_000, accountingSnapshot: { modelMetrics: { m: { totalNanoAiu: 250_000_000, usage: { inputTokens: 10, outputTokens: 1 } } } } },
  }))) applyHarnessEvent(card, event)
  expect(card.aiCredits).toBe(0.25)
  expect(card.aiCreditsStatus).toBe('partial')
  expect(card.modelUsage?.m?.aiCreditsStatus).toBe('partial')
})

test('Fusion phase activities show progress and degradation without delivering drafts or counting usage twice', () => {
  const card = { id: 'c', provider: 'harness', title: 't', model: 'auto', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  const phase = { fusionId: 'f1', phaseId: 'p1', role: 'draft', model: 'draft-model' }
  const start = parseLine('copilot', JSON.stringify({ type: 'assistant.fusion_phase_started', data: phase }))
  for (const event of start) applyHarnessEvent(card, event)
  expect(card.activity[0]?.status).toBe('running')
  const completed = parseLine('copilot', JSON.stringify({ type: 'assistant.fusion_phase_completed', data: { ...phase, content: 'discard this draft', usage: { inputTokens: 500, outputTokens: 100 }, status: 'succeeded' } }))
  for (const event of completed) applyHarnessEvent(card, event)
  expect(card.activity[0]?.status).toBe('done')
  expect(card.output).toBe('')
  expect(card.tokens.output).toBe(0)
  expect(completed.some(e => e.kind === 'final')).toBe(false)
  for (const event of parseLine('copilot', JSON.stringify({ type: 'assistant.fusion_phase_failed', data: { ...phase, phaseId: 'p2', role: 'critic', reason: 'timeout' } }))) applyHarnessEvent(card, event)
  expect(card.activity[1]?.status).toBe('error')
  expect(card.activity[1]?.label).toMatch(/critic.*timeout/)
  expect(card.error).toBeUndefined()
  for (const event of parseLine('copilot', '{"type":"session.auto_tier_switch_failed","data":{"requestedAutoTier":"hydrafusion","effectiveAutoTier":"balance","reason":"unsupported"}}')) applyHarnessEvent(card, event)
  expect(card.activity[2]?.label).toMatch(/hydrafusion not used.*balance/)
})

test('OpenCode and Claude stream events parse', () => {
  const oc = parseLine('opencode', '{"type":"step_finish","sessionID":"ses_1","part":{"tokens":{"input":10,"output":5,"reasoning":0,"cache":{"read":100,"write":0}},"cost":0.01}}')
  expect(oc).toEqual([
    { kind: 'session', id: 'ses_1' },
    { kind: 'tokens', tokens: { input: 10, output: 5, cacheRead: 100, cacheWrite: 0, reasoning: 0 }, isAdded: true },
    { kind: 'cost', usd: 0.01, isAdded: true },
  ])
  const err = parseLine('opencode', '{"type":"error","sessionID":"s","error":{"name":"APIError","data":{"message":"model not available"}}}')
  expect(err[1]).toEqual({ kind: 'error', text: 'model not available' })
  const cl = parseLine('claude', '{"type":"result","session_id":"abc","result":"ok","total_cost_usd":0.2,"usage":{"input_tokens":1,"output_tokens":2,"cache_read_input_tokens":3,"cache_creation_input_tokens":4}}')
  expect(cl.find(e => e.kind === 'final')).toEqual({ kind: 'final', text: 'ok' })
  expect(parseLine('text', 'hello')).toEqual([{ kind: 'text', text: 'hello' }])
  expect(parseLine('copilot', 'not json')).toEqual([])
})

test('the Harnesses view adds, edits and switches off a harness', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /No other harness yet/ })).toBeDefined()
  await ui.select({ key: 'h-add', value: 'copilot' })
  await ui.redraw()
  expect(await ui.find({ text: /allow-all-tools/ })).toBeDefined()
  await ui.input({ key: 'h-model', text: 'gpt-6.1', kind: 'change' })
  await ui.redraw()
  expect(await ui.find({ text: /--model gpt-6\.1/ })).toBeDefined()
  await ui.press({ key: 'h-save' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /^copilot · gpt-6\.1$/ })).toBeDefined()
  await ui.press({ key: 'h-toggle-copilot' } as never)
  await ui.redraw()
  expect((await ui.findAll({ type: 'Button' } as never)).some(b => (b as { key?: string; text?: string }).key === 'h-toggle-copilot' && (b as { text?: string }).text === 'Off')).toBe(true)
  await ui.press({ key: 'h-edit-copilot' } as never)
  await ui.redraw()
  await ui.input({ key: 'h-id', text: 'codex', kind: 'change' })
  await ui.redraw()
  await ui.press({ key: 'h-save' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /built-in Codex harness/ })).toBeDefined()
  await ui.unmount()
})

test('cache TTL follows the Claude Code rules', () => {
  expect(ttlFor({ isMetered: false })).toBe(3_600_000)
  expect(ttlFor({ isMetered: true })).toBe(300_000)
  expect(ttlFor({ isMetered: true, settingTtl: '1h' })).toBe(3_600_000)
  expect(ttlFor({ isMetered: false, envTtl: '5m', settingTtl: '1h' })).toBe(300_000)
  expect(ttlFor({ isMetered: false, force5m: '1', envTtl: '1h' })).toBe(300_000)
  expect(ttlFor({ isMetered: true, enable1h: '1' })).toBe(3_600_000)
})

test('usage bars are thick SVG on the desktop', async ($, on) => {
  expect(barSvg(53, '#3FB950')).toContain('width="530"')
  expect(barSvg(0, '#3FB950')).not.toContain('#3FB950')
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  expect(await ui.find({ text: /Codex/ })).toBeDefined()
  await ui.unmount()
})

test('codex exec JSON events fill a card', () => {
  const card = { id: 'c', provider: 'harness', title: 't', model: 'Codex', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  const lines = [
    '{"type":"thread.started","thread_id":"01a1"}',
    '{"type":"item.started","item":{"id":"item_1","type":"command_execution","command":"pwsh -NoProfile -Command \'rg -n x\'","status":"in_progress"}}',
    '{"type":"item.completed","item":{"id":"item_1","type":"command_execution","command":"pwsh -NoProfile -Command \'rg -n x\'","exit_code":1,"status":"failed"}}',
    '{"type":"item.completed","item":{"id":"item_2","type":"agent_message","text":"All good."}}',
    '{"type":"turn.completed","usage":{"input_tokens":1000,"cached_input_tokens":800,"cache_write_input_tokens":0,"output_tokens":50,"reasoning_output_tokens":10}}',
  ]
  let final = ''
  for (const l of lines) for (const ev of parseLine('codex', l)) ev.kind === 'final' ? (final = ev.text) : applyHarnessEvent(card, ev)
  expect(card.sessionRef).toBe('01a1')
  expect(card.activity).toEqual([{ id: 'item_1', label: '$ rg -n x', status: 'error' }])
  expect(card.tokens).toEqual({ input: 200, output: 50, cacheRead: 800, cacheWrite: 0, reasoning: 10 })
  expect(final).toBe('All good.')
})

test('the built-in Codex toggles on and off from the harness row and Codex settings view', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  // The "Add a harness" preset picker no longer offers Codex.
  const addSelect = (await ui.find({ key: 'h-add' })) as { props?: { options?: { value: string; label: string }[] } } | undefined
  expect(addSelect?.props?.options?.length).toBeGreaterThan(0)
  expect(addSelect?.props?.options?.some(o => o.value === 'codex-cli' || o.label === 'Codex')).toBe(false)
  // The mount runs no session.start: the switch starts at its default, off.
  expect(await ui.find({ text: /^codex.* · off$/ })).toBeDefined()
  await ui.press({ key: 'cx-toggle' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /^codex.* · off$/ })).toBeUndefined()
  // Opening the Codex view shows a single On/Off toggle (no Custom harness mode).
  await ui.press({ key: 'cx-edit' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /Edit ● Codex/ })).toBeDefined()
  expect(await ui.find({ key: 's-tab-harnesses' })).toBeUndefined()
  expect(await ui.find({ key: 'cx-mode' })).toBeUndefined()
  expect(await ui.find({ text: /Custom harness/ })).toBeUndefined()
  expect(await ui.find({ key: 'cx-find' })).toBeDefined()
  expect(await ui.find({ key: 'cx-update' })).toBeDefined()
  expect((await ui.findAll({ type: 'Button' } as never)).some(b => (b as { key?: string; text?: string }).key === 'cx-toggle' && (b as { text?: string }).text === 'On')).toBe(true)
  // Toggling Off inside the Codex view turns the built-in Codex off.
  await ui.press({ key: 'cx-toggle' } as never)
  await ui.redraw()
  expect((await ui.findAll({ type: 'Button' } as never)).some(b => (b as { key?: string; text?: string }).key === 'cx-toggle' && (b as { text?: string }).text === 'Off')).toBe(true)
  await ui.press({ key: 'cx-done' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /^codex.* · off$/ })).toBeDefined()
  // Toggling back On from inside the Codex view turns it back on.
  await ui.press({ key: 'cx-edit' } as never)
  await ui.redraw()
  await ui.press({ key: 'cx-toggle' } as never)
  await ui.redraw()
  expect((await ui.findAll({ type: 'Button' } as never)).some(b => (b as { key?: string; text?: string }).key === 'cx-toggle' && (b as { text?: string }).text === 'On')).toBe(true)
  await ui.press({ key: 'cx-done' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /^codex.* · off$/ })).toBeUndefined()
  await ui.unmount()
})

test('stored codex-cli and codex-parser harnesses are dropped on load', async ($, on) => {
  const copilot = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  const legacyCodexCli = {
    id: 'codex-cli',
    name: 'Codex',
    color: '#10A37F',
    command: 'codex',
    args: 'exec --json {prompt}',
    parser: 'codex' as const,
    isEnabled: true,
    preset: 'codex-cli',
  }
  const legacyCodexParser = {
    id: 'my-codex',
    name: 'My Codex',
    color: '#10A37F',
    command: 'codex',
    args: 'exec --json {prompt}',
    parser: 'codex' as const,
    isEnabled: true,
  }
  const cleaned = storedHarnesses([legacyCodexCli, legacyCodexParser, copilot])
  expect(cleaned?.map(h => h.id)).toEqual(['copilot'])
  // A route pointing at a dropped codex-cli harness reports a plain missing-harness reason.
  expect(routeProblem({ target: 'codex-cli' }, cleaned ?? [], true)).toBe('there is no harness "codex-cli"')

  mock.clock(on)
  mock.store(on, { harnesses: [legacyCodexCli, legacyCodexParser, copilot], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-drop' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const registered: { name: string; inputSchema?: { properties?: { harness?: { enum?: string[] } } } }[] = []
  on('tool.register', (_$, e, next) => {
    registered.push(e as { name: string; inputSchema?: { properties?: { harness?: { enum?: string[] } } } })
    return next(e)
  })
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  // agent_run only lists surviving harnesses, not the dropped codex-cli entries.
  const agentRun = [...registered].reverse().find(t => t.name === 'agent_run')
  expect(agentRun?.inputSchema?.properties?.harness?.enum).toEqual(['copilot'])

  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  expect(await ui.find({ key: 'h-copilot' })).toBeDefined()
  expect(await ui.find({ key: 'h-codex-cli' })).toBeUndefined()
  expect(await ui.find({ key: 'h-my-codex' })).toBeUndefined()
  await ui.unmount()
})

test('Copilot AI credits become a meter', () => {
  const r = copilotLimits({
    token_based_billing: true,
    quota_reset_date_utc: '2026-11-01T00:00:00.000Z',
    quota_snapshots: {
      chat: { unlimited: true, entitlement: 0, remaining: 0, percent_remaining: 100 },
      premium_interactions: { unlimited: false, entitlement: 1500, remaining: 870, percent_remaining: 58 },
    },
  })
  expect(r?.windows).toEqual([{ label: 'mo', name: 'Monthly AI credits', percent: 42, resetsAt: Date.parse('2026-11-01T00:00:00.000Z') }])
  expect(r?.plan).toBe('630 of 1500 AI credits')
  const billed = copilotLimits({
    token_based_billing: true,
    quota_snapshots: { premium_interactions: { unlimited: false, entitlement: 1500, remaining: 1287.5, credits_used: 212.5, percent_remaining: 85.8 } },
  })
  expect(billed?.plan).toBe('213 of 1500 AI credits')
  expect(copilotLimits({ token_based_billing: true, quota_snapshots: { premium_interactions: { entitlement: 1500, remaining: 1000, credits_used: 0 } } })?.plan).toBe('0.00 of 1500 AI credits')
  const legacy = copilotLimits({ token_based_billing: false, quota_snapshots: { premium_interactions: { entitlement: 300, remaining: 200 } } })
  expect(legacy).toBeUndefined()
  expect(parseLine('copilot', '{"type":"result","usage":{"premiumRequests":10}}')).toEqual([])
  expect(copilotLimits({ quota_snapshots: { premium_interactions: { unlimited: true } } })).toBeUndefined()
  expect(copilotLimits({})).toBeUndefined()
})

test('Copilot run totals arrive as AI credits', () => {
  const card = { id: 'c', provider: 'harness', title: 't', model: 'Copilot', status: 'done', startedAt: 0, output: '', isThinking: false, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  for (const ev of parseLine('copilot', '{"type":"session.shutdown","data":{"accountingSnapshot":{"totalNanoAiu":5550862450.0}}}')) applyHarnessEvent(card, ev)
  expect(card.aiCredits).toBe(5.55086245)
  expect(fmtCredits(5.550862)).toBe('5.6')
  expect(fmtCredits(0.174)).toBe('0.17')
  expect(fmtCredits(1341.3)).toBe('1341')
  expect(fmtCredits(0.001234567)).toBe('0.001234567')
  expect(fmtCredits(0.000000001)).toBe('0.000000001')
  expect(fmtCredits(0.0000000001)).toBe('<0.000000001')
  expect(fmtCredits(0)).toBe('0.00')
})

test('every Claude window shows, Enterprise spend limits too', () => {
  const ws = claudeLimits([
    { kind: 'spend_limit', percentUsed: 37.5, resetsAt: '2026-12-01T00:00:00Z' },
    { kind: 'seven_day', percentUsed: 12 },
    { kind: 'seven_day_opus', percentUsed: 4 },
    { kind: 'five_hour', percentUsed: 20 },
    { kind: 'monthly_usage', percentUsed: 9 },
  ])
  expect(ws.map(w => [w.label, w.name, w.percent])).toEqual([
    ['5h', '5-hour limit', 20],
    ['7d', 'Weekly limit', 12],
    ['Opus', 'Weekly Opus limit', 4],
    ['$', 'Spend limit', 37.5],
    ['monthly usage', 'Monthly usage limit', 9],
  ])
  expect(ws[3]?.resetsAt).toBe(Date.parse('2026-12-01T00:00:00Z'))
})

test('Copilot Fusion is offered, and a fallback shows', () => {
  const copilot = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  const ids = withFusion(copilot, [{ id: 'gpt-6-luna' }, { id: 'hydrafusion' }]).map(m => m.id)
  expect(ids).toEqual(['auto', 'hydrafusion', 'hydrafusion-max', 'gpt-6-luna'])
  expect(withFusion({ ...copilot, provider: { type: 'openai', baseUrl: 'https://openrouter.ai/api/v1' } }, [{ id: 'x' }]).map(m => m.id)).toEqual(['x'])
  expect(withFusion(fromPreset(PRESETS.find(p => p.id === 'opencode')!), [{ id: 'x' }]).map(m => m.id)).toEqual(['x'])
  const card = { id: 'c', provider: 'harness', title: 't', model: 'Copilot', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  const lines = [
    JSON.stringify({
      type: 'session.fusion_route_failed',
      data: {
        attemptId: 'f1:route',
        reason: 'transport',
        errorMessage:
          'fusion routing transport failed: Fusion plan request failed: status=403 body={"error":"sku_not_eligible","message":"Model fusion is not available for the user\'s Copilot plan."}\n',
        fallbackModel: 'gpt-5.6-luna',
      },
    }),
    '{"type":"assistant.fusion_phase_started","data":{"pattern":"single","model":"gpt-5.6-luna"}}',
  ]
  for (const l of lines) for (const ev of parseLine('copilot', l)) applyHarnessEvent(card, ev)
  expect(card.model).toBe('gpt-5.6-luna')
  expect(card.activity).toEqual([{ id: 'f1:route', label: "Fusion not used: Model fusion is not available for the user's Copilot plan. Fell back to gpt-5.6-luna.", status: 'error' }])
})

test('meters show by the choice made', () => {
  const used = new Set(['claude', 'codex'] as const)
  expect(isMeterShown({ mode: 'all', selected: [] }, 'copilot', used)).toBe(true)
  expect(isMeterShown({ mode: 'session', selected: [] }, 'copilot', used)).toBe(false)
  expect(isMeterShown({ mode: 'session', selected: [] }, 'codex', used)).toBe(true)
  expect(isMeterShown({ mode: 'selected', selected: ['copilot'] }, 'copilot', used)).toBe(true)
  expect(isMeterShown({ mode: 'selected', selected: ['copilot'] }, 'claude', used)).toBe(false)
})

test('only a base URL off the Anthropic API counts as a gateway', () => {
  expect(isGatewayUrl(undefined)).toBe(false)
  expect(isGatewayUrl('https://api.anthropic.com')).toBe(false)
  expect(isGatewayUrl('https://api.anthropic.com/')).toBe(false)
  expect(isGatewayUrl('https://llm-gateway.example.com')).toBe(true)
})

test('the meter choice is set in the Harnesses view', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.press({ key: 's-tab-meters' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /Usage meters/ })).toBeDefined()
  await ui.select({ key: 'm-mode', value: 'selected' })
  await ui.redraw()
  await ui.press({ key: 'm-claude' } as never)
  await ui.redraw()
  const buttons = (await ui.findAll({ type: 'Button' } as never)) as { key?: string; text?: string }[]
  expect(buttons.find(b => b.key === 'm-claude')?.text).toBe('Claude ·')
  expect(buttons.find(b => b.key === 'm-copilot')?.text).toBe('Copilot ✓')
  await ui.unmount()
})

test('picks the newest Codex CLI, or the one set by hand', async () => {
  expect(compareVersions('0.170.0', '0.99.9')).toBeGreaterThan(0)
  expect(compareVersions('0.160.1', '0.166.0')).toBeLessThan(0)
  expect(compareVersions('1.0.0-alpha.1', '1.0.0')).toBeLessThan(0)
  const find = {
    candidates: [
      { path: 'C:/Programs/OpenAI/Codex/bin/codex.exe', version: '0.160.1', models: ['gpt-6.1-sol'] },
      { path: 'C:/npm/codex.cmd', version: '0.170.0', models: ['gpt-6.2-sol', 'gpt-6.1-sol'] },
      { path: 'C:/broken/codex.exe', error: 'spawn EPERM' },
    ],
    latest: '0.171.0',
  }
  expect(pickCodex(find)?.path).toBe('C:/npm/codex.cmd')
  expect(pickCodex({ ...find, override: 'C:/Programs/OpenAI/Codex/bin/codex.exe' })?.version).toBe('0.160.1')
  expect(pickCodex({ ...find, override: 'C:/broken/codex.exe' })).toBeUndefined()
  expect(codexUpdateNote(pickCodex(find), '0.171.0')).toContain('npm i -g @openai/codex@latest')
  expect(codexUpdateNote(pickCodex(find), '0.170.0')).toBeUndefined()
  expect(codexBinaryLabel('C:/npm/codex.cmd', '0.170.0')).toBe('codex-cli 0.170.0 · C:/npm/codex.cmd')
})

test('refuses a model the chosen Codex does not know, before starting', async () => {
  const old = { path: 'C:/old/codex.exe', version: '0.160.1', models: ['gpt-6.1-sol'] }
  const find = { candidates: [old], latest: '0.170.0' }
  const problem = codexModelProblem('gpt-6.2-sol', find, old)
  expect(problem).toContain('Codex 0.160.1 (C:/old/codex.exe) does not know the model "gpt-6.2-sol"')
  expect(problem).toContain('Codex 0.170.0 is out')
  expect(codexModelProblem('gpt-6.1-sol', find, old)).toBeUndefined()
  // No list, or a custom provider: nothing to check against.
  expect(codexModelProblem('gpt-6.2-sol', find, { ...old, models: [] })).toBeUndefined()
  expect(codexModelProblem('llama3', find, old, 'ollama')).toBeUndefined()
})

test('a failed Codex run reports the real error, not just its exit code', async () => {
  const body = JSON.stringify({ type: 'error', status: 400, error: { type: 'invalid_request_error', message: "The 'gpt-6.2-sol' model is not supported when using Codex with a ChatGPT account.", code: 'model_not_found' } })
  const events = [
    JSON.stringify({ type: 'thread.started', thread_id: 't1' }),
    JSON.stringify({ type: 'turn.started' }),
    JSON.stringify({ type: 'error', message: body }),
    JSON.stringify({ type: 'turn.failed', error: { message: body } }),
  ].join('\n')
  const stderr = '2026-11-19T06:28:50.840939Z ERROR rmcp::transport::worker: worker quit with fatal: HTTP 403\n'
  expect(codexFailure(events, stderr, 1)).toBe(
    "The 'gpt-6.2-sol' model is not supported when using Codex with a ChatGPT account. (model_not_found) [HTTP 400]",
  )
  expect(codexErrorText('plain text')).toBe('plain text')
  expect(codexFailure('', '2026-11-19T06:28:50Z ERROR codex_core: helper_unknown_error: setup refresh had errors\n', 1)).toBe(
    'codex_core: helper_unknown_error: setup refresh had errors',
  )
  expect(codexFailure('', stderr, 1)).toBe('codex exited 1 with no error output')
})

test('a long Codex tool call shows as running, and a quiet card says it may be stuck', async () => {
  const card = newCodexCard('codex-thread-x', 'Codex', 0, { threadId: 'x', isExternal: true })
  const f = 'x'
  applyToCard(card, { t: 'task', f, ts: 1000, state: 'running' })
  applyToCard(card, { t: 'act', f, ts: 1001, id: 'call_1', label: 'cua_repl.js Checking apps', status: 'running' })
  expect(card.isThinking).toBe(false)
  applyToCard(card, { t: 'act', f, ts: 1002, id: 'call_1', label: 'cua_repl.js', status: 'error' })
  // The call's output line closes it, but does not hide that it failed.
  applyToCard(card, { t: 'act', f, ts: 1003, id: 'call_1', status: 'done' })
  expect(card.activity.find(a => a.id === 'call_1')?.status).toBe('error')
  // An output line for a call never shown adds nothing.
  applyToCard(card, { t: 'act', f, ts: 1004, id: 'call_unknown', status: 'done' })
  expect(card.activity.length).toBe(1)
  applyToCard(card, { t: 'act', f, ts: 1005, id: 'call_2', label: 'exec text(ALL_TOOLS)', status: 'running' })
  applyToCard(card, { t: 'beat', f, ts: 2000 })
  expect(staleFor(card, 2000 + 60_000)).toBeUndefined()
  expect(staleFor(card, 2000 + 16 * 60_000)).toBe(16 * 60_000)
  card.status = 'done'
  expect(staleFor(card, 2000 + 16 * 60_000)).toBeUndefined()
})

// ---------- task routing ----------

const routedCopilot = () => ({ ...fromPreset(PRESETS.find(p => p.id === 'copilot')!), model: 'gpt-6-luna' })

test('task routing: stored values, routes that can run, and the note', () => {
  expect(loadRouting(undefined)).toEqual(DEFAULT_ROUTING)
  expect(loadRouting({ isOn: true, routes: [{ task: 'Code Review', target: 'copilot', model: 'x' }, { task: 'code-review', target: 'y' }, { task: 3 }] })).toEqual({
    isOn: true,
    routes: [{ task: 'code-review', target: 'copilot', model: 'x' }],
  })
  const hs = [routedCopilot(), { ...fromPreset(PRESETS.find(p => p.id === 'antigravity')!), isEnabled: false }]
  const routing = {
    isOn: true,
    routes: [
      { task: 'review', target: 'copilot', model: 'claude-opus-5-5' },
      { task: 'implement', target: 'codex' },
      { task: 'research', target: 'antigravity' },
      { task: 'ui', target: 'claude', model: 'opus' },
      { task: 'image', target: '' },
    ],
  }
  expect(routeProblem(routing.routes[2]!, hs, true)).toBe('Antigravity is switched off')
  expect(routeProblem(routing.routes[1]!, hs, false)).toBe('the built-in Codex is off')
  const routes = routedTasks(routing, hs, true)
  expect(routes.map(r => r.task)).toEqual(['review', 'implement', 'ui'])
  expect(routedTasks({ ...routing, isOn: false }, hs, true)).toEqual([])
  const note = routingNote(routes)!
  expect(note).toMatch(/review \(reviewing a diff, branch or pull request\): agent_run with task "review" \(Copilot, model claude-opus-5-5\)/)
  expect(note).toMatch(/implement \(writing or changing code\): the codex tool \(not `codex exec` through a shell, so the run shows in Agent Deck\)\./)
  expect(note).toMatch(/ui \(UI and visual design\): a Claude subagent \(the Agent tool, model opus\)/)
  expect(routingNote([])).toBeUndefined()
  expect(routingContext(note, undefined)).toBe(note)
  expect(routingContext(note, note)).toBeUndefined()
  expect(routingContext(undefined, note)).toBe(ROUTING_OFF_NOTE)
  expect(routingContext(undefined, undefined)).toBeUndefined()

  const spec = agentRunSpec(hs.filter(h => h.isEnabled), routes)
  const props = (spec.inputSchema as { properties: Record<string, { enum?: string[] }>; required: string[] })
  expect(props.properties.task?.enum).toEqual(['review'])
  expect(props.required).toEqual(['prompt'])
  expect(spec.description).toMatch(/review → copilot claude-opus-5-5/)
  expect((agentRunSpec(hs, []).inputSchema as { required: string[] }).required).toEqual(['harness', 'prompt'])
})

test('task routing: agent_run picks the harness and model from the task', () => {
  const hs = [routedCopilot()]
  const routing = { isOn: true, routes: [{ task: 'review', target: 'copilot', model: 'claude-opus-5-5' }, { task: 'implement', target: 'codex', model: 'gpt-6' }, { task: 'ui', target: 'claude' }] }
  expect(resolveRun({ task: 'review' }, routing, hs, true)).toEqual({ harness: 'copilot', model: 'claude-opus-5-5' })
  expect(resolveRun({ task: 'review', model: 'gpt-6-luna' }, routing, hs, true)).toEqual({ harness: 'copilot', model: 'gpt-6-luna' })
  expect(resolveRun({ task: 'review', harness: 'opencode' }, routing, hs, true)).toEqual({ harness: 'opencode', model: undefined })
  expect(resolveRun({ harness: 'copilot' }, routing, hs, true)).toEqual({ harness: 'copilot', model: undefined })
  expect(resolveRun({ task: 'implement' }, routing, hs, true)).toEqual({ error: expect.stringMatching(/use the codex tool with model gpt-6/) })
  expect(resolveRun({ task: 'ui' }, routing, hs, true)).toEqual({ error: expect.stringMatching(/use the Agent tool\./) })
  expect(resolveRun({ task: 'implement' }, routing, hs, false)).toEqual({ error: expect.stringMatching(/built-in Codex is off.*ask before/) })
  expect(resolveRun({ task: 'docs' }, routing, hs, true)).toEqual({ error: expect.stringMatching(/No route for the task "docs"/) })
  expect(resolveRun({ task: 'review' }, { ...routing, isOn: false }, hs, true)).toEqual({ error: expect.stringMatching(/task routing is off/) })
})

test('task routing: the note goes with the first prompt, again after a compaction, and an off note follows', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [routedCopilot()], 'codex-enabled': false, routing: { isOn: true, routes: [{ task: 'review', target: 'copilot' }] } })
  on('session.id', () => ({ value: 'sid-route' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const seen: (readonly string[] | undefined)[] = []
  on('prompt.submit', (_$, e) => {
    seen.push(e.context)
    return { text: e.text }
  })
  on('session.compact', (_$, e) => ({ messages: (e as { messages?: unknown[] }).messages ?? [] }) as never)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const send = (text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
  await send('review my branch')
  await send('and then?')
  expect(seen[0]?.join('\n')).toMatch(/task routing is on[\s\S]*agent_run with task "review" \(Copilot\)/)
  expect(seen[1] ?? []).toEqual([])

  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'summary', toolUses: [] }] } as never)
  await send('after compaction')
  expect(seen[2]?.join('\n')).toMatch(/task routing is on/)

  const r = await $.command.run({ command: 'agent-deck', args: 'routing off', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  expect(JSON.stringify(r)).toMatch(/Task routing is off/)
  await send('now off')
  expect(seen[3]).toEqual([ROUTING_OFF_NOTE])
  await send('still off')
  expect(seen[4] ?? []).toEqual([])

  const status = await $.command.run({ command: 'agent-deck', args: 'routing on', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  expect(JSON.stringify(status)).toMatch(/review: Copilot/)
  const denied = JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__agent_run', tool_use_id: 'r-1', task: 'docs', prompt: 'write docs' } as never).catch(e => String(e)))
  expect(denied).toMatch(/No route for the task/)
})

test('the Task routing section switches routing and picks an agent per task', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [routedCopilot()] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.press({ key: 's-tab-routing' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /Task routing/ })).toBeDefined()
  expect(await ui.find({ text: /^Off: Claude places work as usual/ })).toBeDefined()
  await ui.select({ key: 'r-target-review', value: 'copilot' })
  await ui.redraw()
  await ui.press({ key: 'r-toggle' } as never)
  await ui.redraw()
  expect((await ui.findAll({ type: 'Button' } as never)).some(b => (b as { key?: string; text?: string }).key === 'r-toggle' && (b as { text?: string }).text === 'On')).toBe(true)
  expect(await ui.find({ text: /^On: Claude hands each kind of task/ })).toBeDefined()
  await ui.input({ key: 'r-add', text: 'Write Tests', kind: 'submit' } as never)
  await ui.redraw()
  expect(await ui.find({ key: 'r-target-write-tests' })).toBeDefined()
  await ui.press({ key: 'r-remove-image' } as never)
  await ui.redraw()
  expect(await ui.find({ key: 'r-target-image' })).toBeUndefined()
  expect(await ui.find({ text: /Add the built-in task: image/ })).toBeDefined()
  await ui.unmount()
})

test('withDefaultTasks puts each missing built-in task back in its built-in place', () => {
  const old = [{ task: 'implement', target: 'copilot' }, { task: 'review', target: 'codex' }, { task: '3d', hint: '3D', target: 'codex' }]
  const out = withDefaultTasks(old)
  expect(out.map(r => r.task)).toEqual(['planning', 'implement', 'review', 'research', 'image', 'ui', '3d'])
  expect(out[1]).toEqual(old[0])
  expect(withDefaultTasks(out)).toEqual(out)
  expect(DEFAULT_ROUTING.routes[0].task).toBe('planning')
})

test('a routed planning task tells Claude to relay its questions and resume the same planner', () => {
  const note = routingNote([{ kind: 'codex', task: 'planning' }, { kind: 'claude', task: 'implement' }])!
  expect(note).toContain('- planning (planning a change before it is built')
  expect(note).toContain(PLANNING_LOOP)
  expect(PLANNING_LOOP).toMatch(/AskUserQuestion/)
  expect(PLANNING_LOOP).toMatch(/`resume` set to the report's thread id/)
  expect(PLANNING_LOOP).toMatch(/SendMessage/)
  expect(routingNote([{ kind: 'claude', task: 'implement' }])).not.toContain('Planning:')
})

test('a routed harness with a model list offers its models in the Task routing table', async ($, on) => {
  mock.clock(on)
  const agy = { ...fromPreset(PRESETS.find(p => p.id === 'antigravity')!), models: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }] }
  mock.store(on, { harnesses: [agy], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-1' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.press({ key: 's-tab-routing' } as never)
  await ui.redraw()
  await ui.select({ key: 'r-target-research', value: 'antigravity' })
  await ui.redraw()
  expect(await ui.find({ key: 'r-model-research' })).toBeDefined()
  await ui.select({ key: 'r-model-research', value: 'gemini-4-neon-high' })
  await ui.redraw()
  expect(((await ui.find({ key: 'r-model-research' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('gemini-4-neon-high')
  expect(await ui.find({ key: 'h-done' })).toBeDefined()
  await ui.unmount()
})

test('routed tasks offer named Claude models, the Codex model list and a harness list', () => {
  expect(routeModelChoices('claude', undefined).map(c => c.label)).toEqual(['Fable 5.2', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'])
  expect(routeModelChoices('claude', undefined).map(c => c.value)).toEqual(['fable', 'opus', 'sonnet', 'haiku'])
  expect(routeModelChoices('codex', undefined, ['gpt-6.1-terra'])).toEqual([{ value: 'gpt-6.1-terra', label: 'gpt-6.1-terra' }])
  const agy = { ...fromPreset(PRESETS.find(p => p.id === 'antigravity')!), models: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }] }
  expect(routeModelChoices('antigravity', agy)).toEqual([{ value: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', detail: 'gemini-4-neon-high' }])
  const copilot = { ...fromPreset(PRESETS.find(p => p.id === 'copilot')!), models: withFusion({ parser: 'copilot' }, []) }
  expect(routeModelChoices('copilot', copilot)[0]).toEqual({ value: 'auto', label: 'Auto', detail: 'auto · picks a model per prompt' })
})

test('the routing switch sits next to Settings in the main view', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-1' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  const label = async (key: string) => ((await ui.findAll({ type: 'Button' } as never)) as { key?: string; text?: string }[]).find(b => b.key === key)?.text
  expect(await label('r-toggle-main')).toBe('⇄ Routing off')
  await ui.press({ key: 'r-toggle-main' } as never)
  await ui.redraw()
  expect(await label('r-toggle-main')).toBe('⇄ Routing on')
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.press({ key: 's-tab-routing' } as never)
  await ui.redraw()
  expect(await label('r-toggle')).toBe('On')
  await ui.unmount()
})

const AGY_QUOTA = {
  groups: [
    {
      name: 'Gemini Models',
      buckets: [
        { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.9842, reset_time: '2026-11-27T13:51:35Z' },
        { id: 'gemini-5h', window: '5h', remaining_fraction: 0.9758, reset_time: '2026-11-20T18:51:35Z' },
      ],
    },
    { name: 'Claude and GPT models', buckets: [{ id: '3p-5h', window: '5h', remaining_fraction: 1, reset_time: '2026-11-20T19:54:37Z' }] },
    { name: 'Gemini 4 Argon', buckets: [{ id: 'gemini-argon-wtu-weekly', window: 'weekly', remaining_fraction: 0.5 }] },
  ],
}

test("Antigravity's quota summary becomes used-percent meters per model group", () => {
  expect(agyLimits(AGY_QUOTA)).toEqual([
    { label: 'Gemini 7d', name: 'Gemini · Weekly limit', percent: 1.6, resetsAt: Date.parse('2026-11-27T13:51:35Z'), group: 'gemini', span: '7d' },
    { label: 'Gemini 5h', name: 'Gemini · 5-hour limit', percent: 2.4, resetsAt: Date.parse('2026-11-20T18:51:35Z'), group: 'gemini', span: '5h' },
    { label: 'Claude & GPT 5h', name: 'Claude & GPT · 5-hour limit', percent: 0, resetsAt: Date.parse('2026-11-20T19:54:37Z'), group: 'other', span: '5h' },
    { label: 'Gemini 4 Argon 7d', name: 'Gemini 4 Argon · Weekly limit', percent: 50, resetsAt: undefined, group: 'argon', span: '7d' },
  ])
  expect(agyLimits({})).toEqual([])
  expect(agyLimits({ groups: [{ name: 'X', buckets: [{ window: '5h' }] }] })).toEqual([])
})

test('an Antigravity harness brings its usage meters into the pane, and says why with Retry when a reading fails', async ($, on) => {
  const clock = mock.clock(on)
  mock.store(on, { harnesses: [fromPreset(PRESETS.find(p => p.id === 'antigravity')!)], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-agy' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  const quotaCalls: string[][] = []
  let answer: unknown = { error: 'agy said no' }
  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[]; command?: string[] }).argv ?? (e as { command?: string[] }).command ?? []
    if (argv.some(a => a.endsWith('agy-quota.mjs'))) {
      quotaCalls.push(argv.slice(2))
      return { value: { exitCode: 0, stdout: JSON.stringify(answer), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  await ui.redraw()
  expect(quotaCalls[0]).toEqual(['agy'])
  expect(await ui.find({ text: /^Antigravity$/ })).toBeDefined()
  expect(await ui.find({ text: 'Live reading failed: agy said no' })).toBeDefined()
  answer = { quota: AGY_QUOTA }
  await ui.press({ key: 'lim-agy-retry' } as never)
  await clock.settle()
  await ui.redraw()
  expect(await ui.find({ text: /Live reading failed/ })).toBeUndefined()
  expect(await ui.find({ text: /^Antigravity$/ })).toBeDefined()
  expect(await ui.find({ text: /Gemini · Weekly limit/ })).toBeDefined()
  // Basic, the default view, shows Gemini's windows only; the switch on Antigravity's title row shows more.
  expect(await ui.find({ text: /Gemini 4 Argon · Weekly limit/ })).toBeUndefined()
  await ui.select({ key: 'lim-agy-view', value: 'gemini' })
  await ui.redraw()
  expect(await ui.find({ text: /Gemini 4 Argon · Weekly limit/ })).toBeDefined()
  expect(await ui.find({ text: /Claude & GPT · 5-hour limit/ })).toBeUndefined()
  // A later failure keeps the last reading and says so.
  answer = { error: 'offline' }
  await clock.advance(10 * 60_000)
  await ui.redraw()
  expect(quotaCalls.length).toBe(3)
  expect(await ui.find({ text: 'Live reading failed: offline' })).toBeDefined()
  expect(await ui.find({ text: /Gemini · Weekly limit/ })).toBeDefined()
  await ui.unmount()
})

// ---------- persisting cards across restarts ----------

const sampleCard = (overrides: Partial<AgentCard>): AgentCard => ({
  id: 'card-1',
  provider: 'codex',
  title: 'Review branch',
  model: 'gpt-6.1-sol',
  status: 'done',
  startedAt: 1000,
  output: '',
  isThinking: false,
  activity: [],
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 },
  ...overrides,
})

test('saved cards merge, trim, prune entries older than 3 days, and restore statuses', () => {
  const now = 10 * 86_400_000
  const old = sampleCard({ id: 'old-card', title: 'Old session card' })
  const other = sampleCard({ id: 'other-card', title: 'Other session card' })
  const big = sampleCard({ id: 'big-card', output: 'x'.repeat(200) })
  const stored = {
    'sid-old': { savedAt: now - CARD_TTL_MS - 1, cards: [old] },
    'sid-other': { savedAt: now - 60_000, cards: [other] },
    'sid-bad': { savedAt: 'nope', cards: [old] },
  }
  const merged = mergeSavedCards(stored, 'sid-1', [sampleCard({ id: 'c1' }), big], now, { maxCards: 1, maxOutput: 50 })
  expect(Object.keys(merged).sort()).toEqual(['sid-1', 'sid-other'])
  expect(merged['sid-1']?.savedAt).toBe(now)
  expect(merged['sid-1']?.cards.map(c => c.id)).toEqual(['big-card'])
  expect(merged['sid-1']?.cards[0]?.output.length).toBe(50)

  expect(loadSessionCards(merged, 'sid-other').map(c => c.id)).toEqual(['other-card'])
  expect(loadSessionCards(merged, 'sid-missing')).toEqual([])
  expect(loadSessionCards(null, 'sid-1')).toEqual([])

  const runningClaude = sampleCard({ id: 'cl-1', provider: 'claude', status: 'running', isThinking: true })
  // Fresh start (new process): running Claude subagent becomes aborted.
  expect(restoreCard(runningClaude, now)).toMatchObject({ status: 'aborted', isThinking: false, endedAt: now })
  // Hot reload (same process): running Claude subagent keeps running.
  const keptClaude = restoreCard(runningClaude, now, CARD_STALE_MS, true)
  expect(keptClaude).toMatchObject({ status: 'running', isThinking: true })
  expect(keptClaude.endedAt).toBeUndefined()
  expect(restoreCard({ ...runningClaude, status: 'done' }, now).status).toBe('done')

  const staleExt = sampleCard({ id: 'codex-t1', provider: 'codex', isExternal: true, status: 'running', isThinking: true, lastEventAt: now - CARD_STALE_MS - 1000 })
  expect(restoreCard(staleExt, now)).toMatchObject({ status: 'aborted', isThinking: false, endedAt: now - CARD_STALE_MS - 1000 })
  expect(restoreCard(staleExt, now, CARD_STALE_MS, true)).toMatchObject({ status: 'aborted', isThinking: false, endedAt: now - CARD_STALE_MS - 1000 })

  const freshExt = sampleCard({ id: 'codex-t2', provider: 'codex', isExternal: true, status: 'running', lastEventAt: now - 30_000 })
  expect(restoreCard(freshExt, now).status).toBe('running')

  const managedRun = sampleCard({ id: 'codex-run-r1', provider: 'codex', runId: 'r1', status: 'running', lastEventAt: now - CARD_STALE_MS - 1000 })
  expect(restoreCard(managedRun, now).status).toBe('running')
})

test('saving cards writes the session to the store and prunes entries older than 3 days', async ($, on) => {
  const startNow = 10 * 86_400_000
  const clock = mock.clock(on, { now: startNow })
  const otherCard = sampleCard({ id: 'codex-other', provider: 'codex', isExternal: true, title: 'Other session work', status: 'done', startedAt: startNow - 60_000, endedAt: startNow - 30_000 })
  const expiredCard = sampleCard({ id: 'codex-expired', title: 'Expired work' })
  const store = new Map<string, unknown>(Object.entries({
    harnesses: [],
    'codex-enabled': false,
    cards: {
      'sid-expired': { savedAt: startNow - CARD_TTL_MS - 1000, cards: [expiredCard] },
      'sid-other': { savedAt: startNow - 60_000, cards: [otherCard] },
    },
  }))
  on('store.get', (_$, e) => ({ value: store.get(e.key) }))
  on('store.set', (_$, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_$, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  on('session.id', () => ({ value: 'sid-keep' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'agent-keep' }))

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({
    tool_use_id: 't-keep', prompt: 'scan', description: 'Inspect routes', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  await clock.advance(250)

  expect(store.has('cards')).toBe(false)
  expect(store.has('cards:sid-expired')).toBe(false)
  const index = store.get('cards-index') as Record<string, { savedAt: number; bytes: number }>
  expect(Object.keys(index).sort()).toEqual(['sid-keep', 'sid-other'])
  const savedKeep = store.get('cards:sid-keep') as { savedAt: number; cards: AgentCard[] }
  expect(savedKeep.cards.map(c => [c.id, c.title, c.status])).toEqual([
    ['agent-keep', 'Explore · Inspect routes', 'running'],
  ])
})

test('a reopened session restores its saved cards after a restart, aborts stale ones, and hides other sessions', async ($, on) => {
  const startNow = 10 * 86_400_000
  const restartNow = startNow + 5 * 60_000
  mock.clock(on, { now: restartNow })
  const claudeRunning = sampleCard({ id: 'agent-keep', provider: 'claude', title: 'Explore · Inspect routes', model: 'claude-haiku-5-5', status: 'running', startedAt: startNow, isThinking: true })
  const extDone = sampleCard({ id: 'codex-th-done', provider: 'codex', isExternal: true, threadId: 'th-done', title: 'Review diff via Bash', model: 'gpt-6.1-sol', status: 'done', startedAt: startNow, endedAt: startNow + 2000, lastEventAt: startNow + 2000 })
  const extStale = sampleCard({ id: 'codex-th-stale', provider: 'codex', isExternal: true, threadId: 'th-stale', title: 'Abandoned Codex exec', model: 'gpt-6.1-sol', status: 'running', startedAt: startNow, lastEventAt: startNow + 1000, isThinking: true })
  const otherCard = sampleCard({ id: 'codex-other', provider: 'codex', isExternal: true, title: 'Other session work', status: 'done', startedAt: startNow, endedAt: startNow + 500 })
  mock.store(on, {
    harnesses: [],
    'codex-enabled': false,
    cards: {
      'sid-keep': { savedAt: startNow + 2000, cards: [claudeRunning, extDone, extStale] },
      'sid-other': { savedAt: startNow + 500, cards: [otherCard] },
    },
  })
  on('session.id', () => ({ value: 'sid-keep' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  // Fresh test starts with an empty agents atom, simulating an app restart.
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 80, placement: 'dock' } as never,
  })
  // All 3 cards came back as finished (the running Claude card and stale external Codex card became aborted).
  expect(await ui.find({ text: /Finished · 3/ })).toBeDefined()
  expect(await ui.find({ text: /Review diff via Bash/ })).toBeDefined()
  expect(await ui.find({ text: /Inspect routes/ })).toBeDefined()
  expect(await ui.find({ text: /Abandoned Codex exec/ })).toBeDefined()
  expect(await ui.find({ text: /Other session work/ })).toBeUndefined()
  // The two aborted cards show the ■ glyph and the word; the done external Codex card shows ✓.
  expect((await ui.findAll({ type: 'Text', text: /^Stopped$/ })).length).toBe(2)
  expect((await ui.findAll({ type: 'Text', text: /^■$/ })).length).toBe(2)
  expect((await ui.findAll({ type: 'Text', text: /^✓$/ })).length).toBe(1)
  await ui.unmount()

  // The band above the prompt confirms nothing is left spinning as running.
  const band = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isWorking: false, maxRows: 3, bodyColumns: 100, scroll: { offset: 0, bodyRows: 3 }, view: {} },
  })
  expect(await band.find({ text: /no agents running/ })).toBeDefined()
  await band.unmount()
})

test('a hot reload keeps a running Claude subagent running, and late events revive or finish an aborted one', async ($, on) => {
  const startNow = 10 * 86_400_000
  const clock = mock.clock(on, { now: startNow })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-reload-claude' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'agent-live' }))
  on('turn.complete', () => ({ text: '' }))

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({
    tool_use_id: 't-live', prompt: 'edit repo', description: 'Refactor parser', subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  await clock.advance(60_000)

  // Hot reload: session.start runs again while the agents atom still holds the running card.
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 80, placement: 'dock' } as never,
  })
  expect(await ui.find({ text: /Refactor parser/ })).toBeDefined()
  expect(await ui.find({ key: 'now-agent-live' })).toBeDefined()
  expect(await ui.find({ text: /^■$/ })).toBeUndefined()

  // The real turn.complete arrives later and marks it done.
  await clock.advance(120_000)
  await $.turn.complete({ agentId: 'agent-live', answer: 'all done', reason: 'end_turn', durationMs: 180_000, isAborted: false } as never)
  await clock.advance(250)
  await ui.redraw()
  expect(await ui.find({ text: /Finished · 1/ })).toBeDefined()
  expect(await ui.find({ text: /^✓$/ })).toBeDefined()
  await ui.unmount()
})

test('turn.complete finishes an aborted Claude card without touching done cards, and turn.step/tool.call revive aborted ones', async ($, on) => {
  const startNow = 20 * 86_400_000
  const restartNow = startNow + 5 * 60_000
  const clock = mock.clock(on, { now: restartNow })
  const agentFinish = sampleCard({ id: 'agent-finish', provider: 'claude', title: 'Explore · Finish me', model: 'claude-haiku-5-5', status: 'running', startedAt: startNow })
  const agentStep = sampleCard({ id: 'agent-step', provider: 'claude', title: 'Explore · Step me', model: 'claude-haiku-5-5', status: 'running', startedAt: startNow })
  const agentTool = sampleCard({ id: 'agent-tool', provider: 'claude', title: 'Explore · Tool me', model: 'claude-haiku-5-5', status: 'running', startedAt: startNow })
  const agentDone = sampleCard({ id: 'agent-done', provider: 'claude', title: 'Explore · Already done', model: 'claude-haiku-5-5', status: 'done', startedAt: startNow, endedAt: startNow + 10_000 })
  mock.store(on, {
    harnesses: [],
    'codex-enabled': false,
    cards: { 'sid-revive': { savedAt: startNow + 10_000, cards: [agentFinish, agentStep, agentTool, agentDone] } },
  })
  on('session.id', () => ({ value: 'sid-revive' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* (_$, e) {
    yield { kind: 'text', text: 'still working', index: 0 } as never
    return { turnId: e.turnId, index: e.index, answer: 'still working', toolUses: [], stopReason: 'end_turn' }
  })
  on('tool.call', () => ({ result: 'ok' }) as never)

  // Loaded from store (empty atom): the three running Claude cards start as aborted.
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  // 1. turn.complete on an aborted Claude card marks it done; on an already-done card does nothing.
  await clock.advance(10_000)
  await $.turn.complete({ agentId: 'agent-finish', answer: 'finished', reason: 'end_turn', durationMs: 60_000, isAborted: false } as never)
  await $.turn.complete({ agentId: 'agent-done', answer: '', reason: 'error', durationMs: 60_000, isAborted: false } as never)

  // 2. turn.step revives an aborted Claude card back to running.
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, agentId: 'agent-step', model: 'claude-haiku-5-5', messageCount: 2 })) {
    // consume stream
  }

  // 3. tool.call revives an aborted Claude card back to running.
  await $.tool.call({ agentId: 'agent-tool', tool: 'Read', tool_use_id: 'tu-revive', file_path: 'README.md' } as never)
  await clock.advance(250)

  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 80, placement: 'dock' } as never,
  })
  // Two cards are running (agent-step and agent-tool), two are finished as done (agent-finish and agent-done).
  expect(await ui.find({ key: 'now-agent-step' })).toBeDefined()
  expect(await ui.find({ key: 'now-agent-tool' })).toBeDefined()
  expect((await ui.findAll({ type: 'Text', text: /^Now$/ })).length).toBe(2)
  expect(await ui.find({ text: /still working/ })).toBeDefined()
  expect(await ui.find({ text: /Finished · 2/ })).toBeDefined()
  expect((await ui.findAll({ type: 'Text', text: /^✓$/ })).length).toBe(2)
  expect(await ui.find({ text: /^■$/ })).toBeUndefined()
  expect(await ui.find({ text: /^✗$/ })).toBeUndefined()
  await ui.unmount()
})

test('restored harness run cards are not duplicated when loadHarnessRuns reloads them from disk', async ($, on) => {
  const now = 20_000
  const clock = mock.clock(on, { now })
  const savedExternal = sampleCard({ id: 'codex-th-1', provider: 'codex', isExternal: true, threadId: 'th-1', title: 'Bash Codex review', status: 'done', startedAt: 10_000, endedAt: 15_000 })
  const savedHarness = sampleCard({ id: 'h-run-run-1', provider: 'harness', harness: 'antigravity', providerName: 'Antigravity', runId: 'run-1', title: 'Agy research', model: 'gemini', status: 'done', startedAt: 11_000, endedAt: 16_000, output: 'stale copy' })
  mock.store(on, {
    harnesses: [],
    'codex-enabled': false,
    cards: { 'sid-mix': { savedAt: now - 1000, cards: [savedExternal, savedHarness] } },
  })
  on('session.id', () => ({ value: 'sid-mix' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  const root = '/test-home/.claude/agent-deck/harness-runs'
  const dir = `${root}/run-1`
  const files: Record<string, string> = {
    [`${dir}/meta.json`]: JSON.stringify({ id: 'run-1', harness: 'antigravity', name: 'Antigravity', color: '#3186FF', parser: 'antigravity', title: 'Agy research', cwd: 'project', sessionId: 'sid-mix', startedAt: 11_000, model: 'gemini' }),
    [`${dir}/exit.txt`]: '0',
    [`${dir}/delivered.txt`]: '17000',
    [`${dir}/stderr.log`]: '',
    [`${dir}/events.jsonl`]: JSON.stringify({ event: 'step_update', step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'Fresh from disk' } }) + '\n',
  }
  on('fs.list', (_$, e) => {
    const p = e.path.replace(/\\/g, '/')
    return { value: p.endsWith(root) ? [{ name: 'run-1', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] : [] }
  })
  on('fs.read', (_$, e) => {
    const p = e.path.replace(/\\/g, '/')
    const key = Object.keys(files).find(f => p.endsWith(f))
    return key ? { value: files[key]! } : { deny: 'not found' }
  })
  on('fs.exists', () => ({ value: true }))

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.advance(1000)
  await clock.advance(250)

  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 80, placement: 'dock' } as never,
  })
  expect(await ui.find({ text: /Finished · 2/ })).toBeDefined()
  expect(await ui.find({ text: /Bash Codex review/ })).toBeDefined()
  await ui.press({ key: 't-h-run-run-1' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /Fresh from disk/ })).toBeDefined()
  await ui.unmount()
})

test('delivered.txt reads as nothing yet, delivered, or a claim another copy holds', () => {
  expect(readDeliveryMark(undefined)).toEqual({ state: 'none' })
  expect(readDeliveryMark('')).toEqual({ state: 'none' })
  expect(readDeliveryMark('1763700000000')).toEqual({ state: 'delivered' })
  expect(readDeliveryMark(deliveryClaim('abc-1', 5000))).toEqual({ state: 'claimed', token: 'abc-1', at: 5000 })
  expect(isDeliveryTaken({ state: 'delivered' }, 0)).toBe(true)
  expect(isDeliveryTaken({ state: 'none' }, 0)).toBe(false)
  expect(isDeliveryTaken({ state: 'claimed', token: 'x', at: 1000 }, 1000 + DELIVERY_CLAIM_TTL_MS - 1)).toBe(true)
  // A copy that stopped mid-delivery leaves an old claim: another may take it over.
  expect(isDeliveryTaken({ state: 'claimed', token: 'x', at: 1000 }, 1000 + DELIVERY_CLAIM_TTL_MS)).toBe(false)
})

test("a finished run's report is claimed before it is handed over, and a run another copy claimed is left alone", async ($, on) => {
  const start = 50_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-deliver' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const root = 'test-home/.claude/agent-deck/harness-runs'
  const files = new Map<string, string>()
  for (const id of ['run-a', 'run-b', 'run-c']) {
    files.set(`${root}/${id}/meta.json`, JSON.stringify({ id, harness: 'antigravity', name: 'Antigravity', color: '#3186FF', parser: 'antigravity', title: `job ${id}`, cwd: 'project', sessionId: 'sid-deliver', startedAt: start - 5000 }))
    files.set(`${root}/${id}/exit.txt`, '0')
    files.set(`${root}/${id}/events.jsonl`, JSON.stringify({ event: 'step_update', step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: `report of ${id}` } }) + '\n')
  }
  // run-b: another copy of agent-deck is handing it over right now.
  files.set(`${root}/run-b/delivered.txt`, deliveryClaim('other-copy', start))
  // The kit hands paths over absolute: a file is known by the end of its path.
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root) ? ['run-a', 'run-b', 'run-c'].map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })) : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  on('fs.write', (_$, e) => {
    const path = key(e.path)
    // run-c: another copy claims it in the same moment as this one.
    files.set(path, path.endsWith('run-c/delivered.txt') && e.text.startsWith('claim ') ? deliveryClaim('other-copy', start) : e.text)
    return { value: undefined }
  })
  const submits: { text: string; mark?: string }[] = []
  on('prompt.submit', (_$, e) => {
    submits.push({ text: e.text, mark: files.get(`${root}/run-a/delivered.txt`) })
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 10; i++) await clock.advance(500)


  expect(submits.map(s => s.text.match(/run (run-\w)/)?.[1])).toEqual(['run-a'])
  // The claim was on disk while the report went in, so another copy would have left it alone.
  expect(submits[0]?.mark).toMatch(/^claim \S+ \d+$/)
  expect(readDeliveryMark(files.get(`${root}/run-a/delivered.txt`))).toEqual({ state: 'delivered' })

  // The other copies finish handing theirs over; nothing goes out a second time.
  files.set(`${root}/run-b/delivered.txt`, String(start + 1000))
  files.set(`${root}/run-c/delivered.txt`, String(start + 1000))
  for (let i = 0; i < 6; i++) await clock.advance(500)
  expect(submits.length).toBe(1)
})

test('agent_run with a task reads the stored routing, also before session.start has loaded it', async ($, on) => {
  mock.clock(on, { now: 70_000 })
  mock.store(on, { harnesses: [routedCopilot()], 'codex-enabled': false, routing: { isOn: true, routes: [{ task: 'review', target: 'copilot', model: 'claude-opus-5-5' }] } })
  on('session.id', () => ({ value: 'sid-reload' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('fs.write', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  const started: string[][] = []
  on('process.run', (_$, e) => {
    started.push([...((e as { argv?: string[] }).argv ?? [])])
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  // No session.start: a reloaded copy of the mod can get the call before it has read its settings.
  const r = JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__agent_run', tool_use_id: 'route-1', task: 'review', prompt: 'review the branch' } as never))
  expect(r).not.toMatch(/routing is off/)
  expect(r).toMatch(/Copilot run \S+ started in the background \(model claude-opus-5-5\)/)
  expect(started.some(argv => argv.some(a => a.endsWith('/bin/run.mjs')))).toBe(true)
})

// ---------- effort levels, model names, usage limits, the top row ----------

const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)

test('each CLI gets its own effort flag in front of the prompt, and only one it takes', () => {
  expect(harnessArgs(preset('antigravity'), { prompt: 'go', effort: 'high' })).toEqual([
    '--output-format', 'stream-json', '--disable-slash-commands', '--dangerously-skip-permissions', '--effort', 'high', '-p', 'go',
  ])
  expect(harnessArgs(preset('copilot'), { prompt: 'go', effort: 'xhigh' }).slice(0, 4)).toEqual(['--reasoning-effort', 'xhigh', '-p', 'go'])
  expect(harnessArgs(preset('claude-cli'), { prompt: 'go', effort: 'max' })).toEqual(['--effort', 'max', '-p', 'go', '--output-format', 'stream-json', '--verbose'])
  expect(harnessArgs(preset('opencode'), { prompt: 'go', effort: 'high' })).toEqual(['run', '--format', 'json', '--variant', 'high', 'go'])
  // Gemini's CLI has none, and a level a CLI doesn't list is left out.
  expect(harnessArgs(preset('gemini'), { prompt: 'go', effort: 'high' })).toEqual(['-p', 'go', '--output-format', 'stream-json', '--yolo'])
  expect(harnessArgs(preset('claude-cli'), { prompt: 'go', effort: 'none' })).not.toContain('--effort')
  // An effort already in the arguments is replaced, and {effort} places it where the arguments say.
  expect(harnessArgs({ ...preset('claude-cli'), args: '-p {prompt} --effort low' }, { prompt: 'go', effort: 'high' })).toEqual(['--effort', 'high', '-p', 'go'])
  const custom = { ...preset('custom'), command: 'mycli', args: '{prompt} --think {effort}' }
  expect(harnessArgs(custom, { prompt: 'go', effort: 'high' })).toEqual(['go', '--think', 'high'])
  expect(harnessArgs(custom, { prompt: 'go' })).toEqual(['go'])
  expect(harnessEfforts(preset('copilot'))).toEqual(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
  expect(harnessEfforts(preset('cursor'))).toEqual([])
  expect(effortProblem(preset('gemini'), 'high')).toMatch(/Gemini's CLI takes no effort setting/)
  expect(effortProblem(preset('antigravity'), 'ultra')).toMatch(/takes effort low, medium, high, xhigh, max/)
  expect(effortProblem(preset('antigravity'), 'high')).toBeUndefined()
})

test('a route keeps its effort, the note names it, and agent_run with the task applies it', () => {
  const agy = preset('antigravity')
  const hs = [agy, preset('gemini')]
  expect(routeEffortChoices('codex', undefined)).toEqual({ levels: CODEX_EFFORTS })
  expect(routeEffortChoices('claude', undefined)).toEqual({ levels: SUBAGENT_EFFORTS })
  expect(routeEffortChoices('gemini', hs[1])).toEqual({ reason: "Gemini's CLI has none." })
  expect(routeEffortChoices('', undefined)).toBeUndefined()
  const routing = loadRouting({
    isOn: true,
    routes: [
      { task: 'ui', target: 'antigravity', model: 'claude-opus-5-5-high', effort: 'high' },
      { task: 'implement', target: 'codex', model: 'gpt-6', effort: 'xhigh' },
      { task: 'research', target: 'claude', model: 'opus', effort: 'max' },
      { task: 'review', target: 'gemini', effort: 'high' },
    ],
  })
  expect(routing.routes[0]).toEqual({ task: 'ui', target: 'antigravity', model: 'claude-opus-5-5-high', effort: 'high' })
  const routes = routedTasks(routing, hs, true)
  const note = routingNote(routes)!
  expect(note).toMatch(/agent_run with task "ui" \(Antigravity, model claude-opus-5-5-high, effort high\)\./)
  expect(note).toMatch(/the codex tool \(not `codex exec` through a shell, so the run shows in Agent Deck\), model gpt-6, effort xhigh\./)
  expect(note).toMatch(/a Claude subagent \(the Agent tool, model opus, effort max\)\./)
  // Gemini takes no effort, so a stale pick isn't passed on.
  expect(note).toMatch(/agent_run with task "review" \(Gemini\)\./)
  expect(resolveRun({ task: 'ui' }, routing, hs, true)).toEqual({ harness: 'antigravity', model: 'claude-opus-5-5-high', effort: 'high' })
  expect(resolveRun({ task: 'ui', effort: 'low' }, routing, hs, true)).toEqual({ harness: 'antigravity', model: 'claude-opus-5-5-high', effort: 'low' })
  expect(resolveRun({ task: 'ui', harness: 'gemini' }, routing, hs, true)).toEqual({ harness: 'gemini', model: undefined, effort: undefined })
  expect(resolveRun({ task: 'implement' }, routing, hs, true)).toEqual({ error: expect.stringMatching(/use the codex tool with model gpt-6 and effort xhigh/) })
  expect(resolveRun({ task: 'research' }, routing, hs, true)).toEqual({ error: expect.stringMatching(/use the Agent tool with model opus and effort max/) })
  const spec = agentRunSpec(hs, routes)
  expect(spec.description).toMatch(/ui → antigravity claude-opus-5-5-high effort high/)
  expect(spec.description).toMatch(/antigravity \(Antigravity, effort low\|medium\|high\|xhigh\|max\)/)
  expect((spec.inputSchema as { properties: Record<string, unknown> }).properties.effort).toBeDefined()
})

test('a Claude Code harness saved by an older version offers the newest models; one on its own API keeps its list', () => {
  const old = [{ id: 'claude-opus-5-5', name: 'Opus 5.5' }]
  const cli = { ...preset('claude-cli'), models: old }
  const own = { ...cli, provider: { type: 'anthropic', baseUrl: 'https://example.test' } }
  const [a, b] = storedHarnesses([cli, own] as never)!
  expect(a!.models!.map(m => m.id)).toContain('claude-opus-5-6')
  expect(a!.models!.map(m => m.id)).toContain('claude-sonnet-5-6')
  expect(b!.models).toEqual(old)
})

test('a card shows its model by the name the model pickers use', () => {
  const agy = { ...preset('antigravity'), models: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }] }
  expect(cardModelName({ provider: 'harness', harness: 'antigravity', model: 'gemini-4-neon-high' }, [agy])).toBe('Gemini 4 Neon (High)')
  expect(cardModelName({ provider: 'harness', harness: 'antigravity', model: 'gemini-9' }, [agy])).toBe('gemini-9')
  expect(cardModelName({ provider: 'claude', model: 'claude-opus-5-6' }, [])).toBe('Opus 5.6')
  expect(cardModelName({ provider: 'claude', model: 'claude-opus-5-5' }, [])).toBe('Opus 5.5')
  expect(cardModelName({ provider: 'harness', harness: 'claude-cli', model: 'claude-haiku-5-5' }, [preset('claude-cli')])).toBe('Haiku 5.5')
  expect(cardModelName({ provider: 'codex', model: 'gpt-6.1-sol' }, [agy])).toBe('gpt-6.1-sol')
})

test('a usage reading says how old it is, a window past its reset says reset since this reading, and live errors stay short and safe', () => {
  const now = 10 * 3_600_000
  expect(readingAge(undefined, now)).toBeUndefined()
  expect(readingAge(now - 5 * 60_000, now)).toBeUndefined()
  expect(readingAge(now - 5 * 60_000, now, true)).toBe('updated 5m ago')
  expect(readingAge(now - 3 * 3_600_000, now)).toBe('updated 3h ago')
  const past = { label: '5h', percent: 14, resetsAt: now - 60_000 }
  const live = { label: '7d', percent: 80, resetsAt: now + 2 * 3_600_000 }
  expect(isResetPast(past, now)).toBe(true)
  expect(resetNote(past, now)).toBe('reset since this reading')
  expect(resetNote(live, now)).toBe('resets in 2h')
  expect(resetNote({ label: 'x', percent: 1 }, now)).toBeUndefined()
  expect(limitSummary([{ name: 'Codex', windows: [past, live] }, { name: 'Copilot', windows: [past] }], now)).toEqual([
    { name: 'Codex', percent: 80 },
    { name: 'Copilot', percent: undefined },
  ])

  expect(codexLiveError('request timed out after 20s')).toBe('timed out')
  expect(codexLiveError('ENOENT codex')).toBe('no codex CLI found')
  expect(codexLiveError('not logged in Bearer secret-token-12345')).toBe('not logged in')
  const longErr = codexLiveError(`bad gateway Bearer abcdefghij123456 sk-secretkey1234567890 ${'x'.repeat(120)}`)
  expect(longErr.length).toBeLessThanOrEqual(80)
  expect(longErr.includes('abcdefghij')).toBe(false)
  expect(longErr.includes('sk-secretkey')).toBe(false)

  expect(parseCodexLimitsOutput('', 0, '')).toEqual({ liveError: 'no answer from Codex' })
  expect(parseCodexLimitsOutput(JSON.stringify({ error: 'not logged in' }), 0, '')).toEqual({ liveError: 'not logged in' })
  const parsedFallback = parseCodexLimitsOutput(
    JSON.stringify({ ts: 1000, source: 'rollout', liveError: 'timed out', limits: { windows: [{ minutes: 300, percent: 10 }] } }),
    0,
    '',
  )
  expect(parsedFallback.reading?.source).toBe('rollout')
  expect(parsedFallback.liveError).toBe('timed out')
})

test('usage meters put Claude first, then the rest alphabetically, and newer Codex readings win', () => {
  expect(METER_PROVIDERS.map(m => m.id)).toEqual(['claude', 'antigravity', 'codex', 'copilot'])
  expect(
    orderMeters([
      { name: 'Zed' },
      { name: 'Codex' },
      { name: 'Copilot' },
      { name: 'Claude' },
      { name: 'Antigravity' },
      { name: 'Bedrock' },
    ]).map(m => m.name),
  ).toEqual(['Claude', 'Antigravity', 'Bedrock', 'Codex', 'Copilot', 'Zed'])

  // A live reading wins over an older rollout reading; a newer rollout reading updates it.
  expect(shouldTakeCodexLimits(undefined, undefined, 1000, 'rollout')).toBe(true)
  expect(shouldTakeCodexLimits(1000, 'rollout', 2000, 'live')).toBe(true)
  expect(shouldTakeCodexLimits(2000, 'live', 1000, 'rollout')).toBe(false)
  expect(shouldTakeCodexLimits(2000, 'live', 2000, 'rollout')).toBe(false)
  expect(shouldTakeCodexLimits(2000, 'rollout', 2000, 'live')).toBe(true)
  expect(shouldTakeCodexLimits(2000, 'live', 3000, 'rollout')).toBe(true)
})

type TestEngine = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[0]

const mountPane = ($: TestEngine, bodyColumns = 50) =>
  $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns, placement: 'dock' } as never,
  })

test('the top row holds keep-warm, Routing and Settings in that order, above the prompt cache', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-top' }))
  on('env.get', () => ({ value: undefined }))
  const ui = await mountPane($, 44)
  const order = (await ui.findAll({})).map(e => (e as { key?: string }).key).filter(k => ['kw-slider', 'r-toggle-main', 'h-open', 'cache'].includes(k ?? ''))
  expect(order).toEqual(['kw-slider', 'r-toggle-main', 'h-open', 'cache'])
  // A narrow pane labels the slider with ♨ alone, so it shares the row with both buttons.
  expect(await ui.find({ text: '♨\uFE0E' })).toBeDefined()
  expect(await ui.find({ text: '♨\uFE0E Keep warm' })).toBeUndefined()
  expect(await ui.find({ text: /keep-warm off · drag the ♨\uFE0E slider above/ })).toBeDefined()
  await ui.unmount()
  // A wide one spells it out.
  const wide = await mountPane($, 72)
  expect(await wide.find({ text: '♨\uFE0E Keep warm' })).toBeDefined()
  await wide.unmount()
})

test('usage limits fold into one line, switch views, and Refresh reads them live, Codex too', async ($, on) => {
  const now = Date.UTC(2026, 10, 21, 12)
  const clock = mock.clock(on, { now })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-limits' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  let claudePercent = 40
  on('session.usage', () => ({
    value: { startedAt: now, context: { tokens: 0 }, rateLimits: [{ kind: 'five_hour', percentUsed: claudePercent, resetsAt: new Date(now + 3_600_000).toISOString() }] } as never,
  }))
  // Codex's last rollout reading is three hours old, from before its 5-hour window reset.
  const old = { windows: [{ minutes: 300, percent: 14, resetsAt: now - 30 * 60_000 }, { minutes: 10080, percent: 80, resetsAt: now + 86_400_000 }], plan: 'plus' }
  const oldTs = now - 3 * 3_600_000
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: `${JSON.stringify({ t: 'limits', ts: oldTs, limits: old, source: 'rollout' })}\n` } as never
    return { value: { exitCode: 0 } } as never
  })
  let liveReady = false
  const asked: string[][] = []
  on('process.run', async (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/codex-limits.mjs'))) {
      asked.push(argv.slice(2))
      if (!liveReady) {
        return { value: { exitCode: 0, stdout: JSON.stringify({ ts: oldTs, limits: old, source: 'rollout', liveError: 'not logged in' }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      }
      await clock.sleep(1000)
      const fresh = { windows: [{ minutes: 300, percent: 30, resetsAt: now + 4 * 3_600_000 }, { minutes: 10080, percent: 81, resetsAt: now + 86_400_000 }], plan: 'plus' }
      return { value: { exitCode: 0, stdout: JSON.stringify({ ts: now, limits: fresh, source: 'live' }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const ui = await mountPane($)
  // Fallback case: shows age without "from last session", past window shows 0% dimmed with "reset since this reading", and one failure line with Retry.
  expect(asked.length).toBe(1)
  expect(asked[0]).toEqual(['C:\\Users\\me/.codex/sessions', 'codex'])
  expect(await ui.find({ text: /Codex · plus · updated 3h ago/ })).toBeDefined()
  expect(await ui.find({ text: /from last session/ })).toBeUndefined()
  const resetEl = await ui.find({ type: 'Text', text: 'reset since this reading' })
  expect(resetEl).toBeDefined()
  expect((resetEl as { props?: { dimColor?: boolean; color?: string } } | undefined)?.props?.dimColor).toBe(true)
  expect((resetEl as { props?: { color?: string } } | undefined)?.props?.color).toBeUndefined()
  const zeroEl = await ui.find({ type: 'Text', text: /^0%$/ })
  expect(zeroEl).toBeDefined()
  expect((zeroEl as { props?: { dimColor?: boolean; color?: string } } | undefined)?.props?.dimColor).toBe(true)
  expect((zeroEl as { props?: { color?: string } } | undefined)?.props?.color).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^14%$/ })).toBeUndefined()
  expect(await ui.find({ text: 'out of date' })).toBeUndefined()
  expect(await ui.find({ text: /resets in 0m/ })).toBeUndefined()
  expect(await ui.find({ text: /Could not read Codex's limits live/ })).toBeUndefined()
  expect(await ui.find({ text: 'Live reading failed: not logged in' })).toBeDefined()
  expect((await ui.find({ key: 'lim-codex-retry' }))?.text).toBe('Retry')

  // Live read via Refresh: replaces the older rollout reading, drops the age and failure line.
  liveReady = true
  claudePercent = 55
  await ui.press({ key: 'lim-refresh' } as never)
  await ui.redraw()
  expect((await ui.find({ key: 'lim-refresh' }))?.text).toBe('↻ Refreshing…')
  await clock.advance(1000)
  await ui.redraw()
  expect((await ui.find({ key: 'lim-refresh' }))?.text).toBe('↻ Refresh')
  expect(asked.length).toBe(2)
  expect(await ui.find({ text: 'reset since this reading' })).toBeUndefined()
  expect(await ui.find({ text: 'out of date' })).toBeUndefined()
  expect(await ui.find({ text: /updated 3h ago/ })).toBeUndefined()
  expect(await ui.find({ text: /from last session/ })).toBeUndefined()
  expect(await ui.find({ text: /Live reading failed/ })).toBeUndefined()
  expect(await ui.find({ key: 'lim-codex-retry' })).toBeUndefined()
  expect(await ui.find({ text: 'resets in 4h' })).toBeDefined()
  expect(await ui.find({ text: '55%' })).toBeDefined()

  // Folded summary puts Claude first, then Codex.
  await ui.press({ key: 'lim-toggle' } as never)
  await ui.redraw()
  expect(await ui.find({ type: 'Text', text: /^Claude 55% · Codex 81%$/ })).toBeDefined()
  expect(await ui.find({ text: /5-hour limit/ })).toBeUndefined()
  expect((await ui.find({ key: 'lim-toggle' }))?.text).toBe('▸ Usage limits')

  // Ten minutes later, the poller asks again; an older fallback must not replace the newer live reading.
  liveReady = false
  await clock.advance(10 * 60_000)
  await ui.redraw()
  expect(asked.length).toBe(3)
  expect(await ui.find({ type: 'Text', text: /^Claude 55% · Codex 81%$/ })).toBeDefined()

  // The header's view switch and Settings → Usage meters are one setting.
  await ui.select({ key: 'lim-view', value: 'selected' })
  await ui.redraw()
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.press({ key: 's-tab-meters' } as never)
  await ui.redraw()
  expect(((await ui.find({ key: 'm-mode' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('selected')
  await ui.select({ key: 'm-mode', value: 'session' })
  await ui.press({ key: 'h-done' } as never)
  await ui.redraw()
  expect(((await ui.find({ key: 'lim-view' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('session')
  await ui.unmount()
})

test('a hung first Codex limits read times out and does not block Refresh or Retry, and never waits on codex-find', async ($, on) => {
  const now = Date.UTC(2026, 10, 21, 12)
  const clock = mock.clock(on, { now })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-stuck-codex' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: now, context: { tokens: 0 }, rateLimits: [] } as never,
  }))
  // Both windows of the 16-hour-old rollout reading have passed their reset time.
  const old = {
    windows: [
      { minutes: 300, percent: 14, resetsAt: now - 11 * 3_600_000 },
      { minutes: 10080, percent: 80, resetsAt: now - 3_600_000 },
    ],
    plan: 'plus',
  }
  const oldTs = now - 16 * 3_600_000
  on('process.spawn', async function* () {
    yield { stream: 'stdout', text: `${JSON.stringify({ t: 'limits', ts: oldTs, limits: old, source: 'rollout' })}\n` } as never
    return { value: { exitCode: 0 } } as never
  })

  let codexCalls = 0
  let mode: 'hang' | 'fail' | 'live' = 'hang'
  on('process.run', async (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    // Simulate a slow/hung codex-find.mjs: readCodexLimits must NOT block on it.
    if (argv.some(a => a.endsWith('/bin/codex-find.mjs'))) {
      return await new Promise(() => {})
    }
    if (argv.some(a => a.endsWith('/bin/codex-limits.mjs'))) {
      codexCalls++
      if (mode === 'hang') return await new Promise(() => {})
      if (mode === 'fail') {
        return {
          value: {
            exitCode: 0,
            stdout: JSON.stringify({ ts: oldTs, limits: old, source: 'rollout', liveError: 'not logged in' }),
            stderr: '',
            isStdoutTruncated: false,
            isStderrTruncated: false,
          },
        }
      }
      const fresh = {
        windows: [
          { minutes: 300, percent: 22, resetsAt: now + 4 * 3_600_000 },
          { minutes: 10080, percent: 35, resetsAt: now + 5 * 86_400_000 },
        ],
        plan: 'plus',
      }
      return {
        value: {
          exitCode: 0,
          stdout: JSON.stringify({ ts: now + 60_000, limits: fresh, source: 'live' }),
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.settle()
  // The first codex-limits call started immediately without waiting on codex-find.
  expect(codexCalls).toBe(1)

  // Advance past the 25s overall deadline so the hung first read settles and clears codexLimitsCheck.
  await clock.advance(25_000)
  const ui = await mountPane($)
  expect(await ui.find({ text: /Codex · plus · updated 16h ago/ })).toBeDefined()
  expect(await ui.find({ text: 'Live reading failed: timed out' })).toBeDefined()
  expect((await ui.find({ key: 'lim-codex-retry' }))?.text).toBe('Retry')
  // Both past-reset windows show 0% dimmed with "reset since this reading", not "out of date".
  expect((await ui.findAll({ type: 'Text', text: /^reset since this reading$/ })).length).toBe(2)
  expect((await ui.findAll({ type: 'Text', text: /^0%$/ })).length).toBe(2)
  expect(await ui.find({ text: 'out of date' })).toBeUndefined()

  // Folded summary when all windows have reset shows 0% dimmed, not "out of date".
  await ui.press({ key: 'lim-toggle' } as never)
  await ui.redraw()
  expect(await ui.find({ type: 'Text', text: /^Codex 0%$/ })).toBeDefined()
  expect(await ui.find({ text: 'out of date' })).toBeUndefined()
  await ui.press({ key: 'lim-toggle' } as never)
  await ui.redraw()

  // Second Refresh is NOT blocked by the hung first promise; it runs a fresh read and shows the new reason.
  mode = 'fail'
  await ui.press({ key: 'lim-refresh' } as never)
  await clock.settle()
  await ui.redraw()
  expect(codexCalls).toBe(2)
  expect(await ui.find({ text: 'Live reading failed: not logged in' })).toBeDefined()

  // Pressing Retry on the failure line triggers a fresh live read and clears the failure line.
  mode = 'live'
  await ui.press({ key: 'lim-codex-retry' } as never)
  await clock.settle()
  await ui.redraw()
  expect(codexCalls).toBe(3)
  expect(await ui.find({ text: /Live reading failed/ })).toBeUndefined()
  expect(await ui.find({ key: 'lim-codex-retry' })).toBeUndefined()
  expect(await ui.find({ text: '22%' })).toBeDefined()
  expect(await ui.find({ text: '35%' })).toBeDefined()
  await ui.unmount()
})

test('usage meters keep the same order (Claude, Antigravity, Codex, Copilot) in expanded rows, folded summary and Settings', async ($, on) => {
  const now = Date.UTC(2026, 10, 21, 12)
  const clock = mock.clock(on, { now })
  mock.store(on, { harnesses: [preset('antigravity')], 'codex-enabled': true, 'codex-path': 'C:\\custom\\codex.exe' })
  on('session.id', () => ({ value: 'sid-order' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: now, context: { tokens: 0 }, rateLimits: [{ kind: 'five_hour', percentUsed: 15, resetsAt: new Date(now + 3_600_000).toISOString() }] } as never,
  }))
  on('process.spawn', async function* () {
    return { value: { exitCode: 0 } } as never
  })
  let codexLimitsArgv: string[] = []
  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv[0] === 'gh') {
      return {
        value: {
          exitCode: 0,
          stdout: JSON.stringify({
            token_based_billing: true,
            quota_reset_date_utc: new Date(now + 10 * 86_400_000).toISOString(),
            quota_snapshots: { premium_interactions: { unlimited: false, entitlement: 1000, remaining: 580, percent_remaining: 58 } },
          }),
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    if (argv.some(a => a.endsWith('agy-quota.mjs'))) {
      return { value: { exitCode: 0, stdout: JSON.stringify({ quota: AGY_QUOTA }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.some(a => a.endsWith('codex-limits.mjs'))) {
      codexLimitsArgv = [...argv]
      return {
        value: {
          exitCode: 0,
          stdout: JSON.stringify({
            ts: now,
            source: 'live',
            limits: { windows: [{ minutes: 300, percent: 25, resetsAt: now + 3_600_000 }], plan: 'plus' },
          }),
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(codexLimitsArgv.slice(2)).toEqual(['C:\\Users\\me/.codex/sessions', 'C:\\custom\\codex.exe'])
  const ui = await mountPane($, 60)

  // 1. Expanded rows order
  const rowKeys = (await ui.findAll({}))
    .map(el => (el as { key?: string }).key)
    .filter((k): k is string => typeof k === 'string' && k.startsWith('lim-row-'))
  expect(rowKeys).toEqual(['lim-row-claude', 'lim-row-antigravity', 'lim-row-codex', 'lim-row-copilot'])

  // 2. Folded one-line summary order
  await ui.press({ key: 'lim-toggle' } as never)
  await ui.redraw()
  // Antigravity's highest counts only the windows its view shows: Basic, Gemini's.
  expect(await ui.find({ type: 'Text', text: /^Claude 15% · Antigravity 2% · Codex 25% · Copilot 42%$/ })).toBeDefined()

  // 3. Settings → Usage meters Selected buttons order
  await ui.select({ key: 'lim-view', value: 'selected' })
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.press({ key: 's-tab-meters' } as never)
  await ui.redraw()
  const meterButtons = (await ui.findAll({ type: 'Button' } as never))
    .map(b => (b as { key?: string }).key)
    .filter((k): k is string => typeof k === 'string' && /^m-(claude|antigravity|codex|copilot)$/.test(k))
  expect(meterButtons).toEqual(['m-claude', 'm-antigravity', 'm-codex', 'm-copilot'])
  await ui.unmount()
})

test('Task routing offers an effort per route where the agent takes one, and says why where not', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [preset('antigravity'), preset('gemini')], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-effort' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const ui = await mountPane($, 60)
  await ui.press({ key: 'h-open' } as never)
  await ui.redraw()
  await ui.press({ key: 's-tab-routing' } as never)
  await ui.redraw()
  await ui.select({ key: 'r-target-ui', value: 'antigravity' })
  await ui.redraw()
  const effort = async (task: string) => (await ui.find({ key: `r-effort-${task}` })) as { props?: { value?: string; options?: { value: string }[] } } | undefined

  expect((await effort('ui'))?.props?.options?.map(o => o.value)).toEqual(['', 'low', 'medium', 'high', 'xhigh', 'max'])
  await ui.select({ key: 'r-effort-ui', value: 'high' })
  await ui.redraw()
  expect((await effort('ui'))?.props?.value).toBe('high')
  await ui.select({ key: 'r-target-review', value: 'gemini' })
  await ui.redraw()
  expect(await effort('review')).toBeUndefined()
  expect(await ui.find({ text: 'No effort setting' })).toBeDefined()
  expect(await ui.find({ text: "Gemini's CLI has none." })).toBeDefined()
  await ui.select({ key: 'r-target-implement', value: 'claude' })
  await ui.redraw()
  expect((await effort('implement'))?.props?.options?.map(o => o.value)).toEqual(['', 'low', 'medium', 'high', 'xhigh', 'max'])
  // Efforts read in sentence case; the stored values stay as they are.
  expect(((await effort('implement')) as { props?: { options?: { label?: string }[] } } | undefined)?.props?.options?.map(o => o.label)).toEqual(["Claude's choice", 'Low', 'Medium', 'High', 'Extra high', 'Max'])
  // Another agent starts the route over: its effort goes with the old one.
  await ui.select({ key: 'r-target-ui', value: 'claude' })
  await ui.redraw()
  expect((await effort('ui'))?.props?.value).toBe('')
  await ui.unmount()
})

test("agent_run with a task runs with the route's effort, a passed effort wins, and a CLI without one refuses it", async ($, on) => {
  mock.clock(on, { now: 80_000 })
  mock.store(on, {
    harnesses: [preset('antigravity'), preset('gemini')],
    'codex-enabled': false,
    routing: { isOn: true, routes: [{ task: 'ui', target: 'antigravity', model: 'gemini-4-neon-high', effort: 'high' }] },
  })
  on('session.id', () => ({ value: 'sid-run-effort' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('fs.exists', () => ({ value: false }))
  const specs: string[][] = []
  on('fs.write', (_$, e) => {
    if (e.path.replace(/\\/g, '/').endsWith('/spec.json')) specs.push((JSON.parse(e.text) as { argv: string[] }).argv)
    return { value: undefined }
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const call = async (input: Record<string, unknown>) =>
    JSON.stringify(await $.tool.call({ tool: 'mcp__agent-deck__agent_run', tool_use_id: `e-${specs.length}`, prompt: 'draw it', ...input } as never))
  expect(await call({ task: 'ui' })).toMatch(/Antigravity run \S+ started in the background \(model gemini-4-neon-high, effort high\)/)
  expect(specs.at(-1)).toEqual(expect.arrayContaining(['--effort', 'high', '--model', 'gemini-4-neon-high']))
  await call({ task: 'ui', effort: 'low' })
  expect(specs.at(-1)?.slice(specs.at(-1)!.indexOf('--effort'), specs.at(-1)!.indexOf('--effort') + 2)).toEqual(['--effort', 'low'])
  const before = specs.length
  expect(await call({ harness: 'gemini', effort: 'high' })).toMatch(/not started\. Gemini's CLI takes no effort setting/)
  expect(specs.length).toBe(before)
})

test('an open card names its model, and caps a message being written to its last lines until Show all', async ($, on) => {
  const now = 30_000
  const clock = mock.clock(on, { now })
  const agy = { ...preset('antigravity'), isEnabled: false, models: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }] }
  mock.store(on, { harnesses: [agy], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-card' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const root = 'test-home/.claude/agent-deck/harness-runs'
  const lines = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n')
  const files: Record<string, string> = {
    [`${root}/run-card/meta.json`]: JSON.stringify({ id: 'run-card', harness: 'antigravity', name: 'Antigravity', color: '#3186FF', parser: 'antigravity', title: 'Sketch the settings screen', cwd: 'project', sessionId: 'sid-card', startedAt: now - 65_000, model: 'gemini-4-neon-high', effort: 'high' }),
    [`${root}/run-card/events.jsonl`]: JSON.stringify({ event: 'step_update', step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: lines } }) + '\n',
  }
  const at = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({ value: at(e.path).endsWith(root) ? [{ name: 'run-card', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] : [] }))
  on('fs.read', (_$, e) => {
    const text = files[at(e.path)]
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.advance(1000)
  await clock.advance(250)
  const ui = await mountPane($, 60)
  expect(await ui.find({ type: 'Text', text: /^Antigravity · Gemini 4 Neon \(High\) · high effort$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Writing its answer$/ })).toBeDefined()
  expect(await ui.find({ text: 'Sketch the settings screen' })).toBeDefined()
  expect(await ui.find({ text: 'line 20' })).toBeDefined()
  expect(await ui.find({ text: 'line 15' })).toBeDefined()
  expect(await ui.find({ text: 'line 14' })).toBeUndefined()
  expect((await ui.find({ key: 'out-h-run-run-card' }))?.text).toBe('Show all')
  await ui.press({ key: 'out-h-run-run-card' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /^line 1\s/ })).toBeDefined()
  expect((await ui.find({ key: 'out-h-run-run-card' }))?.text).toBe('Show less')
  await ui.unmount()
})

test('the Codex watcher starts with the session project root, cwd, session id and control file', async ($, on) => {
  mock.clock(on, { now: 60 * 60_000 })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-watch-root' }))
  on('session.root', () => ({ value: 'C:\\src\\JumpInn' }))
  on('session.cwd', () => ({ value: 'C:\\src\\JumpInn\\test-results\\crown-walk' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const spawned: (readonly string[])[] = []
  on('process.spawn', async function* (_$, e) {
    spawned.push(e.argv)
    return { value: { exitCode: 0 } }
  })

  await $.session.start({ cwd: 'C:\\src\\JumpInn\\test-results\\crown-walk', surface: 'desktop', isInteractive: true })

  const watchArgv = spawned.find(argv => argv.some(a => a.endsWith('/bin/watch.mjs')))
  expect(watchArgv).toBeDefined()
  const scope = JSON.parse(watchArgv![4]!) as { roots: string[]; ids: string[]; control?: string }
  expect(scope.roots).toEqual([
    'C:\\src\\JumpInn',
    'C:\\src\\JumpInn\\test-results\\crown-walk',
  ])
  expect(scope.ids).toEqual(['sid-watch-root'])
  expect(scope.control).toBe('C:\\Users\\me/.claude/agent-deck/watch/sid-watch-root.json')
})

// ---------- settings in their own pane ----------

const mountSettings = ($: TestEngine, bodyColumns = 60) =>
  $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck-settings',
    props: { title: 'Agent Deck settings', isFocused: true, bodyColumns, placement: 'dock' } as never,
  })

/** A store in memory the test can read back. */
type TestOn = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

const memStore = (on: TestOn, entries: Record<string, unknown>) => {
  const store = new Map<string, unknown>(Object.entries(entries))
  on('store.get', (_$, e) => ({ value: store.get(e.key) }))
  on('store.set', (_$, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_$, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  return store
}

/** The hooks a session start needs, with no CLI found. */
const quietSession = (on: TestOn, sid: string) => {
  on('session.id', () => ({ value: sid }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
}

test('Settings open in their own pane beside the deck, and Done closes it', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [routedCopilot()], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-settings' }))
  on('env.get', () => ({ value: undefined }))
  let staleCodex = false
  on('state.get', (_$, e, next) =>
    staleCodex && e.key === 'settingsSection' ? ({ value: { value: 'codex', version: 1 } } as never) : next(e),
  )
  const opened: unknown[] = []
  const closed: string[] = []
  on('ui.open', (_$, e) => {
    opened.push({ ...e })
    return { value: { isPlaced: true } } as never
  })
  on('ui.close', (_$, e) => {
    closed.push(e.id)
    return { value: undefined } as never
  })
  const deck = await mountPane($, 60)
  await deck.press({ key: 'h-open' } as never)
  await deck.redraw()
  expect(opened.at(-1)).toEqual({ id: 'agent-deck-settings', title: 'Agent Deck settings', focus: true, closeOnEscape: true })
  // The deck stays the deck: no settings in it.
  expect(await deck.find({ key: 'h-done' })).toBeUndefined()
  expect(await deck.find({ key: 'h-open' })).toBeDefined()

  const settings = await mountSettings($)
  const tabs = ((await settings.findAll({ type: 'Button' } as never)) as { key?: string }[]).map(b => b.key).filter(k => k?.startsWith('s-tab-'))
  expect(tabs).toEqual(['s-tab-harnesses', 's-tab-routing', 's-tab-meters'])
  expect(await settings.find({ key: 'cx-toggle' })).toBeDefined()
  // An old settingsSection: 'codex' left in session state maps back to Harnesses.
  staleCodex = true
  await settings.redraw()
  expect(await settings.find({ key: 'cx-toggle' })).toBeDefined()
  expect(await settings.find({ key: 'cx-edit' })).toBeDefined()
  expect(((await settings.find({ key: 's-tab-harnesses' })) as { props?: { variant?: string } } | undefined)?.props?.variant).toBe('primary')
  staleCodex = false
  await settings.press({ key: 's-tab-routing' } as never)
  await settings.redraw()
  expect(await settings.find({ key: 'r-target-review' })).toBeDefined()
  expect(await settings.find({ key: 'cx-toggle' })).toBeUndefined()
  await settings.press({ key: 'h-done' } as never)
  expect(closed).toEqual(['agent-deck-settings'])
  await deck.redraw()
  expect(await deck.find({ key: 'h-done' })).toBeUndefined()
  await settings.unmount()
  await deck.unmount()
})

test('where a second pane cannot open, settings draw in the main pane until Done', async ($, on) => {
  mock.clock(on)
  mock.store(on, { harnesses: [] })
  on('session.id', () => ({ value: 'sid-inline' }))
  on('env.get', () => ({ value: undefined }))
  const closed: string[] = []
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'no-surface' } }) as never)
  on('ui.close', (_$, e) => {
    closed.push(e.id)
    return { value: undefined } as never
  })
  const deck = await mountPane($, 60)
  await deck.press({ key: 'h-open' } as never)
  await deck.redraw()
  // The pane that would wait undrawn is closed, and the deck draws settings instead.
  expect(closed).toEqual(['agent-deck-settings'])
  expect(await deck.find({ key: 's-tab-routing' })).toBeDefined()
  expect(await deck.find({ key: 'cache' })).toBeUndefined()
  await deck.press({ key: 'h-done' } as never)
  await deck.redraw()
  expect(closed).toEqual(['agent-deck-settings'])
  expect(await deck.find({ key: 'cache' })).toBeDefined()
  await deck.unmount()
})

test('Task routing draws a card per task, and its Agent, Model and Effort pickers save by key', async ($, on) => {
  mock.clock(on)
  const agy = { ...fromPreset(PRESETS.find(p => p.id === 'antigravity')!), models: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }] }
  const store = memStore(on, { harnesses: [agy, preset('gemini')], 'codex-enabled': false })
  quietSession(on, 'sid-cards')
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const settings = await mountSettings($, 40)
  await settings.press({ key: 's-tab-routing' } as never)
  await settings.redraw()
  const card = (await settings.find({ key: 'r-research' })) as { props?: { borderStyle?: string } } | undefined
  expect(card?.props?.borderStyle).toBe('round')
  expect(await settings.find({ text: 'finding things out from docs, the web or a codebase' })).toBeDefined()
  expect(await settings.find({ key: 'r-remove-research' })).toBeDefined()

  await settings.select({ key: 'r-target-research', value: 'antigravity' })
  await settings.redraw()
  const model = (await settings.find({ key: 'r-model-research' })) as { props?: { options?: { value: string; label?: string }[] } } | undefined
  // The label is the model's name; its id goes on a dim line under the field.
  expect(model?.props?.options).toEqual([
    { value: '', label: 'Default' },
    { value: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
    { value: '__other__', label: 'Other…' },
  ])
  expect(await settings.find({ key: 'r-refresh-research' })).toBeDefined()
  await settings.select({ key: 'r-model-research', value: 'gemini-4-neon-high' })
  await settings.redraw()
  expect(await settings.find({ text: 'gemini-4-neon-high' })).toBeDefined()
  await settings.select({ key: 'r-effort-research', value: 'xhigh' })
  await settings.redraw()
  const effort = (await settings.find({ key: 'r-effort-research' })) as { props?: { value?: string; options?: { value: string; label?: string }[] } } | undefined
  expect(effort?.props?.value).toBe('xhigh')
  expect(effort?.props?.options?.find(o => o.value === 'xhigh')?.label).toBe('Extra high')
  const saved = store.get('routing') as { routes: { task: string; target: string; model?: string; effort?: string }[] }
  expect(saved.routes.find(r => r.task === 'research')).toEqual({ task: 'research', target: 'antigravity', model: 'gemini-4-neon-high', effort: 'xhigh' })

  // An agent without an effort setting says so in place of the field.
  await settings.select({ key: 'r-target-review', value: 'gemini' })
  await settings.redraw()
  expect(await settings.find({ key: 'r-effort-review' })).toBeUndefined()
  expect(await settings.find({ text: 'No effort setting' })).toBeDefined()

  // Add a task: the field and its Add button.
  await settings.input({ key: 'r-add', text: 'Docs', kind: 'change' })
  await settings.redraw()
  await settings.press({ key: 'r-add-button' } as never)
  await settings.redraw()
  expect(await settings.find({ key: 'r-target-docs' })).toBeDefined()
  expect(((await settings.find({ key: 'r-add' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('')
  await settings.unmount()
})

test('capSelectOptions stays within max while keeping head, tail and the selected value in order', () => {
  const head = [{ value: '', label: 'Default' }]
  const tail = [{ value: '__other__', label: 'Other…' }]
  const small = [
    { value: 'm1', label: 'M1' },
    { value: 'm2', label: 'M2' },
  ]
  expect(capSelectOptions(small, { max: 5, fixedHead: head, fixedTail: tail })).toEqual({
    options: [head[0], small[0], small[1], tail[0]],
    shown: 2,
    total: 2,
    isCapped: false,
  })

  const many = Array.from({ length: 100 }, (_, i) => ({ value: `m-${i}`, label: `Model ${i}` }))
  const capped = capSelectOptions(many, { keep: 'm-90', fixedHead: head, fixedTail: tail })
  expect(capped.options.length).toBe(64)
  expect(capped.shown).toBe(62)
  expect(capped.total).toBe(100)
  expect(capped.isCapped).toBe(true)
  expect(capped.options[0]).toEqual(head[0])
  expect(capped.options.at(-1)).toEqual(tail[0])
  expect(capped.options.some(o => o.value === 'm-90')).toBe(true)
  expect(capped.options.slice(1, 62).map(o => o.value)).toEqual(many.slice(0, 61).map(o => o.value))
  expect(capped.options[62]?.value).toBe('m-90')
})

test('model picker helpers group 300 models across providers and sub-groups, preselect paths, filter, and split flat lists into runs', () => {
  // 300 models across 3 providers; litellm has 150 split across bedrock (90) and vertex (60).
  const models = [
    ...Array.from({ length: 90 }, (_, i) => ({ id: `litellm/bedrock/us.anthropic.claude-${String(i).padStart(2, '0')}` })),
    ...Array.from({ length: 60 }, (_, i) => ({ id: `litellm/vertex/gemini-${String(i).padStart(2, '0')}` })),
    ...Array.from({ length: 75 }, (_, i) => ({ id: `openai/gpt-${String(i).padStart(2, '0')}` })),
    ...Array.from({ length: 75 }, (_, i) => ({ id: `github-copilot/model-${String(i).padStart(2, '0')}` })),
  ]
  expect(models.length).toBe(300)

  // Every level stays <= 64, and a selected model preselects its full path with prefix dropped from labels.
  const pre = pickerLevels(models, { selected: 'litellm/vertex/gemini-42' })
  expect(pre.showSearch).toBe(true)
  expect(pre.group).toEqual(['litellm', 'vertex'])
  expect(pre.levels.map(l => l.kind)).toEqual(['group', 'group', 'model'])
  for (const level of pre.levels) expect(level.options.length).toBeLessThanOrEqual(64)
  expect(pre.levels[0]?.value).toBe('litellm')
  expect(pre.levels[0]?.options.map(o => o.label)).toEqual(['github-copilot (75)', 'litellm (150)', 'openai (75)'])
  expect(pre.levels[1]?.value).toBe('vertex')
  expect(pre.levels[1]?.options.map(o => o.label)).toEqual(['bedrock (90)', 'vertex (60)'])
  const leaf = pre.levels[2]!
  expect(leaf.value).toBe('litellm/vertex/gemini-42')
  expect(leaf.options.find(o => o.value === 'litellm/vertex/gemini-42')?.label).toBe('gemini-42')

  // Browsing another provider keeps the currently selected model visible and selected in the leaf.
  const browsed = pickerLevels(models, { selected: 'litellm/vertex/gemini-42', group: ['openai'] })
  const browsedLeaf = browsed.levels.at(-1)!
  expect(browsedLeaf.options.length).toBeLessThanOrEqual(64)
  expect(browsedLeaf.value).toBe('litellm/vertex/gemini-42')
  expect(browsedLeaf.options.some(o => o.value === 'litellm/vertex/gemini-42')).toBe(true)

  // Bedrock (90 models > 61) splits into balanced runs; every level stays <= 64.
  const bedrock = pickerLevels(models, { selected: 'litellm/bedrock/us.anthropic.claude-85' })
  expect(bedrock.levels.map(l => l.kind)).toEqual(['group', 'group', 'group', 'model'])
  for (const level of bedrock.levels) expect(level.options.length).toBeLessThanOrEqual(64)
  expect(bedrock.levels.at(-1)?.value).toBe('litellm/bedrock/us.anthropic.claude-85')
  expect(bedrock.levels.at(-1)?.options.find(o => o.value === 'litellm/bedrock/us.anthropic.claude-85')?.label).toBe('us.anthropic.claude-85')

  // Filter: <= 61 matches collapses to one Select; > 61 keeps group Selects with a narrow hint.
  expect(filterModels(models, 'VERTEX').length).toBe(60)
  const narrow = pickerLevels(models, { filter: 'gemini-4', selected: 'openai/gpt-01' })
  expect(narrow.levels.length).toBe(1)
  expect(narrow.narrowHint).toBeUndefined()
  expect(narrow.matchCount).toBe(10)
  expect(narrow.levels[0]?.options.some(o => o.value === 'openai/gpt-01')).toBe(true)

  const broad = pickerLevels(models, { filter: 'litellm' })
  expect(broad.narrowHint).toBe('150 matches · type more to narrow')
  expect(broad.levels.length).toBeGreaterThan(1)
  // Every match starts with litellm/, so the shared prefix is skipped down to bedrock / vertex.
  expect(broad.levels[0]?.options.map(o => o.value)).toEqual(['bedrock', 'vertex'])
  for (const level of broad.levels) expect(level.options.length).toBeLessThanOrEqual(64)

  // Single models gather under "other models", and shared prefixes skip a level.
  const withSingletons = [
    ...Array.from({ length: 70 }, (_, i) => ({ id: `acme/m-${i}` })),
    { id: 'solo-a/one' },
    { id: 'solo-b/two' },
  ]
  const grouped = groupModels(withSingletons, 0)
  expect(grouped.kind).toBe('split')
  if (grouped.kind === 'split') {
    expect(grouped.groups.map(g => g.label)).toEqual(['acme (70)', 'other models (2)'])
  }

  // Flat ids without '/' fall back to name-ordered runs ("a … f (45)"), every level <= 64.
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const flat = Array.from({ length: 130 }, (_, i) => ({ id: `${letters[i % 26]}-model-${String(i).padStart(3, '0')}` }))
  const flatState = pickerLevels(flat, { selected: 'z-model-129' })
  expect(flatState.levels.length).toBe(2)
  expect(flatState.levels[0]?.options.every(o => /^[a-z] … [a-z] \(\d+\)$/.test(o.label))).toBe(true)
  expect(flatState.levels[1]?.value).toBe('z-model-129')
  expect(flatState.levels[1]?.options.length).toBeLessThanOrEqual(64)

  // More than 63 child groups wrap those children into runs too.
  const manyProviders = Array.from({ length: 140 }, (_, i) => [
    { id: `p${String(i).padStart(3, '0')}/m1` },
    { id: `p${String(i).padStart(3, '0')}/m2` },
  ]).flat()
  const wrappedTree = buildModelTree(manyProviders)
  expect(wrappedTree.kind).toBe('branch')
  if (wrappedTree.kind === 'branch') expect(wrappedTree.children.length).toBeLessThanOrEqual(63)
  const wrappedState = pickerLevels(manyProviders, { selected: 'p139/m2' })
  for (const level of wrappedState.levels) expect(level.options.length).toBeLessThanOrEqual(64)
  expect(wrappedState.levels.at(-1)?.value).toBe('p139/m2')

  // Under 64 models keeps a single ungrouped Select without search.
  const small = Array.from({ length: 20 }, (_, i) => ({ id: `a/m-${i}` }))
  const smallState = pickerLevels(small, { selected: 'a/m-5' })
  expect(smallState.showSearch).toBe(false)
  expect(smallState.levels.length).toBe(1)
  expect(smallState.levels[0]?.value).toBe('a/m-5')
})

test('settings model pickers reach every model through provider groups, sub-groups and search in both edit view and Task routing', async ($, on) => {
  mock.clock(on)
  const models = [
    ...Array.from({ length: 90 }, (_, i) => ({ id: `litellm/bedrock/us.anthropic.claude-${String(i).padStart(2, '0')}` })),
    ...Array.from({ length: 60 }, (_, i) => ({ id: `litellm/vertex/gemini-${String(i).padStart(2, '0')}` })),
    ...Array.from({ length: 75 }, (_, i) => ({ id: `openai/gpt-${String(i).padStart(2, '0')}` })),
    ...Array.from({ length: 75 }, (_, i) => ({ id: `github-copilot/model-${String(i).padStart(2, '0')}` })),
  ]
  const oc = { ...fromPreset(PRESETS.find(p => p.id === 'opencode')!), model: 'openai/gpt-70', models }
  const store = memStore(on, {
    harnesses: [oc],
    'codex-enabled': false,
    routing: { isOn: true, routes: [{ task: 'implement', target: 'opencode', model: 'openai/gpt-65' }] },
  })
  quietSession(on, 'sid-many-models')
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  // 1. Harness edit view: preselected on openai/gpt-70, no "Showing 62 of" hint; pick litellm -> vertex -> gemini-55 and save.
  const settings = await mountSettings($, 56)
  await settings.press({ key: 'h-edit-opencode' } as never)
  await settings.redraw()
  expect(await settings.find({ text: /Showing 62 of/ })).toBeUndefined()
  expect(await settings.find({ key: 'h-model-pick-search' })).toBeDefined()
  expect(((await settings.find({ key: 'h-model-pick-g-0' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('openai')
  expect(((await settings.find({ key: 'h-model-pick' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('openai/gpt-70')

  await settings.select({ key: 'h-model-pick-g-0', value: 'litellm' })
  await settings.redraw()
  await settings.select({ key: 'h-model-pick-g-1', value: 'vertex' })
  await settings.redraw()
  const editLeaf = (await settings.find({ key: 'h-model-pick' })) as { props?: { options?: { value: string; label?: string }[] } } | undefined
  expect(editLeaf?.props?.options?.length).toBeLessThanOrEqual(64)
  expect(editLeaf?.props?.options?.find(o => o.value === 'litellm/vertex/gemini-55')?.label).toBe('gemini-55')
  await settings.select({ key: 'h-model-pick', value: 'litellm/vertex/gemini-55' })
  await settings.redraw()

  // Search in edit view narrows across all groups to one Select when <= 61 matches.
  await settings.input({ key: 'h-model-pick-search', text: 'claude-8', kind: 'change' })
  await settings.redraw()
  expect(await settings.find({ key: 'h-model-pick-g-0' })).toBeUndefined()
  const editSearchLeaf = (await settings.find({ key: 'h-model-pick' })) as { props?: { options?: { value: string; label?: string }[] } } | undefined
  expect(editSearchLeaf?.props?.options?.some(o => o.value === 'litellm/bedrock/us.anthropic.claude-88')).toBe(true)
  expect(editSearchLeaf?.props?.options?.some(o => o.value === 'litellm/vertex/gemini-55')).toBe(true)
  await settings.press({ key: 'h-save' } as never)
  await settings.redraw()
  const savedHarnesses = store.get('harnesses') as { id: string; model?: string }[]
  expect(savedHarnesses.find(h => h.id === 'opencode')?.model).toBe('litellm/vertex/gemini-55')

  // 2. Task routing card: provider -> sub-group -> model saves, search narrows, and Other… still lets you type any id.
  await settings.press({ key: 's-tab-routing' } as never)
  await settings.redraw()
  expect(await settings.find({ text: /Showing 62 of/ })).toBeUndefined()
  expect(await settings.find({ key: 'r-model-implement-search' })).toBeDefined()
  expect(((await settings.find({ key: 'r-model-implement-g-0' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('openai')
  expect(((await settings.find({ key: 'r-model-implement' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('openai/gpt-65')

  await settings.select({ key: 'r-model-implement-g-0', value: 'litellm' })
  await settings.redraw()
  await settings.select({ key: 'r-model-implement-g-1', value: 'vertex' })
  await settings.redraw()
  await settings.select({ key: 'r-model-implement', value: 'litellm/vertex/gemini-33' })
  await settings.redraw()
  let savedRouting = store.get('routing') as { routes: { task: string; model?: string }[] }
  expect(savedRouting.routes.find(r => r.task === 'implement')?.model).toBe('litellm/vertex/gemini-33')

  // Search narrows on the routing card too (> 61 shows hint, <= 61 collapses to one Select).
  await settings.input({ key: 'r-model-implement-search', text: 'litellm', kind: 'change' })
  await settings.redraw()
  expect(await settings.find({ text: '150 matches · type more to narrow' })).toBeDefined()
  await settings.input({ key: 'r-model-implement-search', text: 'claude-88', kind: 'change' })
  await settings.redraw()
  expect(await settings.find({ key: 'r-model-implement-g-0' })).toBeUndefined()
  await settings.select({ key: 'r-model-implement', value: 'litellm/bedrock/us.anthropic.claude-88' })
  await settings.redraw()
  savedRouting = store.get('routing') as { routes: { task: string; model?: string }[] }
  expect(savedRouting.routes.find(r => r.task === 'implement')?.model).toBe('litellm/bedrock/us.anthropic.claude-88')

  await settings.select({ key: 'r-model-implement', value: '__other__' })
  await settings.redraw()
  expect(await settings.find({ key: 'r-model-input-implement' })).toBeDefined()
  await settings.input({ key: 'r-model-input-implement', text: 'provider/custom-999', kind: 'submit' })
  await settings.redraw()
  savedRouting = store.get('routing') as { routes: { task: string; model?: string }[] }
  expect(savedRouting.routes.find(r => r.task === 'implement')?.model).toBe('provider/custom-999')
  await settings.unmount()
})

test('efforts read in sentence case', () => {
  expect(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'turbo'].map(effortLabel)).toEqual(['None', 'Minimal', 'Low', 'Medium', 'High', 'Extra high', 'Max', 'Turbo'])
})

// ---------- Antigravity's meter view ----------

test("Antigravity's view picks its windows by model family, and every provider shows its 5-hour window first", () => {
  const ws = agyLimits(AGY_QUOTA)
  const names = (xs: { name?: string }[]) => xs.map(w => w.name)
  expect(AGY_VIEWS.map(v => v.value)).toEqual(['basic', 'gemini', 'all'])
  expect(names(agyWindows(ws))).toEqual(['Gemini · 5-hour limit', 'Gemini · Weekly limit'])
  expect(names(agyWindows(ws, 'gemini'))).toEqual(['Gemini · 5-hour limit', 'Gemini · Weekly limit', 'Gemini 4 Argon · Weekly limit'])
  expect(names(agyWindows(ws, 'all'))).toEqual(['Gemini · 5-hour limit', 'Gemini · Weekly limit', 'Gemini 4 Argon · Weekly limit', 'Claude & GPT · 5-hour limit'])
  // A reading saved before groups and spans were kept is sorted by its tags.
  const old = ws.map(({ group: _g, span: _s, ...w }) => w)
  expect(names(agyWindows(old, 'all'))).toEqual(names(agyWindows(ws, 'all')))
  // The filter keys on agy's bucket ids, not on the group's display name.
  const renamed = agyLimits({ groups: [{ name: 'Flash models', buckets: [{ id: 'gemini-5h', window: '5h', remaining_fraction: 0.5 }] }] })
  expect(agyWindows(renamed).map(w => w.percent)).toEqual([50])
  const claude = [
    { label: '7d', percent: 10 },
    { label: 'Opus', percent: 5 },
    { label: '5h', percent: 20 },
  ]
  expect(orderWindows(claude).map(w => w.label)).toEqual(['5h', '7d', 'Opus'])
  expect(shownWindows('claude', claude).map(w => w.label)).toEqual(['5h', '7d', 'Opus'])
  expect(shownWindows('antigravity', ws, 'gemini').length).toBe(3)
  // The folded summary's highest percent counts only the shown windows.
  expect(limitSummary([{ name: 'Antigravity', windows: agyWindows(ws) }], 0)).toEqual([{ name: 'Antigravity', percent: 2.4 }])
  expect(limitSummary([{ name: 'Antigravity', windows: agyWindows(ws, 'gemini') }], 0)).toEqual([{ name: 'Antigravity', percent: 50 }])
})

test('the Antigravity view switch sits on its title row, persists, and sets the folded summary', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-11-20T12:00:00Z') })
  const store = memStore(on, { harnesses: [fromPreset(PRESETS.find(p => p.id === 'antigravity')!)], 'codex-enabled': false })
  quietSession(on, 'sid-agy-view')
  on('ui.open', () => ({ value: undefined }) as never)
  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('agy-quota.mjs'))) {
      return { value: { exitCode: 0, stdout: JSON.stringify({ quota: AGY_QUOTA }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const ui = await mountPane($, 60)
  await ui.redraw()
  const rowText = async () =>
    ((await ui.findAll({ type: 'Text' } as never)) as { text?: string }[]).map(t => t.text ?? '').filter(t => /^[^·]+ · (5-hour|Weekly) limit$/.test(t))
  expect(((await ui.find({ key: 'lim-agy-view' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('basic')
  expect(await rowText()).toEqual(['Gemini · 5-hour limit', 'Gemini · Weekly limit'])
  await ui.select({ key: 'lim-agy-view', value: 'all' })
  await ui.redraw()
  expect(await rowText()).toEqual(['Gemini · 5-hour limit', 'Gemini · Weekly limit', 'Gemini 4 Argon · Weekly limit', 'Claude & GPT · 5-hour limit'])
  expect((store.get('meters') as { agyView?: string }).agyView).toBe('all')
  await ui.select({ key: 'lim-agy-view', value: 'basic' })
  await ui.press({ key: 'lim-toggle' } as never)
  await ui.redraw()
  expect(await ui.find({ type: 'Text', text: /Antigravity 2%/ })).toBeDefined()
  // Folded, the switch is out of sight: open, pick Gemini, fold again.
  expect(await ui.find({ key: 'lim-agy-view' })).toBeUndefined()
  await ui.press({ key: 'lim-toggle' } as never)
  await ui.redraw()
  await ui.select({ key: 'lim-agy-view', value: 'gemini' })
  await ui.press({ key: 'lim-toggle' } as never)
  await ui.redraw()
  expect(await ui.find({ type: 'Text', text: /Antigravity 50%/ })).toBeDefined()
  await ui.unmount()
})

test('every settings tab draws on every surface, a narrow pane too', async ($, on) => {
  mock.clock(on)
  const agy = { ...fromPreset(PRESETS.find(p => p.id === 'antigravity')!), models: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }] }
  memStore(on, { harnesses: [agy, preset('gemini')], 'codex-enabled': false, routing: { isOn: true, routes: [{ task: 'ui', target: 'antigravity', model: 'gemini-4-neon-high', effort: 'xhigh' }, { task: 'review', target: 'gemini' }] } })
  quietSession(on, 'sid-surfaces')
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    return { value: { exitCode: 1 } } as never
  } as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const bodyColumns of [36, 90]) {
      const ui = await $.ui.mount({
        plugin: 'agent-deck',
        surface,
        component: 'Pane',
        requestId: 'agent-deck-settings',
        props: { title: 'Agent Deck settings', isFocused: true, bodyColumns, placement: 'dock' } as never,
      })
      for (const tab of ['harnesses', 'routing', 'meters']) {
        await ui.press({ key: `s-tab-${tab}` } as never)
        await ui.redraw()
        expect(await ui.find({ key: 'h-done' })).toBeDefined()
      }
      await ui.press({ key: 's-tab-harnesses' } as never)
      await ui.redraw()
      await ui.press({ key: 'cx-edit' } as never)
      await ui.redraw()
      expect(await ui.find({ key: 'cx-done' })).toBeDefined()
      await ui.press({ key: 'cx-done' } as never)
      await ui.redraw()
      await ui.press({ key: 's-tab-routing' } as never)
      await ui.redraw()
      expect(await ui.find({ text: 'Task routing' })).toBeDefined()
      // Mobile draws no Select: each route reads as one line.
      expect(await ui.find({ text: surface === 'mobile' ? 'Antigravity · gemini-4-neon-high · effort Extra high' : 'gemini-4-neon-high' })).toBeDefined()
      if (surface !== 'mobile') expect(((await ui.find({ key: 'r-effort-ui' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('xhigh')
      await ui.unmount()
    }
  }
})

// ---------- failed runs: stderr reason, secret redaction, once-only delivery ----------

test('stderr summarising strips ANSI codes, redacts keys and tokens, keeps ordinary paths/messages, and caps around 500 chars', () => {
  expect(stripAnsi('\x1b[31mError:\x1b[0m \x1b]8;;https://example.com\x07link\x1b]8;;\x07 failed')).toBe('Error: link failed')

  // Redacts every secret/token pattern while preserving normal text, URLs, paths and UUIDs.
  const secrets = [
    'sk-proj-abc123def456ghi789',
    'sk-ant-api03-1234567890abcdef',
    'ghp_1234567890abcdefABCDEF1234567890ab',
    'gho_abcdef1234567890ABCDEF1234567890',
    'github_pat_11ABCDEFG0123456789_xyzABCDEF0123456789',
    'glpat-aBcDeFgHiJkLmNoPqRsT1234',
    'Bearer eyJhbGciOiJIUzI1NiJ9.payload12345.sig67890',
    'bearer my-raw-token-value',
    '0123456789abcdef0123456789abcdef01234567',
    'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXphYmNkZWY=',
    'aGVsbG8gd29ybGQgdGhpcyBpcyBhIHNlY3JldCBrZXk',
  ]
  for (const secret of secrets) {
    const out = redactSecrets(`auth failed with ${secret} at step 1`)
    expect(out).toContain('[redacted]')
    expect(out.includes(secret.replace(/^bearer /i, ''))).toBe(false)
  }

  const benign =
    'Error executing prompt: Error: model resolution leaf failed: Auto preference "hydrafusion" is disabled at https://api.github.com/copilot/v1/models (/Users/alice/agent-deck/hooks/harness.ts) session 605c0f8e-5314-4c46-8658-6c3b7078873b'
  expect(redactSecrets(benign)).toBe(benign)

  // Drops stack frames when meaningful lines exist, strips ANSI, and stays <= 500 chars.
  const noisy = [
    '\x1b[33mwarn: priming\x1b[0m',
    '\x1b[31mError executing prompt: bad token sk-secretkey1234567890\x1b[0m',
    '    at resolveModel (/app/cli.js:12:3)',
    '    at main (/app/cli.js:99:1)',
    'Node.js v22.14.0',
  ].join('\n')
  const summary = summarizeStderr(noisy)
  expect(summary).toContain('Error executing prompt: bad token [redacted]')
  expect(summary).not.toContain('sk-secretkey')
  expect(summary).not.toContain('at resolveModel')
  expect(summary).not.toContain('\x1b[')

  const veryLong = Array.from({ length: 30 }, (_, i) => `line ${i}: ${'detail '.repeat(12)}`).join('\n')
  expect(summarizeStderr(veryLong).length).toBeLessThanOrEqual(500)
  expect(summarizeStderr(veryLong)).toContain('line 29:')

  // Real Copilot failure shape: result event has exitCode 1, reason lives only in stderr.log.
  const copilotStderr =
    'Error executing prompt: Error: model resolution leaf failed: Auto preference "hydrafusion" is disabled: This tier is not available for the user\'s Copilot plan.; choose an enabled Auto preference or another model'
  expect(harnessFailure('Copilot', 1, 'Copilot exited 1', copilotStderr)).toBe(`Copilot exited 1: ${copilotStderr}`)
  expect(harnessFailure('OpenCode', 1, undefined, '\x1b[31mpermission denied\x1b[0m')).toBe('OpenCode exited 1: permission denied')
  expect(harnessFailure('Copilot', 1, 'Copilot exited 1', '')).toBe('Copilot exited 1')
  expect(harnessFailure('Copilot', 1, 'Rate limit exceeded', 'ignored stderr')).toBe('Rate limit exceeded')

  // A prior real Copilot error event is not overwritten by a trailing result exitCode 1.
  const card = { id: 'c', provider: 'harness', title: 't', model: 'auto', status: 'running', startedAt: 0, output: '', isThinking: true, activity: [], tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 } } as AgentCard
  for (const l of [
    '{"type":"session.error","data":{"message":"Model quota reached"}}',
    '{"type":"result","exitCode":1}',
  ]) {
    for (const ev of parseLine('copilot', l)) applyHarnessEvent(card, ev)
  }
  expect(card.error).toBe('Model quota reached')

  // Codex failure path also strips ANSI and redacts keys/tokens in stderr and events.
  expect(codexFailure('', '\x1b[2m2026-11-21T10:00:00Z\x1b[0m \x1b[31mERROR\x1b[0m auth failed: Bearer topsecret123456\n', 1)).toBe(
    'auth failed: [redacted]',
  )
  expect(codexFailure(JSON.stringify({ type: 'error', message: 'invalid key sk-codexsecret123456' }), '', 1)).toBe(
    'invalid key [redacted]',
  )
})

test('a failed harness run shows stderr in its card and report, marks delivered.txt with a timestamp, and delivers once even after 11 minutes', async ($, on) => {
  const start = 100_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-fail-harness' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  const root = 'test-home/.claude/agent-deck/harness-runs'
  const stderrReason =
    'Error executing prompt: Error: model resolution leaf failed: Auto preference "hydrafusion" is disabled: This tier is not available for the user\'s Copilot plan.; choose an enabled Auto preference or another model'
  const files = new Map<string, string>([
    [
      `${root}/run-fail/meta.json`,
      JSON.stringify({
        id: 'run-fail',
        harness: 'copilot',
        name: 'Copilot',
        color: '#8957E5',
        parser: 'copilot',
        title: 'Smoke test: Copilot',
        cwd: 'project',
        sessionId: 'sid-fail-harness',
        startedAt: start - 4000,
        model: 'hydrafusion',
      }),
    ],
    [`${root}/run-fail/exit.txt`, '1'],
    [
      `${root}/run-fail/events.jsonl`,
      [
        '{"type":"session.start","data":{"sessionId":"605c0f8e-5314-4c46-8658-6c3b7078873b"}}',
        '{"type":"result","sessionId":"605c0f8e-5314-4c46-8658-6c3b7078873b","exitCode":1}',
      ].join('\n') + '\n',
    ],
    [`${root}/run-fail/stderr.log`, `\x1b[31m${stderrReason} (token ghp_1234567890abcdef123456)\x1b[0m\n`],
    // A second already-delivered failed run whose timestamp is older than DELIVERY_CLAIM_TTL_MS must never re-deliver.
    [
      `${root}/run-old/meta.json`,
      JSON.stringify({
        id: 'run-old',
        harness: 'copilot',
        name: 'Copilot',
        color: '#8957E5',
        parser: 'copilot',
        title: 'Old failed run',
        cwd: 'project',
        sessionId: 'sid-fail-harness',
        startedAt: start - 15 * 60_000,
        model: 'hydrafusion',
      }),
    ],
    [`${root}/run-old/exit.txt`, '1'],
    [`${root}/run-old/events.jsonl`, '{"type":"result","exitCode":1}\n'],
    [`${root}/run-old/stderr.log`, 'old error\n'],
    [`${root}/run-old/delivered.txt`, String(start - 12 * 60_000)],
  ])
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root)
      ? ['run-fail', 'run-old'].map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }))
      : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  // Fail the first timestamp write to delivered.txt to verify we retry writing the marker without re-submitting.
  let failTimestampWriteOnce = true
  on('fs.write', (_$, e) => {
    const path = key(e.path)
    if (path === `${root}/run-fail/delivered.txt` && /^\d+$/.test(e.text) && failTimestampWriteOnce) {
      failTimestampWriteOnce = false
      return { deny: 'transient write error' }
    }
    files.set(path, e.text)
    return { value: undefined }
  })
  const submits: string[] = []
  on('prompt.submit', (_$, e) => {
    submits.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 8; i++) await clock.advance(500)

  // Delivered exactly once with the real stderr reason, redacted token, and plain Copilot model hint.
  expect(submits.length).toBe(1)
  expect(submits[0]).toContain(`Copilot exited 1: ${stderrReason} (token [redacted]). ${COPILOT_MODEL_HINT}`)
  expect(submits[0]).not.toContain('ghp_1234567890')
  expect(submits[0]).not.toContain('\x1b[')

  // delivered.txt holds a timestamp (never left as a claim), even after a transient write failure.
  const deliveredRaw = files.get(`${root}/run-fail/delivered.txt`) ?? ''
  expect(deliveredRaw).toMatch(/^\d+$/)
  expect(readDeliveryMark(deliveredRaw)).toEqual({ state: 'delivered' })
  expect(isDeliveryTaken(readDeliveryMark(deliveredRaw), start + 11 * 60_000)).toBe(true)

  // agent_result and the card's error line show the exact same reason and hint.
  const res = (await $.tool.call({ tool: 'mcp__agent-deck__agent_result', tool_use_id: 'res-fail', id: 'run-fail' })) as { result?: string }
  expect(res.result).toContain(`Copilot run run-fail failed: Copilot exited 1: ${stderrReason} (token [redacted]). ${COPILOT_MODEL_HINT}`)

  const ui = await mountPane($, 80)
  await ui.press({ key: 't-h-run-run-fail' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /Copilot exited 1: Error executing prompt:.*Pick another Copilot model in ⚙ Settings → Harnesses → Copilot\./ })).toBeDefined()
  await ui.unmount()

  // Advance 11 minutes (past the 10-minute claim TTL) and poll/reload again: nothing is delivered a second time.
  await clock.advance(11 * 60_000)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 6; i++) await clock.advance(500)
  expect(submits.length).toBe(1)
  expect(files.get(`${root}/run-fail/delivered.txt`)).toMatch(/^\d+$/)
})

test('a failed Codex run shows redacted stderr, marks delivered.txt with a timestamp, and delivers once even after 11 minutes', async ($, on) => {
  const start = 200_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-fail-codex' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  const root = 'test-home/.claude/agent-deck/runs'
  const files = new Map<string, string>([
    [
      `${root}/cx-fail/meta.json`,
      JSON.stringify({
        id: 'cx-fail',
        title: 'Failed Codex task',
        cwd: 'project',
        sessionId: 'sid-fail-codex',
        startedAt: start - 5000,
        model: 'gpt-6.1-sol',
      }),
    ],
    [`${root}/cx-fail/exit.txt`, '1'],
    [`${root}/cx-fail/events.jsonl`, '{"type":"thread.started","thread_id":"th-1"}\n'],
    [`${root}/cx-fail/stderr.log`, '\x1b[31m2026-11-21T10:00:00Z ERROR codex_core: auth rejected sk-secretcodex123456\x1b[0m\n'],
    // Already-delivered failed Codex run older than 11 minutes must never be delivered again.
    [
      `${root}/cx-old/meta.json`,
      JSON.stringify({
        id: 'cx-old',
        title: 'Old Codex failure',
        cwd: 'project',
        sessionId: 'sid-fail-codex',
        startedAt: start - 15 * 60_000,
      }),
    ],
    [`${root}/cx-old/exit.txt`, '1'],
    [`${root}/cx-old/events.jsonl`, ''],
    [`${root}/cx-old/stderr.log`, 'old failure\n'],
    [`${root}/cx-old/delivered.txt`, String(start - 12 * 60_000)],
  ])
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root)
      ? ['cx-fail', 'cx-old'].map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }))
      : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  on('fs.write', (_$, e) => {
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  const submits: string[] = []
  on('prompt.submit', (_$, e) => {
    submits.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  // pollRuns ticks every 2000ms: poll 1 claims, poll 2 submits and writes timestamp.
  for (let i = 0; i < 6; i++) await clock.advance(1000)

  expect(submits.length).toBe(1)
  expect(submits[0]).toContain('Background Codex run cx-fail ("Failed Codex task") failed')
  expect(submits[0]).toContain('codex_core: auth rejected [redacted]')
  expect(submits[0]).not.toContain('sk-secretcodex')
  expect(submits[0]).not.toContain('\x1b[')

  const deliveredRaw = files.get(`${root}/cx-fail/delivered.txt`) ?? ''
  expect(deliveredRaw).toMatch(/^\d+$/)
  expect(readDeliveryMark(deliveredRaw)).toEqual({ state: 'delivered' })
  expect(isDeliveryTaken(readDeliveryMark(deliveredRaw), start + 11 * 60_000)).toBe(true)

  const ui = await mountPane($, 80)
  await ui.press({ key: 't-codex-run-cx-fail' } as never)
  await ui.redraw()
  expect(await ui.find({ text: /codex_core: auth rejected \[redacted\]/ })).toBeDefined()
  await ui.unmount()

  // Advance 11 minutes and poll/reload again: nothing is delivered a second time.
  await clock.advance(11 * 60_000)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 6; i++) await clock.advance(1000)
  expect(submits.length).toBe(1)
  expect(files.get(`${root}/cx-fail/delivered.txt`)).toMatch(/^\d+$/)
})

test('a slow prompt.submit for one run does not leave another claimed run stuck as a claim', async ($, on) => {
  const start = 300_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-concurrent' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  const root = 'test-home/.claude/agent-deck/harness-runs'
  const files = new Map<string, string>()
  for (const id of ['run-slow', 'run-fast']) {
    files.set(
      `${root}/${id}/meta.json`,
      JSON.stringify({ id, harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: id, cwd: 'project', sessionId: 'sid-concurrent', startedAt: start - 3000 }),
    )
    files.set(`${root}/${id}/exit.txt`, id === 'run-slow' ? '1' : '0')
    files.set(`${root}/${id}/events.jsonl`, id === 'run-slow' ? '{"type":"result","exitCode":1}\n' : '{"type":"assistant.message","data":{"content":"ok"}}\n')
    files.set(`${root}/${id}/stderr.log`, id === 'run-slow' ? 'slow error\n' : '')
  }
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root)
      ? ['run-slow', 'run-fast'].map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }))
      : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  on('fs.write', (_$, e) => {
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  let releaseSlow!: () => void
  const submits: string[] = []
  on('prompt.submit', async (_$, e) => {
    submits.push(e.text)
    if (e.text.includes('run-slow')) await new Promise<void>(r => { releaseSlow = r })
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 6; i++) await clock.advance(500)

  // While run-slow is still waiting in prompt.submit, run-fast has already been submitted and stamped as delivered.
  expect(submits.length).toBe(2)
  expect(files.get(`${root}/run-fast/delivered.txt`)).toMatch(/^\d+$/)
  expect(files.get(`${root}/run-slow/delivered.txt`)).toMatch(/^claim \S+ \d+$/)

  // Once run-slow finishes prompt.submit, its delivered.txt becomes a timestamp too.
  releaseSlow()
  for (let i = 0; i < 4; i++) await clock.advance(500)
  expect(files.get(`${root}/run-slow/delivered.txt`)).toMatch(/^\d+$/)
  expect(submits.length).toBe(2)
})

test('Copilot Fusion runs as --model without --auto-tier, skips inherited route effort, and plan-disabled errors add a plain hint', () => {
  const copilot = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  expect(isFusionModel('hydrafusion')).toBe(true)
  expect(isFusionModel('hydrafusion-max')).toBe(true)
  expect(isFusionModel('auto')).toBe(false)

  // Direct Fusion model: --model hydrafusion, no --auto-tier, no --experimental, no --reasoning-effort.
  const direct = harnessArgs(copilot, { prompt: 'Hello', model: 'hydrafusion' })
  expect(direct).toContain('--model')
  expect(direct[direct.indexOf('--model') + 1]).toBe('hydrafusion')
  expect(direct).not.toContain('--auto-tier')
  expect(direct).not.toContain('--experimental')
  expect(direct).not.toContain('--reasoning-effort')

  // Explicit effort still passes through when asked directly.
  const withEffort = harnessArgs(copilot, { prompt: 'Hello', model: 'hydrafusion', effort: 'low' })
  expect(withEffort.slice(0, 2)).toEqual(['--reasoning-effort', 'low'])
  expect(withEffort).not.toContain('--auto-tier')

  // Task routing does not inherit a route's effort onto a Copilot Fusion model unless passed explicitly.
  const hs = [{ ...copilot, model: 'hydrafusion' }]
  const routing = {
    isOn: true,
    routes: [
      { task: 'review', target: 'copilot', effort: 'high' },
      { task: 'implement', target: 'copilot', model: 'gpt-6-luna', effort: 'high' },
    ],
  }
  expect(resolveRun({ task: 'review' }, routing, hs, false)).toEqual({ harness: 'copilot', model: undefined, effort: undefined })
  expect(resolveRun({ task: 'review', effort: 'low' }, routing, hs, false)).toEqual({ harness: 'copilot', model: undefined, effort: 'low' })
  expect(resolveRun({ task: 'implement', model: 'hydrafusion' }, routing, hs, false)).toEqual({ harness: 'copilot', model: 'hydrafusion', effort: undefined })
  expect(resolveRun({ task: 'implement' }, routing, hs, false)).toEqual({ harness: 'copilot', model: 'gpt-6-luna', effort: 'high' })

  // Plan-disabled / unavailable Copilot errors get a plain hint; other parsers and unrelated errors do not.
  expect(copilotFailureHint('copilot', 'This tier is not available for the user\'s Copilot plan.')).toBe(COPILOT_MODEL_HINT)
  expect(copilotFailureHint('copilot', 'Auto preference "hydrafusion" is disabled')).toBe(COPILOT_MODEL_HINT)
  expect(copilotFailureHint('copilot', 'network timed out')).toBeUndefined()
  expect(copilotFailureHint('opencode', 'feature is disabled')).toBeUndefined()
  expect(harnessFailure('Copilot', 1, 'Copilot exited 1', 'Model hydrafusion-max is disabled', 'copilot')).toBe(
    `Copilot exited 1: Model hydrafusion-max is disabled. ${COPILOT_MODEL_HINT}`,
  )
  expect(harnessFailure('OpenCode', 1, undefined, 'feature is disabled', 'opencode')).toBe('OpenCode exited 1: feature is disabled')
})

test('session.end releases unsent delivery claims so a replacement copy delivers right away without waiting 10 minutes', async ($, on) => {
  const start = 400_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-reload-claim' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sid-reload-claim' }) as never)
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  const root = 'test-home/.claude/agent-deck/harness-runs'
  const files = new Map<string, string>([
    [
      `${root}/run-claim/meta.json`,
      JSON.stringify({ id: 'run-claim', harness: 'antigravity', name: 'Antigravity', color: '#3186FF', parser: 'antigravity', title: 'Smoke test', cwd: 'project', sessionId: 'sid-reload-claim', startedAt: start - 5000 }),
    ],
    [`${root}/run-claim/exit.txt`, '0'],
    [`${root}/run-claim/events.jsonl`, '{"event":"result","result":{"status":"SUCCESS","response":"0.17.5"}}\n'],
  ])
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root) ? [{ name: 'run-claim', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  on('fs.write', (_$, e) => {
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  const submits: string[] = []
  on('prompt.submit', (_$, e) => {
    submits.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  // Poll 1 writes the claim, before Poll 2 submits.
  await clock.advance(1000)
  expect(files.get(`${root}/run-claim/delivered.txt`)).toMatch(/^claim \S+ \d+$/)
  expect(submits.length).toBe(0)

  // A reload/end before Poll 2 releases the unsent claim immediately.
  await $.session.end({ reason: 'other' } as never)
  expect(files.get(`${root}/run-claim/delivered.txt`)).toBe('')

  // Next copy starts 2 seconds later and delivers right away (no 10-minute wait).
  await clock.advance(2000)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 6; i++) await clock.advance(500)
  expect(submits.length).toBe(1)
  expect(files.get(`${root}/run-claim/delivered.txt`)).toMatch(/^\d+$/)
})

// ---------- review regression tests (0.17.6) ----------

test('1a: a second copy paused after reading an empty delivered.txt never overwrites a delivered timestamp or submits twice', async ($, on) => {
  const start = 500_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-race-copy' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  const root = 'test-home/.claude/agent-deck/harness-runs'
  const deliveredPath = `${root}/run-race/delivered.txt`
  const files = new Map<string, string>([
    [
      `${root}/run-race/meta.json`,
      JSON.stringify({ id: 'run-race', harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'Race test', cwd: 'project', sessionId: 'sid-race-copy', startedAt: start - 5000 }),
    ],
    [`${root}/run-race/exit.txt`, '0'],
    [`${root}/run-race/events.jsonl`, '{"type":"assistant.message","data":{"content":"Done cleanly"}}\n'],
  ])
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root) ? [{ name: 'run-race', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] : [],
  }))
  // Pause Copy B right after it reads an empty delivered.txt while Copy A completes and stamps a timestamp.
  let pauseFirstDeliveredRead = true
  let releasePausedRead!: () => void
  let readStarted!: () => void
  const firstReadPending = new Promise<void>(r => { readStarted = r })
  on('fs.read', async (_$, e) => {
    const p = key(e.path)
    if (p === deliveredPath && pauseFirstDeliveredRead) {
      pauseFirstDeliveredRead = false
      const stale = files.get(p)
      readStarted()
      await new Promise<void>(r => { releasePausedRead = r })
      return stale === undefined ? { deny: 'not found' } : { value: stale }
    }
    const text = files.get(p)
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  on('fs.write', (_$, e) => {
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  const submits: string[] = []
  on('prompt.submit', (_$, e) => {
    submits.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  // Poll 1 starts and pauses inside Copy B's read of empty delivered.txt.
  const tick1 = clock.advance(1000)
  await firstReadPending
  // Meanwhile Copy A claims, submits, and stamps delivered.txt with a timestamp.
  const copyAReport = '[agent-deck] Background Copilot run run-race ("Race test") finished after 5s. Its report:\n\nDone cleanly\n\n[Copilot run run-race · harness copilot · model default]'
  await $.prompt.submit({ text: copyAReport, wait: false, origin: { kind: 'plugin', plugin: 'agent-deck-other' } } as never)
  files.set(deliveredPath, String(start + 1200))
  expect(submits.length).toBe(1)

  // Resume Copy B with its stale empty read, then advance several polls.
  releasePausedRead()
  await tick1
  for (let i = 0; i < 6; i++) await clock.advance(1000)

  // Copy B must never overwrite the delivered timestamp with a claim or submit a second time.
  expect(files.get(deliveredPath)).toBe(String(start + 1200))
  expect(submits.length).toBe(1)
})

test('1b: a reload right after prompt acceptance before delivered.txt is stamped does not deliver a second time', async ($, on) => {
  const start = 550_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-reload-accepted' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sid-reload-accepted' }) as never)
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  const root = 'test-home/.claude/agent-deck/harness-runs'
  const deliveredPath = `${root}/run-accepted/delivered.txt`
  const files = new Map<string, string>([
    [
      `${root}/run-accepted/meta.json`,
      JSON.stringify({ id: 'run-accepted', harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'Accepted before stamp', cwd: 'project', sessionId: 'sid-reload-accepted', startedAt: start - 4000 }),
    ],
    [`${root}/run-accepted/exit.txt`, '0'],
    [`${root}/run-accepted/events.jsonl`, '{"type":"assistant.message","data":{"content":"Report body"}}\n'],
  ])
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root) ? [{ name: 'run-accepted', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  // Block timestamp writes during the first copy so delivered.txt never gets stamped before reload.
  let blockTimestampWrites = true
  on('fs.write', (_$, e) => {
    const p = key(e.path)
    if (p === deliveredPath && /^\d+$/.test(e.text) && blockTimestampWrites) return { deny: 'reload cut off write' }
    files.set(p, e.text)
    return { value: undefined }
  })
  const submits: string[] = []
  on('prompt.submit', (_$, e) => {
    submits.push(e.text)
    return { text: e.text }
  })

  // Simulate Copy A accepting the report right before a reload (before delivered.txt is stamped).
  // After reload, Copy B has fresh empty module memory (deliveries Map is gone) while $.state/$.store survive.
  const acceptedText = '[agent-deck] Background Copilot run run-accepted ("Accepted before stamp") finished after 4s. Its report:\n\nReport body\n\n[Copilot run run-accepted · harness copilot · model default]'
  await $.prompt.submit({ text: acceptedText, wait: false, origin: { kind: 'plugin', plugin: 'agent-deck' } } as never)
  expect(submits.length).toBe(1)
  // delivered.txt was never stamped before the reload (still empty or stale claim).
  files.set(deliveredPath, deliveryClaim('old-copy-before-reload', start - 11 * 60_000))

  // Reloaded copy starts with empty module memory and polls the run folder.
  blockTimestampWrites = false
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 6; i++) await clock.advance(1000)

  // Must NOT submit a second time, and delivered.txt gets stamped with a timestamp.
  expect(submits.length).toBe(1)
  expect(files.get(deliveredPath)).toMatch(/^\d+$/)
})

test('2: redacts credential fields by name regardless of value shape and scrubs known odd-shaped env secrets', () => {
  const cases = [
    ['x-api-key: fixture-key', 'fixture-key'],
    ['X-API-Key: short1', 'short1'],
    ['api-key: my-key-val', 'my-key-val'],
    ['api_key: under_val', 'under_val'],
    ['apikey: plainkey', 'plainkey'],
    ['Authorization: Basic dXNlcjpwYXNz', 'dXNlcjpwYXNz'],
    ['authorization: custom-auth-val', 'custom-auth-val'],
    ['{"apiKey": "short-json-key", "status": 401}', 'short-json-key'],
    ['{"x-api-key": "hdr-json-key"}', 'hdr-json-key'],
    ['{"access_token": "tok-123", "secret": "sec-456", "password": "pw-789"}', 'tok-123'],
    ['OPENAI_API_KEY=plainshort', 'plainshort'],
    ['ANTHROPIC_API_KEY="quoted key"', 'quoted key'],
    ['access_token=abc123&mode=fast', 'abc123'],
    ['token: shorttok', 'shorttok'],
    ['secret=mysec', 'mysec'],
    ['password: hunter2', 'hunter2'],
  ] as const
  for (const [input, secret] of cases) {
    const out = redactSecrets(input)
    expect(out).toContain('[redacted]')
    expect(out.includes(secret)).toBe(false)
  }
  // Known env secret of an odd short shape with no prefix or field label is still redacted.
  const odd = 'q7!z'
  const out = (redactSecrets as (s: string, secrets?: readonly string[]) => string)(`gateway rejected ${odd} on request`, [odd])
  expect(out).toContain('[redacted]')
  expect(out.includes(odd)).toBe(false)
})

test('3: evicting a finished harness card mid-delivery does not strand its report', async ($, on) => {
  const start = 600_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-evict' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  let spawnCount = 0
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: `filler-${++spawnCount}` }))
  on('turn.complete', () => ({ text: '' }))

  const root = 'test-home/.claude/agent-deck/harness-runs'
  const files = new Map<string, string>([
    [
      `${root}/run-evict/meta.json`,
      JSON.stringify({ id: 'run-evict', harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'Evicted mid-delivery', cwd: 'project', sessionId: 'sid-evict', startedAt: start - 5000 }),
    ],
    [`${root}/run-evict/exit.txt`, '0'],
    [`${root}/run-evict/events.jsonl`, '{"type":"assistant.message","data":{"content":"Must still arrive"}}\n'],
  ])
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root) ? [{ name: 'run-evict', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  on('fs.write', (_$, e) => {
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  const submits: string[] = []
  on('prompt.submit', (_$, e) => {
    submits.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  // Poll 1 finishes the run and writes a claim; delivery is still pending.
  await clock.advance(1000)
  expect(files.get(`${root}/run-evict/delivered.txt`)).toMatch(/^claim /)
  expect(submits.length).toBe(0)

  // Spawn 40 other cards so h-run-run-evict (oldest finished card) is evicted past MAX_CARDS (40).
  for (let i = 0; i < 40; i++) {
    await $.agent.spawn({
      tool_use_id: `tu-${i}`, prompt: 'work', description: `job ${i}`, subagentType: 'Explore',
      provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
    })
  }

  // Subsequent polls must still deliver run-evict's report once.
  for (let i = 0; i < 6; i++) await clock.advance(1000)
  expect(submits.length).toBe(1)
  expect(submits[0]).toContain('Must still arrive')
  expect(files.get(`${root}/run-evict/delivered.txt`)).toMatch(/^\d+$/)
})

test('5a: mergeSavedCards enforces a total serialized byte budget under 1.5 MB', () => {
  const now = 20 * 86_400_000
  const bigOutput = 'a'.repeat(6000)
  const stored: Record<string, { savedAt: number; cards: AgentCard[] }> = {}
  // 18 sessions x 40 cards x 6KB output ≈ 4.4 MB without a byte budget.
  for (let s = 0; s < 17; s++) {
    stored[`sid-${String(s).padStart(2, '0')}`] = {
      savedAt: now - (18 - s) * 60_000,
      cards: Array.from({ length: 40 }, (_, i) => sampleCard({ id: `s${s}-c${i}`, output: bigOutput })),
    }
  }
  const currentCards = Array.from({ length: 40 }, (_, i) => sampleCard({ id: `cur-c${i}`, output: bigOutput }))
  const merged = mergeSavedCards(stored, 'sid-current', currentCards, now, { maxCards: 40, maxOutput: 6000 })
  const bytes = new TextEncoder().encode(JSON.stringify(merged)).length
  expect(bytes).toBeLessThanOrEqual(1_500_000)
  // Current session survives, oldest sessions were dropped first.
  expect(merged['sid-current']).toBeDefined()
  expect(merged['sid-00']).toBeUndefined()
  expect(merged['sid-16']).toBeDefined()
})

test('5b: card save failure logs a short warning once instead of swallowing silently', async ($, on) => {
  const clock = mock.clock(on, { now: 100_000 })
  on('store.get', (_$, e) => ({ value: e.key === 'harnesses' ? [] : e.key === 'codex-enabled' ? false : undefined }))
  on('store.set', (_$, e) => {
    if (e.key === 'cards' || e.key.startsWith('cards:') || e.key === 'cards-index') {
      return { deny: 'store quota exceeded (4 MiB)' }
    }
    return { value: undefined }
  })
  on('store.delete', () => ({ value: undefined }))
  const logs: string[] = []
  on('ui.log', (_$, e) => {
    logs.push(String((e as { text?: string }).text ?? e))
    return { value: undefined } as never
  })
  on('session.id', () => ({ value: 'sid-save-fail' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: `a-${++n}` }))

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({
    tool_use_id: 'tu-1', prompt: 'p1', description: 'd1', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  await $.agent.spawn({
    tool_use_id: 'tu-2', prompt: 'p2', description: 'd2', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  await clock.advance(300)

  const warnings = logs.filter(l => /could not save.*cards/i.test(l))
  expect(warnings.length).toBe(1)
})

test('6: cards migrate from legacy shared key to per-session keys and concurrent sessions do not overwrite each other', async ($, on) => {
  const now = 30 * 86_400_000
  const clock = mock.clock(on, { now })
  const legacyA = sampleCard({ id: 'legacy-a', title: 'Legacy A' })
  const legacyB = sampleCard({ id: 'legacy-b', title: 'Legacy B' })
  const store = memStore(on, {
    harnesses: [],
    'codex-enabled': false,
    cards: {
      'sid-a': { savedAt: now - 10_000, cards: [legacyA] },
      'sid-b': { savedAt: now - 5_000, cards: [legacyB] },
    },
  })
  let currentSid = 'sid-a'
  on('session.id', () => ({ value: currentSid }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: `agent-${++n}` }))

  // First load migrates legacy `cards` into `cards:<sid>` + `cards-index`, then deletes `cards`.
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  expect(store.has('cards')).toBe(false)
  expect(store.has('cards:sid-a')).toBe(true)
  expect(store.has('cards:sid-b')).toBe(true)
  expect(store.has('cards-index')).toBe(true)

  // Session A saves a new card; meanwhile Session B writes its own key directly (concurrent session).
  await $.agent.spawn({
    tool_use_id: 'tu-a', prompt: 'pa', description: 'Session A task', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  store.set('cards:sid-b', { savedAt: now + 1000, cards: [legacyB, sampleCard({ id: 'b-concurrent', title: 'Concurrent B' })] })
  await clock.advance(300)

  // Session A's save must not overwrite Session B's concurrent save.
  const savedA = store.get('cards:sid-a') as { cards: AgentCard[] }
  const savedB = store.get('cards:sid-b') as { cards: AgentCard[] }
  expect(savedA.cards.map(c => c.id)).toContain('agent-1')
  expect(savedB.cards.map(c => c.id)).toEqual(['legacy-b', 'b-concurrent'])
})

test('7: reopening a session does not duplicate external Codex output when the watcher replays from byte 0', async ($, on) => {
  const now = 40 * 86_400_000
  const clock = mock.clock(on, { now })
  const savedExt = sampleCard({
    id: 'codex-th-replay',
    provider: 'codex',
    isExternal: true,
    threadId: 'th-replay',
    title: 'External Codex run',
    status: 'done',
    startedAt: now - 10_000,
    endedAt: now - 5_000,
    lastEventAt: now - 5_000,
    output: 'Unique rollout message.\n',
    activity: [{ id: 'a1', label: '$ git status', status: 'done' }],
  })
  mock.store(on, {
    harnesses: [],
    'codex-enabled': true,
    cards: { 'sid-replay': { savedAt: now - 5_000, cards: [savedExt] } },
  })
  on('session.id', () => ({ value: 'sid-replay' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    const events = [
      { t: 'meta', f: 'th-replay', ts: now - 10_000, cwd: 'project' },
      { t: 'act', f: 'th-replay', ts: now - 8_000, id: 'a1', label: '$ git status', status: 'done' },
      { t: 'msg', f: 'th-replay', ts: now - 6_000, text: 'Unique rollout message.' },
      { t: 'task', f: 'th-replay', ts: now - 5_000, state: 'done' },
    ]
    yield { stream: 'stdout', text: events.map(e => JSON.stringify(e)).join('\n') + '\n' } as never
    return { value: { exitCode: 0 } } as never
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.advance(300)

  const ui = await mountPane($, 80)
  await ui.press({ key: 't-codex-th-replay' } as never)
  await ui.redraw()
  const matches = await ui.findAll({ type: 'Markdown', text: /Unique rollout message\./ })
  expect(matches.length).toBe(1)
  await ui.unmount()
})

test('8: a first Codex limits failure with zero windows still renders the Codex error row and Retry button', async ($, on) => {
  const now = Date.UTC(2026, 10, 21, 12)
  const clock = mock.clock(on, { now })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-codex-first-fail' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: now, context: { tokens: 0 }, rateLimits: [] } as never,
  }))
  on('process.spawn', async function* () {
    return { value: { exitCode: 0 } } as never
  })
  let calls = 0
  let succeed = false
  on('process.run', async (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/codex-limits.mjs'))) {
      calls++
      if (!succeed) {
        return { value: { exitCode: 0, stdout: JSON.stringify({ error: 'not logged in' }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      }
      return {
        value: {
          exitCode: 0,
          stdout: JSON.stringify({
            ts: now + 1000,
            source: 'live',
            limits: { windows: [{ minutes: 300, percent: 15, resetsAt: now + 3_600_000 }], plan: 'plus' },
          }),
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(calls).toBe(1)

  const ui = await mountPane($, 80)
  expect(await ui.find({ text: 'Live reading failed: not logged in' })).toBeDefined()
  expect((await ui.find({ key: 'lim-codex-retry' }))?.text).toBe('Retry')

  // Pressing Retry succeeds and replaces the failure row with live windows.
  succeed = true
  await ui.press({ key: 'lim-codex-retry' } as never)
  await clock.settle()
  await ui.redraw()
  expect(calls).toBe(2)
  expect(await ui.find({ text: /Live reading failed/ })).toBeUndefined()
  expect(await ui.find({ text: '15%' })).toBeDefined()
  await ui.unmount()
})

test('5c: planCardsSave trims output of oldest finished cards first to stay within byte budget', () => {
  const now = 50 * 86_400_000
  const oldDone = sampleCard({ id: 'done-1', status: 'done', output: 'x'.repeat(2000) })
  const newDone = sampleCard({ id: 'done-2', status: 'done', output: 'y'.repeat(2000) })
  const live = sampleCard({ id: 'live-1', status: 'running', output: 'z'.repeat(1200) })
  const plan = planCardsSave({}, 'sid-trim', [oldDone, newDone, live], now, { maxCards: 40, maxOutput: 6000, maxBytes: 4200 })
  expect(plan.entry).toBeDefined()
  // All three cards remain listed, oldest finished card's output was trimmed first, and running card's output is intact.
  expect(plan.entry!.cards.map(c => c.id)).toEqual(['done-1', 'done-2', 'live-1'])
  expect(plan.entry!.cards[0]!.output.length).toBeLessThan(oldDone.output.length)
  expect(plan.entry!.cards[2]!.output.length).toBe(1200)
})

test('7b: applyToCard ignores replayed events at or below rolloutOffset and applies newer events', () => {
  const card = sampleCard({
    id: 'codex-th-off',
    provider: 'codex',
    isExternal: true,
    threadId: 'th-off',
    status: 'running',
    output: 'Already seen.\n',
    rolloutOffset: 250,
    lastEventAt: 1000,
  })
  applyToCard(card, { t: 'msg', f: 'th-off', ts: 900, off: 200, text: 'Already seen.' })
  applyToCard(card, { t: 'msg', f: 'th-off', ts: 1000, off: 250, text: 'Already seen.' })
  expect(card.output).toBe('Already seen.\n')
  applyToCard(card, { t: 'msg', f: 'th-off', ts: 1100, off: 320, text: 'Fresh output.' })
  expect(card.output).toBe('Already seen.\nFresh output.\n')
  expect(card.rolloutOffset).toBe(320)
})

test('8b: Codex enabled with no reading yet and no error still shows Usage limits with Refresh and Retry', async ($, on) => {
  const now = Date.UTC(2026, 10, 21, 12)
  mock.clock(on, { now })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-codex-empty' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: now, context: { tokens: 0 }, rateLimits: [] } as never }))
  on('process.spawn', async function* () {
    return { value: { exitCode: 0 } } as never
  })
  // Never resolves on first read so lim.codex is empty and lim.codexError is undefined.
  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/codex-limits.mjs'))) return new Promise(() => {})
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  const ui = await mountPane($, 80)
  expect((await ui.find({ key: 'lim-refresh' }))?.text).toBe('↻ Refresh')
  expect((await ui.find({ key: 'lim-codex-retry' }))?.text).toBe('Retry')
  expect(await ui.find({ text: 'no reading yet' })).toBeDefined()
  await ui.unmount()
})

test('9a: parseRunPid and deadRunnerFailure decide dead harness runs purely', () => {
  expect(parseRunPid('42310\n')).toBe(42310)
  expect(parseRunPid('  99 ')).toBe(99)
  expect(parseRunPid('')).toBeUndefined()
  expect(parseRunPid('0')).toBeUndefined()
  expect(parseRunPid('-5')).toBeUndefined()
  expect(parseRunPid('abc')).toBeUndefined()
  expect(parseRunPid(undefined)).toBeUndefined()

  expect(deadRunnerFailure({ hasExit: false, pid: 42310, isPidAlive: false })).toBe(DEAD_RUNNER_REASON)
  expect(deadRunnerFailure({ hasExit: true, pid: 42310, isPidAlive: false })).toBeUndefined()
  expect(deadRunnerFailure({ hasExit: false, pid: 42310, isPidAlive: true })).toBeUndefined()
  expect(deadRunnerFailure({ hasExit: false, pid: 42310, isPidAlive: undefined })).toBeUndefined()
  expect(deadRunnerFailure({ hasExit: false, pid: undefined, isPidAlive: false })).toBeUndefined()
})

test('9b: polling a running harness card whose pid is gone marks it failed with a plain reason and delivers once', async ($, on) => {
  const start = 700_000
  const clock = mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-dead-runner' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))

  const root = 'test-home/.claude/agent-deck/harness-runs'
  const files = new Map<string, string>([
    [
      `${root}/run-dead/meta.json`,
      JSON.stringify({ id: 'run-dead', harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'Orphaned task', cwd: 'project', sessionId: 'sid-dead-runner', startedAt: start - 30_000 }),
    ],
    [`${root}/run-dead/pid.txt`, '999999'],
    [`${root}/run-dead/events.jsonl`, '{"type":"assistant.message","data":{"content":"Partial progress"}}\n'],
  ])
  const key = (p: string) => {
    const path = p.replace(/\\/g, '/')
    return path.slice(Math.max(0, path.indexOf(root)))
  }
  on('fs.list', (_$, e) => ({
    value: key(e.path).endsWith(root) ? [{ name: 'run-dead', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }] : [],
  }))
  on('fs.read', (_$, e) => {
    const text = files.get(key(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })
  on('fs.exists', (_$, e) => ({ value: files.has(key(e.path)) }))
  on('fs.write', (_$, e) => {
    files.set(key(e.path), e.text)
    return { value: undefined }
  })
  const pidChecks: string[] = []
  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/pid-alive.mjs'))) {
      pidChecks.push(argv.at(-1) ?? '')
      return { value: { exitCode: 0, stdout: JSON.stringify({ alive: false }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const submits: string[] = []
  on('prompt.submit', (_$, e) => {
    submits.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 6; i++) await clock.advance(1000)

  expect(pidChecks).toEqual(['999999'])
  expect(submits.length).toBe(1)
  expect(submits[0]).toContain(DEAD_RUNNER_REASON)
  expect(files.get(`${root}/run-dead/delivered.txt`)).toMatch(/^\d+$/)

  const ui = await mountPane($, 80)
  expect(await ui.find({ text: /Finished · 1/ })).toBeDefined()
  await ui.press({ key: 't-h-run-run-dead' } as never)
  await ui.redraw()
  expect(await ui.find({ text: DEAD_RUNNER_REASON })).toBeDefined()
  await ui.unmount()

  // Even after a reload with exit.txt still missing, the dead run is not delivered a second time.
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 6; i++) await clock.advance(1000)
  expect(submits.length).toBe(1)
})

// ---------- 0.18.0: robust Codex watcher, fallbacks, slider & remote sessions ----------

test('parseCodexShellCommand detects codex exec/e in Bash and PowerShell, resolves relative cd/-C paths, subshells, and resume ids', () => {
  // Real command shape from scratchpad review run.
  const realCmd =
    'S="C:\\Users\\sasch\\AppData\\Local\\Temp\\claude\\6ed336ddc8f199d9\\8fcc9dd0-7e34-4983-94c3-a2f261ee4170\\scratchpad"; ' +
    '"$(npm prefix -g)/codex.cmd" exec --skip-git-repo-check -C "$S/review" -'
  expect(parseCodexShellCommand(realCmd, 'C:\\src\\proj')).toEqual({
    dirs: ['c:/users/sasch/appdata/local/temp/claude/6ed336ddc8f199d9/8fcc9dd0-7e34-4983-94c3-a2f261ee4170/scratchpad/review'],
    threads: [],
  })

  // #10: step-by-step relative cd + -C records ONLY the final launch directory, not intermediate cd dirs.
  expect(parseCodexShellCommand('cd C:/org; cd repo; codex exec -C ../shared -', 'C:/start')).toEqual({
    dirs: ['c:/org/shared'],
    threads: [],
  })

  // #10: subshell parentheses restore cwd for later commands.
  expect(parseCodexShellCommand('(cd /other && codex exec "a"); codex exec "b"', '/base')).toEqual({
    dirs: ['/other', '/base'],
    threads: [],
  })

  // PowerShell variable assignment, call operator and --cd.
  expect(
    parseCodexShellCommand('$S = "C:\\temp\\work"; & "C:\\npm\\codex.exe" exec --cd "$S\\sub" "review this"', 'C:\\start'),
  ).toEqual({ dirs: ['c:/temp/work/sub'], threads: [] })

  // cd + codex e shorthand + --cd overrides cd.
  expect(parseCodexShellCommand('cd "/tmp/my dir" && codex -m gpt-6 e --cd=/tmp/other "hi"', '/start')).toEqual({
    dirs: ['/tmp/other'],
    threads: [],
  })

  // #2: `codex exec resume <thread-id>` extracts the resumed thread id.
  expect(parseCodexShellCommand('codex exec resume 019abc-def123 "continue"', 'C:\\src\\proj')).toEqual({
    dirs: ['c:/src/proj'],
    threads: ['019abc-def123'],
  })

  // Unresolved variables and subshells on explicit -C/--cd skip recording a dir (never falsely claim baseCwd).
  expect(parseCodexShellCommand('codex exec -C "$UNKNOWN/review" --cd "$(mktemp -d)" -', 'C:\\src\\proj')).toEqual({
    dirs: [],
    threads: [],
  })

  // #10: normWatchPath normalizes extended Windows paths and UNC paths identically.
  expect(normWatchPath('\\\\?\\C:\\src\\Repo\\')).toBe('c:/src/repo')
  expect(normWatchPath('//?/C:/src/Repo')).toBe('c:/src/repo')
  expect(normWatchPath('/c/src/Repo')).toBe('c:/src/repo')
  expect(normWatchPath('\\\\?\\UNC\\server\\share\\sub\\')).toBe('//server/share/sub')
  expect(normWatchPath('\\\\server\\share\\sub')).toBe('//server/share/sub')

  // Non-exec codex commands and echoed strings are ignored.
  expect(parseCodexShellCommand('codex --version')).toBeUndefined()
  expect(parseCodexShellCommand('echo "codex exec -C /tmp/a"')).toBeUndefined()
  expect(parseCodexShellCommand('git status')).toBeUndefined()
})

test('Bash and PowerShell hooks write directory-scoped claims only on allowed calls, never on denied calls (#1, #9)', async ($, on) => {
  const start = Date.UTC(2026, 10, 28, 10)
  mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-bash-obs' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  const normKey = (p: string) => p.replace(/\\/g, '/')
  const written = new Map<string, string>()
  on('fs.read', (_$, e) => {
    const v = written.get(normKey(e.path))
    return v === undefined ? { deny: 'not found' } : { value: v }
  })
  on('fs.write', (_$, e) => {
    written.set(normKey(e.path), e.text)
    return { value: undefined }
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    await new Promise(() => {})
    return { value: { code: 0, signal: null } }
  })
  on('tool.call', (_$, e) => {
    const cmd = String((e as { command?: string }).command ?? '')
    if (cmd.includes('DENY_ME')) return { deny: 'permission denied' }
    return { result: 'ok' }
  })

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })

  // #1: Denied call must NOT write any claim.
  const deniedRes = await $.tool.call({
    tool: 'Bash',
    tool_use_id: 'bash-denied',
    command: 'codex exec -C "C:\\Temp\\DENY_ME" -',
  } as never)
  expect(deniedRes).toEqual({ deny: 'permission denied' })
  const controlPath = normKey('C:\\Users\\me/.claude/agent-deck/watch/sid-bash-obs.json')
  expect(written.has(controlPath)).toBe(false)

  // #9: Two concurrent allowed calls serialize through the control queue without losing either claim.
  const [bashRes, psRes] = await Promise.all([
    $.tool.call({
      tool: 'Bash',
      tool_use_id: 'bash-1',
      command: '"$(npm prefix -g)/codex.cmd" exec -C "C:\\Temp\\rev1" -',
    } as never),
    $.tool.call({
      tool: 'PowerShell',
      tool_use_id: 'ps-1',
      command: '$D = "C:\\Temp\\rev2"; codex.exe exec --cd "$D" -',
    } as never),
  ])
  expect(bashRes).toEqual({ result: 'ok' })
  expect(psRes).toEqual({ result: 'ok' })

  const control = JSON.parse(written.get(controlPath) ?? '{}') as {
    roots: string[]
    threads: string[]
    claims: { from: number; to: number; dirs: string[] }[]
  }
  expect(control.roots).toEqual([])
  expect(control.claims.length).toBe(2)
  expect(control.claims.map(c => c.dirs).sort()).toEqual([['c:/temp/rev1'], ['c:/temp/rev2']])
  expect(control.claims[0]?.from).toBe(start - 5_000)
  expect(control.claims[0]?.to).toBe(start + 10 * 60_000)
})

test('foreign Codex runs show a dim line with Show here that imports thread ids only, preserves notices on write failure, and clears on adoptThread (#1, #3, #9)', async ($, on) => {
  const start = Date.UTC(2026, 10, 28, 10)
  mock.clock(on, { now: start })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-foreign' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  const normKey = (p: string) => p.replace(/\\/g, '/')
  const written = new Map<string, string>()
  let failWrite = true
  on('fs.read', (_$, e) => {
    const v = written.get(normKey(e.path))
    return v === undefined ? { deny: 'not found' } : { value: v }
  })
  on('fs.write', (_$, e) => {
    if (failWrite && normKey(e.path).includes('/watch/')) return { deny: 'disk full' }
    written.set(normKey(e.path), e.text)
    return { value: undefined }
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    yield { stream: 'stdout' as const, text: JSON.stringify({ t: 'foreign', f: 'f-1', ts: start + 10, cwd: 'C:\\other\\a' }) + '\n' }
    yield { stream: 'stdout' as const, text: JSON.stringify({ t: 'foreign', f: 'f-2', ts: start + 20, cwd: 'C:\\other\\b' }) + '\n' }
    await new Promise(() => {})
    return { value: { code: 0, signal: null } }
  })

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })

  const ui = await mountPane($, 60)
  expect(await ui.find({ text: /Codex ran 2 times elsewhere/ })).toBeDefined()
  expect(await ui.find({ key: 'codex-foreign-show' })).toBeDefined()

  // #9: Failed write must NOT clear the foreign notices.
  await ui.press({ key: 'codex-foreign-show' } as never)
  await ui.redraw()
  expect(await ui.find({ key: 'codex-foreign-show' })).toBeDefined()

  // Once write succeeds, Show here writes `threads` (not `roots`) and clears the imported notices.
  failWrite = false
  await ui.press({ key: 'codex-foreign-show' } as never)
  await ui.redraw()
  expect(await ui.find({ key: 'codex-foreign-show' })).toBeUndefined()
  const control = JSON.parse(written.get(normKey('C:\\Users\\me/.claude/agent-deck/watch/sid-foreign.json')) ?? '{}') as {
    roots: string[]
    threads: string[]
  }
  expect(control.roots).toEqual([])
  expect(control.threads).toEqual(['f-1', 'f-2'])
  await ui.unmount()
})

test('watcher restarts with backoff on quick exits and gives up after 5 quick failures with one toast', async ($, on) => {
  const clock = mock.clock(on, { now: 100_000 })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-watch-backoff' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  const toasts: string[] = []
  on('ui.toast', (_$, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  let watchSpawns = 0
  on('process.spawn', async function* (_$, e) {
    if (e.argv.some(a => a.endsWith('/bin/watch.mjs'))) watchSpawns++
    return { value: { code: 1, signal: null } }
  })

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })
  expect(watchSpawns).toBe(1)
  expect(toasts.filter(t => t.includes('watcher')).length).toBe(0)

  // Backoff schedule: 2s, 10s, 60s, 60s -> 5th failure stops with one toast.
  await clock.advance(2_000)
  expect(watchSpawns).toBe(2)
  await clock.advance(10_000)
  expect(watchSpawns).toBe(3)
  await clock.advance(60_000)
  expect(watchSpawns).toBe(4)
  await clock.advance(60_000)
  expect(watchSpawns).toBe(5)
  expect(toasts.filter(t => t.includes('watcher')).length).toBe(1)

  // No further restarts after giving up.
  await clock.advance(120_000)
  expect(watchSpawns).toBe(5)
})

test('routing fallbacks: provider mapping, live usage, loadRouting, effectiveRoutes, note and resolveRun', () => {
  const copilot = { ...fromPreset(PRESETS.find(p => p.id === 'copilot')!), model: 'gpt-6' }
  const copilotByok = { ...fromPreset(PRESETS.find(p => p.id === 'copilot-api')!), provider: { type: 'openai' as const, baseUrl: 'https://example.com/v1' } }
  const agy = { ...fromPreset(PRESETS.find(p => p.id === 'antigravity')!), model: 'gemini-4-neon-high' }
  const oc = { ...fromPreset(PRESETS.find(p => p.id === 'opencode')!), model: 'github-copilot/gpt-6' }
  const claudeCli = fromPreset(PRESETS.find(p => p.id === 'claude-cli')!)
  const custom = { ...fromPreset(PRESETS.find(p => p.id === 'custom')!), command: 'mycli' }
  const hs = [copilot, copilotByok, agy, oc, claudeCli, custom]

  // Provider mapping
  expect(routeMeterProvider('codex', undefined, hs)).toEqual({ provider: 'codex' })
  expect(routeMeterProvider('claude', undefined, hs)).toEqual({ provider: 'claude' })
  expect(routeMeterProvider('codex-cli', undefined, hs)).toBeUndefined()
  expect(routeMeterProvider('claude-cli', undefined, hs)).toEqual({ provider: 'claude' })
  expect(routeMeterProvider('copilot', undefined, hs)).toEqual({ provider: 'copilot' })
  expect(routeMeterProvider('copilot-api', undefined, hs)).toBeUndefined()
  expect(routeMeterProvider('antigravity', undefined, hs)).toEqual({ provider: 'antigravity', agyGroup: 'gemini' })
  expect(routeMeterProvider('antigravity', 'gemini-4-argon-high', hs)).toEqual({ provider: 'antigravity', agyGroup: 'argon' })
  expect(routeMeterProvider('antigravity', 'claude-opus-5-5-high', hs)).toEqual({ provider: 'antigravity', agyGroup: 'other' })
  expect(routeMeterProvider('opencode', undefined, hs)).toEqual({ provider: 'copilot' })
  expect(routeMeterProvider('opencode', 'openai/gpt-6', hs)).toBeUndefined()
  expect(routeMeterProvider('custom', undefined, hs)).toBeUndefined()

  // Live usage ignores windows whose reset time is in the past.
  const now = 1_000_000
  const lim = {
    codex: [
      { label: '5h', percent: 99, resetsAt: now - 1000 },
      { label: '7d', percent: 92, resetsAt: now + 60_000 },
    ],
    claude: [{ label: '5h', percent: 40, resetsAt: now + 60_000 }],
    copilot: [{ label: 'mo', name: 'Monthly AI credits', percent: 55, resetsAt: now + 60_000 }],
    antigravity: [
      { label: 'Gemini 7d', name: 'Gemini · Weekly limit', percent: 94, resetsAt: now + 60_000, group: 'gemini' },
      { label: 'Argon 7d', name: 'Argon · Weekly limit', percent: 20, resetsAt: now + 60_000, group: 'argon' },
    ],
  }
  expect(targetUsage('codex', undefined, hs, lim, now)).toEqual({ provider: 'codex', percent: 92, label: 'weekly limit' })
  expect(targetUsage('antigravity', 'gemini-4-neon-high', hs, lim, now)?.percent).toBe(94)
  expect(targetUsage('antigravity', 'gemini-4-argon-high', hs, lim, now)?.percent).toBe(20)

  // loadRouting validates fallbacks & fallbackAt and assigns stable fallback ids (#13).
  expect(
    loadRouting({
      isOn: true,
      fallbackAt: 85,
      routes: [
        {
          task: 'review',
          target: 'codex',
          fallbacks: [{ target: 'copilot', model: 'claude-opus-5-5', effort: 'high' }, 'bad'],
        },
      ],
    }),
  ).toEqual({
    isOn: true,
    fallbackAt: 85,
    routes: [{ task: 'review', target: 'codex', fallbacks: [{ id: 'fb1', target: 'copilot', model: 'claude-opus-5-5', effort: 'high' }] }],
  })
  expect(loadRouting({ isOn: true, fallbackAt: 999, routes: [] })).toEqual({ isOn: true, routes: [] })
  expect(DEFAULT_FALLBACK_AT).toBe(90)

  // effectiveRoutes switches when usage >= fallbackAt, or keeps primary with nearLimit when no fallback is free.
  const routing = {
    isOn: true,
    fallbackAt: 90,
    routes: [
      {
        task: 'review',
        target: 'codex',
        fallbacks: [
          { id: 'fb1', target: 'antigravity', model: 'gemini-4-neon-high' }, // 94% -> skipped
          { id: 'fb2', target: 'copilot', model: 'claude-opus-5-5', effort: 'high' }, // 55% -> chosen!
        ],
      },
      {
        task: 'research',
        target: 'antigravity',
        model: 'gemini-4-neon-high',
        fallbacks: [{ id: 'fb1', target: 'codex' }], // 92% -> skipped, so research stays primary with nearLimit
      },
    ],
  }
  const eff = effectiveRoutes(routing, hs, true, lim, now)
  expect(eff).toEqual([
    {
      kind: 'harness',
      task: 'review',
      harness: 'copilot',
      name: 'Copilot',
      model: 'claude-opus-5-5',
      effort: 'high',
      fallbackFrom: { name: 'Codex', percent: 92, label: 'weekly limit' },
    },
    {
      kind: 'harness',
      task: 'research',
      harness: 'antigravity',
      name: 'Antigravity',
      model: 'gemini-4-neon-high',
      effort: undefined,
      nearLimit: { name: 'Antigravity', percent: 94, label: 'Gemini · Weekly limit' },
    },
  ])

  // #12: routingNote uses stable wording without exact percentages so 92%->97% doesn't resend the note.
  const note = routingNote(eff)!
  expect(note).toContain('agent_run with task "review" (Copilot, model claude-opus-5-5, effort high) — fallback: Codex is near its weekly limit.')
  expect(note).toContain('Antigravity is near its Gemini · Weekly limit and no fallback is free; warn the person before starting large work.')
  expect(note).toContain('Use the fallback until the note changes.')
  expect(note).not.toMatch(/92%|94%/)
  const limHigher = { ...lim, codex: [{ label: '7d', percent: 97, resetsAt: now + 60_000 }] }
  const noteHigher = routingNote(effectiveRoutes(routing, hs, true, limHigher, now))!
  expect(routingContext(noteHigher, note)).toBeUndefined()

  // resolveRun uses the effective fallback and returns fallbackFrom.
  expect(resolveRun({ task: 'review' }, routing, hs, true, lim, now)).toEqual({
    harness: 'copilot',
    model: 'claude-opus-5-5',
    effort: 'high',
    fallbackFrom: { name: 'Codex', percent: 92, label: 'weekly limit' },
  })
  expect(fallbackReason({ name: 'Codex', percent: 92, label: 'weekly limit' })).toBe('Codex is at 92% of its weekly limit')
})

test('routing fallbacks: Settings UI edits fallbacks and threshold, pane shows active fallback, and agent_run reports it', async ($, on) => {
  const start = Date.UTC(2026, 10, 28, 12)
  mock.clock(on, { now: start })
  const copilot = { ...fromPreset(PRESETS.find(p => p.id === 'copilot')!), models: [{ id: 'claude-opus-5-5', name: 'Opus 5.5' }] }
  const store = memStore(on, {
    harnesses: [copilot],
    'codex-enabled': true,
    routing: {
      isOn: true,
      routes: [{ task: 'review', target: 'codex' }],
    },
  })
  on('session.id', () => ({ value: 'sid-fb-ui' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  const toasts: string[] = []
  on('ui.toast', (_$, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    yield {
      stream: 'stdout' as const,
      text:
        JSON.stringify({
          t: 'limits',
          ts: start,
          source: 'live',
          limits: { windows: [{ minutes: 10080, percent: 93, resetsAt: start + 86_400_000 }] },
        }) + '\n',
    }
    await new Promise(() => {})
    return { value: { code: 0, signal: null } }
  })

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })

  // Configure fallback and threshold in Settings → Task routing.
  const settings = await mountSettings($, 80)
  await settings.press({ key: 's-tab-routing' } as never)
  await settings.select({ key: 'routing-fallback-at', value: '80' })
  await settings.press({ key: 'r-review-fb-add' } as never)
  await settings.select({ key: 'r-review-fb-0-target', value: 'copilot' })
  await settings.select({ key: 'r-review-fb-0-model', value: 'claude-opus-5-5' })
  await settings.select({ key: 'r-review-fb-0-effort', value: 'high' })
  const saved = store.get('routing') as { fallbackAt?: number; routes: { task: string; fallbacks?: { id?: string; target: string; model?: string; effort?: string }[] }[] }
  expect(saved.fallbackAt).toBe(80)
  expect(saved.routes[0]?.fallbacks).toEqual([{ id: 'fb1', target: 'copilot', model: 'claude-opus-5-5', effort: 'high' }])

  // Toast fired once for switching to fallback.
  expect(toasts.some(t => t.includes('review switched to fallback Copilot'))).toBe(true)

  // Pane shows active fallback dim line.
  const pane = await mountPane($, 80)
  expect(await pane.find({ text: /review → Copilot \(Codex 93%\)/ })).toBeDefined()

  // agent_run with task "review" runs on the fallback and says why.
  const ran = (await $.tool.call({
    tool: 'mcp__agent-deck__agent_run',
    tool_use_id: 'fb-run-1',
    task: 'review',
    prompt: 'check diff',
  } as never)) as { result?: string }
  expect(ran.result).toMatch(/Copilot run .* started/)
  expect(ran.result).toMatch(/Fallback used \(Codex is at 93% of its weekly limit\)/)

  // Remove fallback button removes the row.
  await settings.press({ key: 'r-review-fb-0-remove' } as never)
  const afterRemove = store.get('routing') as { routes: { task: string; fallbacks?: unknown[] }[] }
  expect(afterRemove.routes[0]?.fallbacks).toBeUndefined()

  await pane.unmount()
  await settings.unmount()
})

test('session.attach opens the pane and mobile surface renders pane and settings without crashing', async ($, on) => {
  const start = Date.UTC(2026, 10, 28, 12)
  const clock = mock.clock(on, { now: start })
  const copilot = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  mock.store(on, {
    harnesses: [copilot],
    'codex-enabled': true,
    routing: {
      isOn: true,
      fallbackAt: 90,
      routes: [{ task: 'review', target: 'codex', fallbacks: [{ target: 'copilot', model: 'gpt-6' }] }],
    },
  })
  on('session.id', () => ({ value: 'sid-remote' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.attach', (_$, e) => ({ clientId: e.clientId }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  const opened: string[] = []
  on('ui.open', (_$, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } } as never
  })
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })
  const opensBefore = opened.length
  await $.session.attach({ surface: 'mobile', clientId: 'phone-1' })
  await clock.settle()
  expect(opened.length).toBeGreaterThan(opensBefore)
  expect(opened.at(-1)).toBe('agent-deck')

  // Mount the main pane on mobile and exercise keep-warm fallback buttons.
  const mobilePane = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'mobile',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agent Deck', isFocused: false, bodyColumns: 38, placement: 'dock' } as never,
  })
  expect(await mobilePane.find({ key: 'kw-dec' })).toBeDefined()
  expect(await mobilePane.find({ key: 'kw-inc' })).toBeDefined()
  await mobilePane.press({ key: 'kw-inc' } as never)
  await mobilePane.redraw()
  expect(await mobilePane.find({ text: /keep-warm 1h00m/ })).toBeDefined()
  expect(await mobilePane.find({ key: 'kw-off' })).toBeDefined()
  await mobilePane.press({ key: 'kw-off' } as never)
  await mobilePane.redraw()
  expect(await mobilePane.find({ text: /keep-warm off/ })).toBeDefined()
  await mobilePane.unmount()

  // Mount settings on mobile (Task routing tab shows read-only fallback threshold and fallbacks).
  const mobileSettings = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'mobile',
    component: 'Pane',
    requestId: 'agent-deck-settings',
    props: { title: 'Agent Deck settings', isFocused: true, bodyColumns: 38, placement: 'dock' } as never,
  })
  await mobileSettings.press({ key: 's-tab-routing' } as never)
  expect(await mobileSettings.find({ text: /Switch to a fallback at 90%/ })).toBeDefined()
  expect(await mobileSettings.find({ text: /Fallbacks: Copilot · gpt-6/ })).toBeDefined()
  await mobileSettings.unmount()
})

// ---------- review-fix regression tests (#4, #5, #6, #7, #8, #11, #13) ----------

test('review #4: session.end during watcher backoff/start prevents zombie spawns', async ($, on) => {
  const clock = mock.clock(on, { now: 100_000 })
  mock.store(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-watch-race' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sid-watch-race' }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  let watchSpawns = 0
  on('process.spawn', async function* (_$, e) {
    if (e.argv.some(a => a.endsWith('/bin/watch.mjs'))) watchSpawns++
    return { value: { code: 1, signal: null } }
  })

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })
  expect(watchSpawns).toBe(1)
  // End session while 2s backoff timer is armed -> timer must be invalidated and never spawn again.
  await $.session.end({ reason: 'prompt_input_exit' } as never)
  await clock.advance(10_000)
  expect(watchSpawns).toBe(1)
})

test('review #5, #6, #7: resolveRun model/harness overrides, stale readAt, Claude model windows, Copilot BYOK, and stable agent_run task enum', () => {
  const copilot = { ...fromPreset(PRESETS.find(p => p.id === 'copilot')!), model: 'gpt-6' }
  const copilotPresetWithByok = {
    ...fromPreset(PRESETS.find(p => p.id === 'copilot')!),
    id: 'copilot-custom-byok',
    provider: { type: 'openai' as const, baseUrl: 'https://my-api.example/v1' },
  }
  const agy = { ...fromPreset(PRESETS.find(p => p.id === 'antigravity')!), model: 'gemini-4-neon-high' }
  const hs = [copilot, copilotPresetWithByok, agy]
  const now = 10 * 3_600_000

  // #6: Copilot preset edited with BYOK provider must have NO meter provider.
  expect(routeMeterProvider('copilot-custom-byok', undefined, hs)).toBeUndefined()

  // #6: Stale readings (>30m without future resetsAt, or >6h even with future resetsAt) are ignored.
  expect(
    targetUsage('codex', undefined, hs, {
      codex: [{ label: '7d', percent: 98 }],
      claude: [],
      readAt: { codex: now - 31 * 60_000 },
    }, now),
  ).toBeUndefined()
  expect(
    targetUsage('codex', undefined, hs, {
      codex: [{ label: '7d', percent: 98, resetsAt: now + 3_600_000 }],
      claude: [],
      readAt: { codex: now - 2 * 3_600_000 }, // 2h old, < 6h, future resetsAt -> still valid!
    }, now)?.percent,
  ).toBe(98)
  expect(
    targetUsage('codex', undefined, hs, {
      codex: [{ label: '7d', percent: 98, resetsAt: now + 3_600_000 }],
      claude: [],
      readAt: { codex: now - 7 * 3_600_000 }, // > 6h old -> ignored!
    }, now),
  ).toBeUndefined()

  // #6: Claude model-specific windows only apply to matching model routes.
  const claudeLim = {
    codex: [],
    claude: [
      { label: '5h', name: '5-hour limit', percent: 30, resetsAt: now + 3_600_000 },
      { label: 'Opus', name: 'Weekly Opus limit', percent: 99, resetsAt: now + 86_400_000 },
      { label: 'Sonnet', name: 'Weekly Sonnet limit', percent: 45, resetsAt: now + 86_400_000 },
    ],
    readAt: { claude: now - 60_000 },
  }
  expect(targetUsage('claude', 'sonnet', hs, claudeLim, now)?.percent).toBe(45)
  expect(targetUsage('claude', undefined, hs, claudeLim, now)?.percent).toBe(30)
  expect(targetUsage('claude', 'opus', hs, claudeLim, now)?.percent).toBe(99)

  // #5: Explicit model override checks quota on primary bucket and never carries onto a different fallback harness.
  const agyLim = {
    codex: [],
    claude: [],
    copilot: [{ label: 'mo', percent: 20, resetsAt: now + 86_400_000 }],
    antigravity: [
      { label: 'Gemini 7d', name: 'Gemini · Weekly limit', percent: 95, resetsAt: now + 86_400_000, group: 'gemini' },
      { label: 'Argon 7d', name: 'Argon · Weekly limit', percent: 25, resetsAt: now + 86_400_000, group: 'argon' },
    ],
    readAt: { antigravity: now - 60_000, copilot: now - 60_000 },
  }
  const routing = {
    isOn: true,
    fallbackAt: 90,
    routes: [
      {
        task: 'ui',
        target: 'antigravity',
        model: 'gemini-4-neon-high',
        effort: 'high',
        fallbacks: [{ id: 'fb1', target: 'copilot', model: 'claude-opus-5-5', effort: 'medium' }],
      },
      {
        task: 'review',
        target: 'codex',
        fallbacks: [{ id: 'fb1', target: 'copilot', model: 'gpt-6' }],
      },
    ],
  }
  // Passing Argon model checks Argon bucket (25% < 90%) -> stays on Antigravity!
  expect(resolveRun({ task: 'ui', model: 'gemini-4-argon-high' }, routing, hs, true, agyLim, now)).toEqual({
    harness: 'antigravity',
    model: 'gemini-4-argon-high',
    effort: 'high',
  })
  // When Argon is ALSO exhausted -> falls back to Copilot with Copilot's model, NOT 'gemini-4-argon-high'!
  const agyBothFull = {
    ...agyLim,
    antigravity: agyLim.antigravity.map(w => ({ ...w, percent: 96 })),
  }
  expect(resolveRun({ task: 'ui', model: 'gemini-4-argon-high' }, routing, hs, true, agyBothFull, now)).toEqual({
    harness: 'copilot',
    model: 'claude-opus-5-5',
    effort: 'medium',
    fallbackFrom: { name: 'Antigravity', percent: 96, label: 'Argon · Weekly limit' },
  })
  // Explicit primary harness while fallback is active keeps primary's configured model & effort.
  expect(resolveRun({ task: 'ui', harness: 'antigravity' }, routing, hs, true, agyLim, now)).toEqual({
    harness: 'antigravity',
    model: 'gemini-4-neon-high',
    effort: 'high',
  })

  // #7: agent_run task enum always includes tasks with a harness as primary OR any fallback.
  const configured = harnessTaskNames(routing, hs)
  expect(configured).toEqual(['ui', 'review'])
  const spec = agentRunSpec(hs, effectiveRoutes(routing, hs, true, agyLim, now), configured)
  const taskProp = (spec.inputSchema as { properties: { task?: { enum?: string[] } } }).properties.task
  expect(taskProp?.enum).toEqual(['ui', 'review'])
})

test('review #8: the slider track depends on its width, never the label, so clicking x=12 while running commits 12h', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.store(on)
  on('session.id', () => ({ value: 'sid-slider-geom' }))
  const ui = await $.ui.mount({
    plugin: 'agent-deck',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'agent-deck',
    props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock' } as never,
  })
  // At 38 columns the track is 25 cells (x=0..24 -> 0..24h), with or without `6h · 5h30m` beside it.
  await ui.resize({ columns: 38, rows: 1, in: 'kw-slider' })
  await ui.pointer({ type: 'down', x: 6, y: 0, button: 'left', in: 'kw-slider' })
  await ui.pointer({ type: 'up', x: 6, y: 0, button: 'left', in: 'kw-slider' })
  await clock.advance(30 * 60_000) // now showing 6h · 5h30m
  await ui.redraw()
  expect(await ui.find({ in: 'kw-slider', text: '6h · 5h30m' })).toBeDefined()

  // Click x=12: must commit 12h (previously shifted to 7h when label changed on pointer-down!).
  await ui.pointer({ type: 'down', x: 12, y: 0, button: 'left', in: 'kw-slider' })
  await ui.pointer({ type: 'up', x: 12, y: 0, button: 'left', in: 'kw-slider' })
  await ui.redraw()
  expect(await ui.find({ text: /keep-warm 12h00m/ })).toBeDefined()
  await ui.unmount()
})

test('review #11: restored Codex card without saved offset deduplicates replayed events carrying offsets via watermark', () => {
  const card = newCodexCard('codex-th-wm', 'Old', 1000, {
    threadId: 'th-wm',
    isExternal: true,
    output: 'Already shown\n',
    lastEventAt: 5000,
    // No rolloutOffset saved!
  })
  applyToCard(card, { t: 'msg', f: 'th-wm', ts: 3000, off: 200, text: 'Already shown' }, 5000)
  expect(card.output).toBe('Already shown\n')
  expect(card.rolloutOffset).toBe(200)
  // Newer event past watermark applies normally.
  applyToCard(card, { t: 'msg', f: 'th-wm', ts: 6000, off: 400, text: 'Brand new' }, 5000)
  expect(card.output).toBe('Already shown\nBrand new\n')
  expect(card.rolloutOffset).toBe(400)
})

test('review #13: removing first fallback preserves stable id of second fallback and never collides with primary task names', async ($, on) => {
  mock.clock(on)
  const copilot = { ...fromPreset(PRESETS.find(p => p.id === 'copilot')!), models: [{ id: 'gpt-6', name: 'GPT-6' }] }
  const oc = { ...fromPreset(PRESETS.find(p => p.id === 'opencode')!), models: [{ id: 'openai/gpt-6', name: 'GPT-6' }] }
  const store = memStore(on, {
    harnesses: [copilot, oc],
    'codex-enabled': true,
    routing: {
      isOn: true,
      routes: [
        {
          task: 'review',
          target: 'codex',
          fallbacks: [
            { id: 'fb1', target: 'copilot', model: 'gpt-6' },
            { id: 'fb2', target: 'opencode', model: 'openai/gpt-6' },
          ],
        },
        { task: 'review-fb-0', target: 'copilot', model: 'gpt-6' },
      ],
    },
  })
  on('session.id', () => ({ value: 'sid-fb-ids' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('env.get', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })

  const settings = await mountSettings($, 80)
  await settings.press({ key: 's-tab-routing' } as never)
  // Removing fallback 0 leaves fallback 1 with its stable id `fb2` intact.
  await settings.press({ key: 'r-review-fb-0-remove' } as never)
  const saved = store.get('routing') as { routes: { task: string; fallbacks?: { id?: string; target: string; model?: string }[] }[] }
  expect(saved.routes.find(r => r.task === 'review')?.fallbacks).toEqual([{ id: 'fb2', target: 'opencode', model: 'openai/gpt-6' }])
  expect(saved.routes.find(r => r.task === 'review-fb-0')?.target).toBe('copilot')
  await settings.unmount()
})

test('Task routing: a new task takes a name and a "When to use it" description, and Claude is told it', async ($, on) => {
  mock.clock(on)
  const store = memStore(on, { harnesses: [routedCopilot()], 'codex-enabled': false })
  quietSession(on, 'sid-task-hint')
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const settings = await mountSettings($, 60)
  await settings.press({ key: 's-tab-routing' } as never)
  await settings.redraw()
  const hintField = (await settings.find({ key: 'r-add-hint' })) as { props?: { rows?: number } } | undefined
  expect(hintField?.props?.rows).toBe(3)
  await settings.input({ key: 'r-add', text: '3D design and implementation', kind: 'change' })
  await settings.input({ key: 'r-add-hint', text: '3D models, scenes and shaders:\nmodelling and texturing', kind: 'change' })
  await settings.redraw()
  expect(await settings.find({ text: 'Claude sees it as 3d-design-and-implementation.' })).toBeDefined()
  await settings.press({ key: 'r-add-button' } as never)
  await settings.redraw()
  const saved = store.get('routing') as { routes: { task: string; hint?: string; target: string }[] }
  expect(saved.routes.find(r => r.task === '3d-design-and-implementation')).toEqual({
    task: '3d-design-and-implementation',
    hint: '3D models, scenes and shaders: modelling and texturing',
    target: '',
  })
  expect(await settings.find({ text: '3D models, scenes and shaders: modelling and texturing' })).toBeDefined()
  expect(((await settings.find({ key: 'r-add' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('')
  expect(((await settings.find({ key: 'r-add-hint' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe('')

  // A name already taken is refused, and says so.
  await settings.input({ key: 'r-add', text: 'Review', kind: 'change' })
  await settings.redraw()
  expect(await settings.find({ text: 'There is already a task called review.' })).toBeDefined()
  await settings.press({ key: 'r-add-button' } as never)
  expect((store.get('routing') as { routes: unknown[] }).routes).toHaveLength(saved.routes.length)
  await settings.unmount()

  const note = routingNote(routedTasks({ isOn: true, routes: [{ task: '3d-design-and-implementation', hint: '3D models and shaders', target: 'copilot' }] }, [routedCopilot()], false))!
  expect(note).toMatch(/- 3d-design-and-implementation \(3D models and shaders\): agent_run with task "3d-design-and-implementation"/)
})

test('Task routing: Edit renames a task and changes its description, keeping its agent, model and fallbacks', async ($, on) => {
  mock.clock(on)
  const store = memStore(on, {
    harnesses: [routedCopilot()],
    'codex-enabled': false,
    routing: {
      isOn: true,
      routes: [
        { task: 'tests', hint: 'writing tests', target: 'copilot', model: 'gpt-6-luna', effort: 'high', fallbacks: [{ id: 'fb1', target: 'claude' }] },
        { task: 'docs', target: '' },
      ],
    },
  })
  quietSession(on, 'sid-task-edit')
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const settings = await mountSettings($, 60)
  await settings.press({ key: 's-tab-routing' } as never)
  await settings.redraw()
  expect(await settings.find({ text: 'writing tests' })).toBeDefined()
  await settings.press({ key: 'r-edit-tests' } as never)
  await settings.redraw()
  const nameField = (await settings.find({ key: 'r-edit-name-tests' })) as { props?: { value?: string } } | undefined
  const hintField = (await settings.find({ key: 'r-edit-hint-tests' })) as { props?: { value?: string; rows?: number } } | undefined
  expect(nameField?.props?.value).toBe('tests')
  expect(hintField?.props?.value).toBe('writing tests')
  expect(hintField?.props?.rows).toBe(3)

  // An empty or taken name can't be saved.
  await settings.input({ key: 'r-edit-name-tests', text: 'docs', kind: 'change' })
  await settings.redraw()
  expect(await settings.find({ text: 'There is already a task called docs.' })).toBeDefined()
  await settings.press({ key: 'r-edit-save-tests' } as never)
  expect((store.get('routing') as { routes: { task: string }[] }).routes.map(r => r.task)).toEqual(['tests', 'docs'])
  await settings.input({ key: 'r-edit-name-tests', text: '  ', kind: 'change' })
  await settings.redraw()
  expect(await settings.find({ text: 'Give the task a name.' })).toBeDefined()

  await settings.input({ key: 'r-edit-name-tests', text: 'Unit Tests', kind: 'change' })
  await settings.input({ key: 'r-edit-hint-tests', text: 'writing and fixing unit tests', kind: 'change' })
  await settings.redraw()
  await settings.press({ key: 'r-edit-save-tests' } as never)
  await settings.redraw()
  const saved = store.get('routing') as { routes: unknown[] }
  expect(saved.routes[0]).toEqual({
    task: 'unit-tests',
    hint: 'writing and fixing unit tests',
    target: 'copilot',
    model: 'gpt-6-luna',
    effort: 'high',
    fallbacks: [{ id: 'fb1', target: 'claude' }],
  })
  expect(await settings.find({ key: 'r-edit-name-tests' })).toBeUndefined()
  expect(await settings.find({ key: 'r-target-unit-tests' })).toBeDefined()
  expect(await settings.find({ text: 'writing and fixing unit tests' })).toBeDefined()

  // Cancel leaves the task as it was.
  await settings.press({ key: 'r-edit-docs' } as never)
  await settings.redraw()
  await settings.input({ key: 'r-edit-name-docs', text: 'manuals', kind: 'change' })
  await settings.press({ key: 'r-edit-cancel-docs' } as never)
  await settings.redraw()
  expect(await settings.find({ key: 'r-edit-name-docs' })).toBeUndefined()
  expect((store.get('routing') as { routes: { task: string }[] }).routes.map(r => r.task)).toEqual(['unit-tests', 'docs'])
  await settings.unmount()
})

test('Task routing: editing a built-in task starts from its built-in description, and keeping it stores none', async ($, on) => {
  mock.clock(on)
  const store = memStore(on, { harnesses: [routedCopilot()], 'codex-enabled': false, routing: { isOn: false, routes: [{ task: 'review', target: 'copilot' }] } })
  quietSession(on, 'sid-task-builtin')
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const settings = await mountSettings($, 60)
  await settings.press({ key: 's-tab-routing' } as never)
  await settings.redraw()
  await settings.press({ key: 'r-edit-review' } as never)
  await settings.redraw()
  const builtIn = 'reviewing a diff, branch or pull request'
  expect(((await settings.find({ key: 'r-edit-hint-review' })) as { props?: { value?: string } } | undefined)?.props?.value).toBe(builtIn)
  await settings.input({ key: 'r-edit-hint-review', text: `  ${builtIn} `, kind: 'submit' })
  await settings.redraw()
  expect((store.get('routing') as { routes: unknown[] }).routes).toEqual([{ task: 'review', target: 'copilot' }])

  // A different text is kept; clearing it goes back to the built-in one.
  await settings.press({ key: 'r-edit-review' } as never)
  await settings.redraw()
  await settings.input({ key: 'r-edit-hint-review', text: 'reviewing pull requests for security', kind: 'submit' })
  await settings.redraw()
  expect((store.get('routing') as { routes: unknown[] }).routes).toEqual([{ task: 'review', hint: 'reviewing pull requests for security', target: 'copilot' }])
  await settings.press({ key: 'r-edit-review' } as never)
  await settings.redraw()
  await settings.input({ key: 'r-edit-hint-review', text: '', kind: 'submit' })
  await settings.redraw()
  expect((store.get('routing') as { routes: unknown[] }).routes).toEqual([{ task: 'review', target: 'copilot' }])
  expect(await settings.find({ text: builtIn })).toBeDefined()
  await settings.unmount()
})

// ---------- CLI versions, vendors, product names & update notes ----------

test('harnessVendor, productName and harnessNpmPackage map every preset and custom harness', () => {
  const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)
  expect(harnessVendor({ preset: 'codex-builtin' })).toBe('OpenAI')
  expect(harnessVendor(preset('copilot'))).toBe('GitHub')
  expect(harnessVendor(preset('copilot-api'))).toBe('GitHub')
  expect(harnessVendor(preset('opencode'))).toBe('open source')
  expect(harnessVendor(preset('gemini'))).toBe('Google')
  expect(harnessVendor(preset('antigravity'))).toBe('Google')
  expect(harnessVendor(preset('cursor'))).toBe('Cursor')
  expect(harnessVendor(preset('claude-cli'))).toBe('Anthropic')
  expect(harnessVendor(preset('custom'))).toBeUndefined()
  expect(harnessVendor({ preset: undefined })).toBeUndefined()

  expect(productName({ preset: 'codex-builtin' })).toBe('OpenAI Codex')
  expect(productName(preset('copilot'))).toBe('GitHub Copilot')
  expect(productName(preset('copilot-api'))).toBe('GitHub Copilot')
  expect(productName(preset('opencode'))).toBe('OpenCode')
  expect(productName(preset('gemini'))).toBe('Google Gemini')
  expect(productName(preset('antigravity'))).toBe('Google Antigravity')
  expect(productName(preset('cursor'))).toBe('Cursor Agent')
  expect(productName(preset('claude-cli'))).toBe('Anthropic Claude Code')
  expect(productName({ ...preset('custom'), name: 'My CLI' })).toBe('My CLI')

  expect(harnessNpmPackage(preset('copilot'))).toBe('@github/copilot')
  expect(harnessNpmPackage(preset('copilot-api'))).toBe('@github/copilot')
  expect(harnessNpmPackage(preset('opencode'))).toBe('opencode-ai')
  expect(harnessNpmPackage(preset('gemini'))).toBe('@google/gemini-cli')
  expect(harnessNpmPackage(preset('claude-cli'))).toBe('@anthropic-ai/claude-code')
  expect(harnessNpmPackage(preset('antigravity'))).toBeUndefined()
  expect(harnessNpmPackage(preset('cursor'))).toBeUndefined()
  expect(harnessNpmPackage(preset('custom'))).toBeUndefined()
})

test('parseCliVersion reads real CLI outputs, x.y versions, pre-releases and ANSI text', () => {
  expect(parseCliVersion("GitHub Copilot CLI 1.0.125.\nRun 'copilot update' to check for updates.")).toBe('1.0.125')
  expect(parseCliVersion('opencode v2.3.2')).toBe('2.3.2')
  expect(parseCliVersion('1.5.30')).toBe('1.5.30')
  expect(parseCliVersion('codex-cli 0.177.4')).toBe('0.177.4')
  expect(parseCliVersion('2.1.346 (Claude Code)')).toBe('2.1.346')
  expect(parseCliVersion('mycli v2.4')).toBe('2.4')
  expect(parseCliVersion('tool 1.2.3-beta.1.')).toBe('1.2.3-beta.1')
  expect(parseCliVersion('\x1b[32mopencode v2.3.2\x1b[0m')).toBe('2.3.2')
  expect(parseCliVersion('no version printed')).toBeUndefined()
})

test('harnessUpdateNote picks npm, own updater or plain fallback only when latest > installed', () => {
  const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)
  // Verified global npm install uses the detected (or preset) npm package.
  expect(
    harnessUpdateNote(preset('opencode'), { version: '2.3.2', latest: '2.4.0', viaNpm: true, isGlobalNpm: true, package: '@opencode/cli' }),
  ).toBe('2.4.0 is out — update with: npm i -g @opencode/cli@latest')
  expect(
    harnessUpdateNote(preset('gemini'), { version: '0.1.0', latest: '0.2.0', viaNpm: true, isGlobalNpm: true }),
  ).toBe('0.2.0 is out — update with: npm i -g @google/gemini-cli@latest')

  // Standalone installs use the CLI's own updater where known.
  expect(
    harnessUpdateNote(preset('copilot'), { version: '1.0.125', latest: '1.0.130', viaNpm: false, isGlobalNpm: false, package: '@github/copilot' }),
  ).toBe('1.0.130 is out — update with: copilot update')
  expect(
    harnessUpdateNote(preset('claude-cli'), { version: '2.1.346', latest: '2.1.400', viaNpm: false, isGlobalNpm: false }),
  ).toBe('2.1.400 is out — update with: claude update')
  expect(
    harnessUpdateNote(preset('opencode'), { version: '2.3.2', latest: '2.4.0', viaNpm: false, isGlobalNpm: false }),
  ).toBe('2.4.0 is out — update with: opencode upgrade')

  // Otherwise falls back to plain instruction.
  expect(
    harnessUpdateNote(preset('gemini'), { version: '0.1.0', latest: '0.2.0', viaNpm: false, isGlobalNpm: false }),
  ).toBe('0.2.0 is out — update it the way you installed it')
  expect(
    harnessUpdateNote(preset('custom'), { version: '1.0.0', latest: '1.1.0', viaNpm: false, isGlobalNpm: false }),
  ).toBe('1.1.0 is out — update it the way you installed it')

  // Up to date, ahead, or incomplete -> undefined.
  expect(harnessUpdateNote(preset('copilot'), { version: '1.0.125', latest: '1.0.125', viaNpm: false })).toBeUndefined()
  expect(harnessUpdateNote(preset('copilot'), { version: '1.0.130', latest: '1.0.125', viaNpm: false })).toBeUndefined()
  expect(harnessUpdateNote(preset('antigravity'), { version: '1.5.30', viaNpm: false })).toBeUndefined()
  expect(harnessUpdateNote(preset('copilot'), { latest: '1.0.130', viaNpm: false })).toBeUndefined()
})

test('checkHarnessVersions caches for 10 minutes, refreshes on saveHarnesses and TTL expiry, and opening Settings kicks off both cli-versions and findCodex', async ($, on) => {
  const start = Date.UTC(2026, 11, 13, 9)
  const clock = mock.clock(on, { now: start })
  const copilot = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  const disabledOc = { ...fromPreset(PRESETS.find(p => p.id === 'opencode')!), isEnabled: false }
  memStore(on, { harnesses: [copilot, disabledOc], 'codex-enabled': false })
  on('session.id', () => ({ value: 'sid-versions' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.close', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))

  const states = new Map<string, unknown>()
  on('state.set', (_$, e, next) => {
    states.set(e.key, e.value)
    return next(e)
  })

  const files = new Map<string, string>()
  const norm = (p: string) => p.replace(/\\/g, '/')
  on('fs.write', (_$, e) => {
    files.set(norm(e.path), e.text)
    return { value: undefined }
  })
  on('fs.read', (_$, e) => {
    const text = files.get(norm(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })

  let cliVersionCalls = 0
  let codexFindCalls = 0
  let lastEntries: unknown[] = []
  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/cli-versions.mjs'))) {
      cliVersionCalls++
      const outFile = norm(argv[2] ?? '')
      const inFile = norm(argv[3] ?? '')
      lastEntries = JSON.parse(files.get(inFile) ?? '[]') as unknown[]
      files.set(
        outFile,
        JSON.stringify({
          at: start,
          results: {
            copilot: {
              version: '1.0.125',
              latest: '1.0.130',
              viaNpm: false,
              package: '@github/copilot',
              path: 'C:\\WinGet\\copilot.exe',
            },
            opencode: {
              version: '2.3.2',
              latest: '2.5.1',
              viaNpm: true,
              isGlobalNpm: true,
              package: '@opencode/cli',
              path: 'C:\\npm\\node_modules\\@opencode\\cli\\bin\\opencode.exe',
            },
          },
        }),
      )
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.some(a => a.endsWith('/bin/codex-find.mjs'))) {
      codexFindCalls++
      const outFile = norm(argv[2] ?? '')
      files.set(
        outFile,
        JSON.stringify({
          candidates: [{ path: 'C:\\Codex\\codex.exe', version: '0.177.4' }],
          latest: '0.178.0',
        }),
      )
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })

  // Opening Settings via the deck button kicks off both cli-versions (enabled harnesses only) and findCodex.
  const deck = await mountPane($, 80)
  await deck.press({ key: 'h-open' } as never)
  await clock.settle()
  expect(cliVersionCalls).toBe(1)
  expect(codexFindCalls).toBe(1)
  expect(lastEntries).toEqual([{ id: 'copilot', command: 'copilot', package: '@github/copilot' }])

  expect(states.get('harnessVersions')).toEqual({
    at: start,
    isChecking: false,
    results: {
      copilot: {
        version: '1.0.125',
        latest: '1.0.130',
        viaNpm: false,
        path: 'C:\\WinGet\\copilot.exe',
        updateNote: '1.0.130 is out — update with: copilot update',
      },
    },
  })
  const cx = states.get('codexBin') as { chosen?: { version?: string }; latest?: string } | undefined
  expect(cx?.chosen?.version).toBe('0.177.4')
  expect(cx?.latest).toBe('0.178.0')

  // Within 10 minutes, reopening Settings uses the cached result without re-running.
  await clock.advance(5 * 60_000)
  await deck.press({ key: 'h-open' } as never)
  await clock.settle()
  expect(cliVersionCalls).toBe(1)
  expect(codexFindCalls).toBe(1)

  // Toggling OpenCode on calls saveHarnesses and triggers a fresh check for both enabled harnesses.
  const settings = await mountSettings($, 80)
  await settings.press({ key: 'h-toggle-opencode' } as never)
  await clock.settle()
  expect(cliVersionCalls).toBe(2)
  expect(lastEntries).toEqual([
    { id: 'copilot', command: 'copilot', package: '@github/copilot' },
    { id: 'opencode', command: 'opencode', package: 'opencode-ai' },
  ])
  expect((states.get('harnessVersions') as { results: Record<string, { updateNote?: string }> }).results.opencode?.updateNote).toBe(
    '2.5.1 is out — update with: npm i -g @opencode/cli@latest',
  )

  // After 10 minutes, reopening Settings expires both caches and re-checks.
  await clock.advance(11 * 60_000)
  await deck.press({ key: 'h-open' } as never)
  await clock.settle()
  expect(cliVersionCalls).toBe(3)
  expect(codexFindCalls).toBe(2)

  expect(typeof checkHarnessVersions).toBe('function')
  expect(typeof refreshHarnessVersions).toBe('function')
  expect(harnessVersionsAtom).toBeDefined()
  await settings.unmount()
  await deck.unmount()
})

test('harnessTitle, harnessIdHint, cliVersionLabel and codexShortUpdateNote word the Settings cards', () => {
  const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)
  // A harness that keeps its preset's name shows the product; a renamed one keeps its name, the product beside it.
  expect(harnessTitle(preset('copilot'))).toEqual({ title: 'GitHub Copilot' })
  expect(harnessTitle(preset('copilot-api'))).toEqual({ title: 'GitHub Copilot (own API)' })
  expect(harnessTitle(preset('antigravity'))).toEqual({ title: 'Google Antigravity' })
  expect(harnessTitle({ ...preset('copilot'), name: 'Copilot fast' })).toEqual({ title: 'Copilot fast', product: 'GitHub Copilot' })
  expect(harnessTitle({ ...preset('opencode'), name: 'OpenCode on Ollama' })).toEqual({ title: 'OpenCode on Ollama' })
  expect(harnessTitle({ ...preset('custom'), name: 'My CLI' })).toEqual({ title: 'My CLI' })

  // The id shows only where agent_run needs one the card does not already make plain.
  expect(harnessIdHint(preset('copilot'))).toBeUndefined()
  expect(harnessIdHint(fromPreset(PRESETS.find(p => p.id === 'copilot')!, ['copilot']))).toBe('copilot-2')
  expect(harnessIdHint(preset('custom'))).toBeUndefined()
  expect(harnessIdHint({ ...preset('custom'), id: 'mycli', name: 'My CLI' })).toBe('mycli')

  expect(cliVersionLabel('copilot', '1.0.125')).toBe('copilot 1.0.125')
  expect(cliVersionLabel('agy', undefined, true)).toBe('agy checking…')
  expect(cliVersionLabel('agy', undefined)).toBe('agy')
  expect(cliVersionLabel('codex', '0.177.4', true)).toBe('codex 0.177.4')

  expect(codexShortUpdateNote({ version: '0.177.4', isGlobalNpm: true, package: '@openai/codex' }, '0.178.0')).toBe(
    '0.178.0 is out — update with: npm i -g @openai/codex@latest',
  )
  expect(codexShortUpdateNote({ version: '0.177.4', isGlobalNpm: false }, '0.178.0')).toBe(
    '0.178.0 is out — update it the way you installed it',
  )
  expect(codexShortUpdateNote({ version: '0.177.4', isGlobalNpm: true }, '0.177.4')).toBeUndefined()
  expect(codexShortUpdateNote(undefined, '0.178.0')).toBeUndefined()
})

test('Settings harness cards show the product, the CLI version and an update note, Codex the same way', async ($, on) => {
  mock.clock(on)
  const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)
  const copilot = { ...preset('copilot'), model: 'mai-code-2' }
  const copilotFast = { ...fromPreset(PRESETS.find(p => p.id === 'copilot')!, ['copilot']), name: 'Copilot fast' }
  const opencode = { ...preset('opencode'), model: 'litellm/gpt-6-luna' }
  const agy = preset('antigravity')
  memStore(on, { harnesses: [copilot, copilotFast, opencode, agy], 'codex-enabled': false })
  quietSession(on, 'sid-harness-cards')
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  let isChecking = false
  const seeded: Record<string, () => unknown> = {
    harnessVersions: () => ({
      at: 1,
      isChecking,
      results: {
        copilot: { version: '1.0.125', latest: '1.0.125', viaNpm: false },
        opencode: { version: '2.3.2', latest: '2.5.1', viaNpm: true, updateNote: '2.5.1 is out — update with: npm i -g opencode-ai@latest' },
        antigravity: { version: '1.5.30' },
      },
    }),
    codexBin: () => ({ chosen: { path: 'C:\\npm\\codex.cmd', version: '0.177.4', viaNpm: true, isGlobalNpm: true, package: '@openai/codex' }, latest: '0.178.0' }),
  }
  on('state.get', (_$, e, next) => (seeded[e.key] ? ({ value: { value: seeded[e.key]!(), version: 1 } } as never) : next(e)))

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const settings = await mountSettings($, 80)
  // The product's name, not the harness id repeated after it.
  expect(await settings.find({ type: 'Text', text: /^● GitHub Copilot$/ })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: /^● OpenCode$/ })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: /^● Google Antigravity$/ })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: /^● OpenAI Codex$/ })).toBeDefined()
  for (const id of ['copilot', 'opencode', 'antigravity']) expect(await settings.find({ type: 'Text', text: new RegExp(`^ ${id}$|^● .* ${id}$`) })).toBeUndefined()
  expect(await settings.find({ type: 'Text', text: /Copilot JSON/ })).toBeUndefined()
  // A renamed second copy keeps its name, with the product and the id agent_run takes.
  expect(await settings.find({ type: 'Text', text: /^● Copilot fast$/ })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: /^ GitHub Copilot \(id copilot-2\)$/ })).toBeDefined()

  // The CLI's version, then the model.
  expect(await settings.find({ type: 'Text', text: /^copilot 1\.0\.125 · mai-code-2$/ })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: /^opencode 2\.3\.2 · litellm\/gpt-6-luna$/ })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: /^agy 1\.5\.30$/ })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: /^codex 0\.177\.4.* · off$/ })).toBeDefined()

  // An update line, with Update, only where a newer version is out.
  expect(await settings.find({ type: 'Text', text: '2.5.1 is out' })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: '0.178.0 is out' })).toBeDefined()
  expect((await settings.findAll({ type: 'Text', text: /is out/ })).length).toBe(2)
  expect(await settings.find({ key: 'h-update-opencode' })).toBeDefined()
  expect(await settings.find({ key: 'cx-card-update' })).toBeDefined()
  for (const id of ['copilot', 'copilot-2', 'antigravity']) expect(await settings.find({ key: `h-update-${id}` })).toBeUndefined()

  // Check versions, and Checking… while a check runs.
  expect((await settings.find({ key: 'h-check-versions' }))?.text).toBe('Check versions')
  await settings.press({ key: 'h-check-versions' } as never)
  isChecking = true
  await settings.redraw()
  expect((await settings.find({ key: 'h-check-versions' }))?.text).toBe('Checking…')
  await settings.unmount()
})

test('harnessUpdateAction and codexUpdateAction cover global npm precedence, self-updaters, custom harnesses, pre-releases, missing/current versions and invalid package names', () => {
  const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)

  // 1. Verified global npm package wins over preset self-updaters and PRESET_NPM_PACKAGES.
  expect(
    harnessUpdateAction(preset('opencode'), { version: '2.3.2', latest: '2.4.0', viaNpm: true, isGlobalNpm: true, package: '@opencode/cli' }),
  ).toEqual({
    kind: 'npm',
    command: 'npm',
    args: ['i', '-g', '@opencode/cli@latest'],
    display: 'npm i -g @opencode/cli@latest',
  })
  // Verified global npm custom harness also gets npm update.
  const customNpm = { ...preset('custom'), id: 'mycli', command: 'mycli' }
  expect(
    harnessUpdateAction(
      customNpm,
      { version: '1.0.0', latest: '1.2.0', viaNpm: true, isGlobalNpm: true, package: 'my-cool-cli' },
    ),
  ).toEqual({
    kind: 'npm',
    command: 'npm',
    args: ['i', '-g', 'my-cool-cli@latest'],
    display: 'npm i -g my-cool-cli@latest',
  })

  // 2. Project-local node_modules (viaNpm: true, isGlobalNpm: false) is NOT a verified global npm install.
  expect(
    harnessUpdateAction(preset('gemini'), { version: '0.1.0', latest: '0.2.0', viaNpm: true, isGlobalNpm: false, package: '@google/gemini-cli' }),
  ).toEqual({ kind: 'manual', note: '0.2.0 is out — update it the way you installed it' })
  // Project-local OpenCode falls through to the preset's self-updater.
  expect(
    harnessUpdateAction(preset('opencode'), { version: '2.3.2', latest: '2.4.0', viaNpm: true, isGlobalNpm: false, package: 'opencode-ai' }),
  ).toEqual({ kind: 'self', command: 'opencode', args: ['upgrade'], display: 'opencode upgrade' })

  // 3. Each self-updating preset runs its configured command (quoting paths with spaces in display).
  expect(
    harnessUpdateAction({ ...preset('copilot'), command: 'C:\\Program Files\\Copilot\\copilot.exe' }, { version: '1.0.0', latest: '1.1.0', isGlobalNpm: false }),
  ).toEqual({
    kind: 'self',
    command: 'C:\\Program Files\\Copilot\\copilot.exe',
    args: ['update'],
    display: '"C:\\Program Files\\Copilot\\copilot.exe" update',
  })
  expect(
    harnessUpdateAction(preset('copilot-api'), { version: '1.0.0', latest: '1.1.0', isGlobalNpm: false }),
  ).toEqual({ kind: 'self', command: 'copilot', args: ['update'], display: 'copilot update' })
  expect(
    harnessUpdateAction({ ...preset('claude-cli'), command: '/opt/bin/claude' }, { version: '2.1.0', latest: '2.2.0', isGlobalNpm: false }),
  ).toEqual({ kind: 'self', command: '/opt/bin/claude', args: ['update'], display: '/opt/bin/claude update' })
  expect(
    harnessUpdateAction({ ...preset('opencode'), command: 'my-opencode' }, { version: '2.3.2', latest: '2.4.0', isGlobalNpm: false }),
  ).toEqual({ kind: 'self', command: 'my-opencode', args: ['upgrade'], display: 'my-opencode upgrade' })
  // Preset with empty command cannot run a self-updater -> manual.
  expect(
    harnessUpdateAction({ ...preset('copilot'), command: '   ' }, { version: '1.0.0', latest: '1.1.0', isGlobalNpm: false }),
  ).toEqual({ kind: 'manual', note: '1.1.0 is out — update it the way you installed it' })

  // 4. Custom harness with a preset parser NEVER authorizes a self-updater.
  for (const parser of ['copilot', 'claude', 'opencode'] as const) {
    const custom = { ...preset('custom'), id: `custom-${parser}`, command: parser, parser }
    const act = harnessUpdateAction(custom, { version: '1.0.0', latest: '2.0.0', isGlobalNpm: false })
    expect(act).toEqual({ kind: 'manual', note: '2.0.0 is out — update it the way you installed it' })
    expect(harnessUpdateNote(custom, { version: '1.0.0', latest: '2.0.0', isGlobalNpm: false })).toBe(
      '2.0.0 is out — update it the way you installed it',
    )
  }

  // 5. Pre-release comparisons.
  expect(harnessUpdateAction(preset('copilot'), { version: '1.0.0-beta.1', latest: '1.0.0' })?.kind).toBe('self')
  expect(harnessUpdateAction(preset('copilot'), { version: '1.0.0', latest: '1.0.0-beta.1' })).toBeUndefined()
  expect(harnessUpdateAction(preset('copilot'), { version: '1.0.0-alpha.1', latest: '1.0.0-beta.1' })?.kind).toBe('self')
  expect(harnessUpdateAction(preset('copilot'), { version: '1.0.0-rc-1', latest: '1.0.0-rc-2' })?.kind).toBe('self')
  expect(harnessUpdateAction(preset('copilot'), { version: '1.0.0-rc-2', latest: '1.0.0-rc-1' })).toBeUndefined()

  // 6. Missing or current/ahead versions -> undefined.
  expect(harnessUpdateAction(preset('copilot'), { version: '1.0.0', latest: '1.0.0' })).toBeUndefined()
  expect(harnessUpdateAction(preset('copilot'), { version: '1.2.0', latest: '1.1.0' })).toBeUndefined()
  expect(harnessUpdateAction(preset('copilot'), { version: '1.0.0' })).toBeUndefined()
  expect(harnessUpdateAction(preset('copilot'), { latest: '1.1.0' })).toBeUndefined()
  expect(harnessUpdateAction(preset('copilot'), undefined)).toBeUndefined()

  // 7. Invalid package names are rejected and never fall back to PRESET_NPM_PACKAGES.
  for (const bad of ['--registry=http://evil', '-g', 'foo bar', '../evil', '@scope/', '@UPPER/pkg', '', 'pkg@1.0.0']) {
    expect(isValidNpmPackageName(bad)).toBe(false)
    expect(
      harnessUpdateAction(preset('gemini'), { version: '0.1.0', latest: '0.2.0', isGlobalNpm: true, package: bad }),
    ).toEqual({ kind: 'manual', note: '0.2.0 is out — update it the way you installed it' })
  }
  expect(isValidNpmPackageName('@openai/codex')).toBe(true)
  expect(isValidNpmPackageName('opencode-ai')).toBe(true)

  // 8. codexUpdateAction agrees with codexShortUpdateNote.
  expect(codexUpdateAction({ version: '0.177.4', isGlobalNpm: true, package: '@openai/codex' }, '0.178.0')).toEqual({
    kind: 'npm',
    command: 'npm',
    args: ['i', '-g', '@openai/codex@latest'],
    display: 'npm i -g @openai/codex@latest',
  })
  expect(codexUpdateAction({ version: '0.177.4', isGlobalNpm: true, package: '@acme/codex-fork' }, '0.178.0')).toEqual({
    kind: 'npm',
    command: 'npm',
    args: ['i', '-g', '@acme/codex-fork@latest'],
    display: 'npm i -g @acme/codex-fork@latest',
  })
  expect(codexUpdateAction({ version: '0.177.4', isGlobalNpm: false }, '0.178.0')).toEqual({
    kind: 'manual',
    note: '0.178.0 is out — update it the way you installed it',
  })
  expect(codexUpdateAction({ version: '0.177.4', isGlobalNpm: true, package: '--evil' }, '0.178.0')).toEqual({
    kind: 'manual',
    note: '0.178.0 is out — update it the way you installed it',
  })
  expect(codexUpdateAction({ version: '0.178.0', isGlobalNpm: true, package: '@openai/codex' }, '0.178.0')).toBeUndefined()
  expect(codexUpdateAction(undefined, '0.178.0')).toBeUndefined()

  // 9. updateTargetKey deduplicates by global npm package or normalized resolved CLI path.
  expect(
    updateTargetKey({ kind: 'npm', command: 'npm', args: ['i', '-g', '@github/copilot@latest'], display: 'npm i -g @github/copilot@latest' }),
  ).toBe('npm:@github/copilot')
  expect(
    updateTargetKey({ kind: 'self', command: 'copilot', args: ['update'], display: 'copilot update' }, 'C:\\WinGet\\Copilot.exe'),
  ).toBe(
    updateTargetKey({ kind: 'self', command: 'copilot', args: ['update'], display: 'copilot update' }, 'c:/winget/copilot.exe'),
  )
})

/** Minimal mock EngineInterface for calling exported controller functions directly in tests. */
const makeFakeEngine = (opts: {
  now: number
  harnesses?: ReturnType<typeof fromPreset>[]
  onRun: (argv: string[], files: Map<string, string>) => Promise<void> | void
}) => {
  let now = opts.now
  const states = new Map<string, unknown>()
  const versions = new Map<string, number>()
  const files = new Map<string, string>()
  const store = new Map<string, unknown>()
  const toasts: string[] = []
  const norm = (p: string) => p.replace(/\\/g, '/')
  if (opts.harnesses) {
    states.set('harnesses', opts.harnesses)
    versions.set('harnesses', 1)
  }
  const engine = {
    plugin: { root: 'C:/plugin' },
    clock: { now: async () => now },
    env: { get: async (name: string) => (name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined) },
    store: {
      get: async (key: string) => store.get(key),
      set: async (key: string, val: unknown) => {
        store.set(key, val)
      },
    },
    state: {
      get: async (ref: { key: string }) => ({ value: states.get(ref.key), version: versions.get(ref.key) ?? 0 }),
      set: async (ref: { key: string }, value: unknown, setOpts?: { ifVersion?: number }) => {
        const cur = versions.get(ref.key) ?? 0
        if (setOpts?.ifVersion !== undefined && setOpts.ifVersion !== cur) return { isSet: false, version: cur }
        const next = cur + 1
        states.set(ref.key, value)
        versions.set(ref.key, next)
        return { isSet: true, version: next }
      },
    },
    fs: {
      write: async (p: string, text: string) => {
        files.set(norm(p), text)
      },
      read: async (p: string) => {
        const text = files.get(norm(p))
        if (text === undefined) throw new Error('not found')
        return text
      },
      remove: async (p: string) => {
        files.delete(norm(p))
      },
    },
    process: {
      run: async (argv: string[]) => {
        await opts.onRun(argv, files)
        return { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
      },
    },
    ui: {
      toast: (msg: string) => {
        toasts.push(msg)
      },
    },
  } as unknown as EngineInterface
  return {
    engine,
    states,
    files,
    toasts,
    norm,
    advance: (ms: number) => {
      now += ms
    },
  }
}

test('askHarnessUpdate, cancelHarnessUpdate and confirmHarnessUpdate handle confirm/cancel, verified toast, unchanged version, runner error, retry and cache bypass', async () => {
  const start = Date.UTC(2026, 11, 13, 10)
  const copilot = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  const gemini = fromPreset(PRESETS.find(p => p.id === 'gemini')!)

  let copilotVersion = '1.0.125'
  let versionCheckCalls = 0
  let updateCalls = 0
  let lastUpdateRequest: unknown
  let updateResult: { ok: boolean; error?: string } = { ok: false, error: 'EACCES: permission denied' }

  const { engine, states, toasts, norm } = makeFakeEngine({
    now: start,
    harnesses: [copilot, gemini],
    onRun: (argv, files) => {
      if (argv.some(a => a.endsWith('/bin/cli-versions.mjs'))) {
        versionCheckCalls++
        const outFile = norm(argv[2] ?? '')
        files.set(
          outFile,
          JSON.stringify({
            at: start,
            results: {
              copilot: {
                version: copilotVersion,
                latest: '1.0.130',
                viaNpm: false,
                isGlobalNpm: false,
                path: 'C:\\WinGet\\copilot.exe',
              },
              gemini: {
                version: '0.1.0',
                latest: '0.2.0',
                viaNpm: false,
                isGlobalNpm: false,
                path: 'C:\\Tools\\gemini.exe',
              },
            },
          }),
        )
      } else if (argv.some(a => a.endsWith('/bin/cli-update.mjs'))) {
        updateCalls++
        const outFile = norm(argv[2] ?? '')
        const inFile = norm(argv[3] ?? '')
        lastUpdateRequest = JSON.parse(files.get(inFile) ?? '{}')
        files.set(outFile, JSON.stringify(updateResult))
      }
    },
  })

  await checkHarnessVersions(engine, { force: true })
  expect(versionCheckCalls).toBe(1)

  // Manual-only card (standalone Gemini) is a no-op on askHarnessUpdate.
  await askHarnessUpdate(engine, 'gemini')
  expect(states.get('harnessUpdates')).toBeUndefined()

  // Eligible card enters confirm with exact display command and target version, and cancel clears it.
  await askHarnessUpdate(engine, 'copilot')
  expect(states.get('harnessUpdates')).toEqual({
    copilot: { phase: 'confirm', display: 'copilot update', target: '1.0.130' },
  })
  await cancelHarnessUpdate(engine, 'copilot')
  expect(states.get('harnessUpdates')).toEqual({})

  // 1. Runner failure -> phase failed with runner error, no toast.
  await askHarnessUpdate(engine, 'copilot')
  await confirmHarnessUpdate(engine, 'copilot')
  expect(updateCalls).toBe(1)
  expect(lastUpdateRequest).toEqual({ kind: 'self', command: 'copilot', arg: 'update' })
  expect(states.get('harnessUpdates')).toEqual({
    copilot: { phase: 'failed', display: 'copilot update', target: '1.0.130', error: 'EACCES: permission denied' },
  })
  expect(toasts).toEqual([])

  // 2. Retry from failed: runner returns ok:true, but CLI still reports 1.0.125 -> failed, no toast; bypassed 10-min TTL!
  updateResult = { ok: true }
  await confirmHarnessUpdate(engine, 'copilot')
  expect(updateCalls).toBe(2)
  expect(versionCheckCalls).toBe(2)
  expect(states.get('harnessUpdates')).toEqual({
    copilot: { phase: 'failed', display: 'copilot update', target: '1.0.130', error: 'Still on 1.0.125 after the update.' },
  })
  expect(toasts).toEqual([])

  // 3. Retry again: CLI now reports 1.0.130 -> clears entry and toasts verified success!
  copilotVersion = '1.0.130'
  await confirmHarnessUpdate(engine, 'copilot')
  expect(updateCalls).toBe(3)
  expect(versionCheckCalls).toBe(3)
  expect(states.get('harnessUpdates')).toEqual({})
  expect(toasts).toEqual(['GitHub Copilot updated to 1.0.130'])

  // Up to date now -> askHarnessUpdate is a no-op.
  await askHarnessUpdate(engine, 'copilot')
  expect(states.get('harnessUpdates')).toEqual({})
  expect(harnessUpdatesAtom).toBeDefined()
})

test('confirmHarnessUpdate prevents duplicate runs, shares one update across cards on the same install, drops stale confirms on recheck, and ignores stale overlapping version checks', async () => {
  const start = Date.UTC(2026, 11, 13, 11)
  const copilot = fromPreset(PRESETS.find(p => p.id === 'copilot')!)
  const copilotApi = fromPreset(PRESETS.find(p => p.id === 'copilot-api')!)

  let version = '1.0.125'
  const latest = '1.0.130'
  let isGlobalNpm = false
  let updateCalls = 0
  let releaseUpdate: (() => void) | undefined
  let markUpdateStarted: (() => void) | undefined
  const updateStarted = new Promise<void>(resolve => {
    markUpdateStarted = resolve
  })
  let slowCheckGate: (() => void) | undefined
  let markSlowCheckStarted: (() => void) | undefined
  const slowCheckStarted = new Promise<void>(resolve => {
    markSlowCheckStarted = resolve
  })
  let slowNextVersionCheck = false
  let checkSeq = 0

  const { engine, states, toasts, norm } = makeFakeEngine({
    now: start,
    harnesses: [copilot, copilotApi],
    onRun: async (argv, files) => {
      if (argv.some(a => a.endsWith('/bin/cli-versions.mjs'))) {
        const seq = ++checkSeq
        const outFile = norm(argv[2] ?? '')
        const snapshotVersion = version
        const snapshotLatest = latest
        const snapshotGlobal = isGlobalNpm
        if (slowNextVersionCheck) {
          slowNextVersionCheck = false
          markSlowCheckStarted?.()
          await new Promise<void>(resolve => {
            slowCheckGate = resolve
          })
        }
        files.set(
          outFile,
          JSON.stringify({
            at: start + seq,
            results: {
              copilot: {
                version: snapshotVersion,
                latest: snapshotLatest,
                viaNpm: snapshotGlobal,
                isGlobalNpm: snapshotGlobal,
                ...(snapshotGlobal ? { package: '@github/copilot' } : {}),
                path: 'C:\\WinGet\\copilot.exe',
              },
              'copilot-api': {
                version: snapshotVersion,
                latest: snapshotLatest,
                viaNpm: snapshotGlobal,
                isGlobalNpm: snapshotGlobal,
                ...(snapshotGlobal ? { package: '@github/copilot' } : {}),
                path: 'C:\\WinGet\\copilot.exe',
              },
            },
          }),
        )
      } else if (argv.some(a => a.endsWith('/bin/cli-update.mjs'))) {
        updateCalls++
        const outFile = norm(argv[2] ?? '')
        markUpdateStarted?.()
        await new Promise<void>(resolve => {
          releaseUpdate = resolve
        })
        version = '1.0.130'
        files.set(outFile, JSON.stringify({ ok: true }))
      }
    },
  })

  await checkHarnessVersions(engine, { force: true })

  // 1. Pending confirm is dropped if a version recheck changes the action (e.g. switched to global npm).
  await askHarnessUpdate(engine, 'copilot')
  expect((states.get('harnessUpdates') as Record<string, { phase: string }>)?.copilot?.phase).toBe('confirm')
  isGlobalNpm = true
  await checkHarnessVersions(engine, { force: true })
  expect(states.get('harnessUpdates')).toEqual({})

  // 2. Overlapping version checks: slow stale check #1 must not overwrite newer forced check #2.
  isGlobalNpm = false
  version = '1.0.125'
  slowNextVersionCheck = true
  const slowCheck = checkHarnessVersions(engine, { force: true })
  await slowCheckStarted
  version = '1.0.126'
  await checkHarnessVersions(engine, { force: true })
  expect((states.get('harnessVersions') as { results: Record<string, { version?: string }> }).results.copilot?.version).toBe('1.0.126')
  // Now release the older slow check: it must NOT overwrite 1.0.126 with 1.0.125!
  slowCheckGate?.()
  await slowCheck
  expect((states.get('harnessVersions') as { results: Record<string, { version?: string }> }).results.copilot?.version).toBe('1.0.126')

  // 3. Shared install + duplicate presses: copilot and copilot-api share C:\WinGet\copilot.exe.
  const p1 = confirmHarnessUpdate(engine, 'copilot')
  const p2 = confirmHarnessUpdate(engine, 'copilot')
  const p3 = confirmHarnessUpdate(engine, 'copilot-api')
  await updateStarted
  expect(updateCalls).toBe(1)
  expect(states.get('harnessUpdates')).toEqual({
    copilot: { phase: 'updating', display: 'copilot update', target: '1.0.130' },
    'copilot-api': { phase: 'updating', display: 'copilot update', target: '1.0.130' },
  })
  // cancelHarnessUpdate is a no-op while updating.
  await cancelHarnessUpdate(engine, 'copilot')
  expect((states.get('harnessUpdates') as Record<string, { phase: string }>)?.copilot?.phase).toBe('updating')

  releaseUpdate?.()
  await Promise.all([p1, p2, p3])
  expect(updateCalls).toBe(1)
  expect(states.get('harnessUpdates')).toEqual({})
  // Deduplicated single toast for shared product.
  expect(toasts).toEqual(['GitHub Copilot updated to 1.0.130'])
})

test('built-in Codex updates via confirmHarnessUpdate and cx-update go through bin/cli-update.mjs and verify via findCodex', async ($, on) => {
  // Part A: askHarnessUpdate / confirmHarnessUpdate for 'codex' (direct controller path).
  const start = Date.UTC(2026, 11, 13, 12)
  let codexVersionA = '0.177.4'
  let codexFindCallsA = 0
  let codexFindHadUpdateFlagA = false
  let cliUpdateCallsA = 0
  let lastReqA: unknown

  const { engine, states: statesA, toasts: toastsA, norm } = makeFakeEngine({
    now: start,
    harnesses: [],
    onRun: (argv, files) => {
      if (argv.some(a => a.endsWith('/bin/codex-find.mjs'))) {
        codexFindCallsA++
        if (argv.includes('--update')) codexFindHadUpdateFlagA = true
        const outFile = norm(argv[2] ?? '')
        files.set(
          outFile,
          JSON.stringify({
            candidates: [
              {
                path: 'C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd',
                version: codexVersionA,
                viaNpm: true,
                isGlobalNpm: true,
                package: '@openai/codex',
              },
            ],
            latest: '0.178.0',
          }),
        )
      } else if (argv.some(a => a.endsWith('/bin/cli-update.mjs'))) {
        cliUpdateCallsA++
        const outFile = norm(argv[2] ?? '')
        const inFile = norm(argv[3] ?? '')
        lastReqA = JSON.parse(files.get(inFile) ?? '{}')
        codexVersionA = '0.178.0'
        files.set(outFile, JSON.stringify({ ok: true }))
      }
    },
  })

  await refreshHarnessVersions(engine)
  expect(codexFindCallsA).toBe(1)
  await askHarnessUpdate(engine, 'codex')
  expect(statesA.get('harnessUpdates')).toEqual({
    codex: { phase: 'confirm', display: 'npm i -g @openai/codex@latest', target: '0.178.0' },
  })
  await confirmHarnessUpdate(engine, 'codex')
  expect(cliUpdateCallsA).toBe(1)
  expect(lastReqA).toEqual({ kind: 'npm', package: '@openai/codex' })
  expect(codexFindCallsA).toBe(2)
  expect(codexFindHadUpdateFlagA).toBe(false)
  expect(statesA.get('harnessUpdates')).toEqual({})
  expect(toastsA).toEqual(['OpenAI Codex updated to 0.178.0'])

  // Part B: pressing the existing cx-update button in Codex Edit view goes through bin/cli-update.mjs (never codex-find --update).
  const clock = mock.clock(on, { now: start + 1000 })
  memStore(on, { harnesses: [], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-upd-codex' }))
  on('session.root', () => ({ value: 'C:\\src\\proj' }))
  on('session.cwd', () => ({ value: 'C:\\src\\proj' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  const toastsB: string[] = []
  on('ui.toast', (_$, e) => {
    toastsB.push(String((e as { text?: string }).text ?? ''))
    return { value: undefined }
  })
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.close', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', () => ({ value: [] }))

  const filesB = new Map<string, string>()
  on('fs.write', (_$, e) => {
    filesB.set(norm(e.path), e.text)
    return { value: undefined }
  })
  on('fs.read', (_$, e) => {
    const text = filesB.get(norm(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })

  let codexVersionB = '0.177.4'
  let codexFindHadUpdateFlagB = false
  let cliUpdateCallsB = 0
  let lastReqB: unknown

  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/codex-find.mjs'))) {
      if (argv.includes('--update')) codexFindHadUpdateFlagB = true
      const outFile = norm(argv[2] ?? '')
      filesB.set(
        outFile,
        JSON.stringify({
          candidates: [
            {
              path: 'C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd',
              version: codexVersionB,
              viaNpm: true,
              isGlobalNpm: true,
              package: '@openai/codex',
            },
          ],
          latest: '0.178.0',
        }),
      )
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.some(a => a.endsWith('/bin/cli-update.mjs'))) {
      cliUpdateCallsB++
      const outFile = norm(argv[2] ?? '')
      const inFile = norm(argv[3] ?? '')
      lastReqB = JSON.parse(filesB.get(inFile) ?? '{}')
      codexVersionB = '0.178.0'
      filesB.set(outFile, JSON.stringify({ ok: true }))
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: 'C:\\src\\proj', surface: 'desktop', isInteractive: true })
  const settings = await mountSettings($, 80)
  await clock.settle()
  await settings.press({ key: 'cx-edit' } as never)
  await settings.redraw()
  expect((await settings.find({ key: 'cx-update' }))?.text).toBe('Update Codex (npm)')
  await settings.press({ key: 'cx-update' } as never)
  await clock.settle()
  expect(cliUpdateCallsB).toBe(1)
  expect(lastReqB).toEqual({ kind: 'npm', package: '@openai/codex' })
  expect(codexFindHadUpdateFlagB).toBe(false)
  expect(toastsB).toContain('OpenAI Codex updated to 0.178.0')
  await settings.unmount()
})

test('Settings harness cards: Update shows the command with Confirm and Cancel, then Updating…, Checking the version…, a toast, or the error with Retry and Dismiss; Codex the same', async ($, on) => {
  const start = Date.UTC(2026, 11, 13, 14)
  const clock = mock.clock(on, { now: start })
  const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)
  memStore(on, { harnesses: [preset('copilot'), preset('opencode'), preset('gemini'), preset('antigravity')], 'codex-enabled': true })
  on('session.id', () => ({ value: 'sid-card-update' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }) as never)
  on('fs.list', () => ({ value: [] }))
  const toasts: string[] = []
  on('ui.toast', (_$, e) => {
    toasts.push(String((e as { text?: string }).text ?? ''))
    return { value: undefined }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.close', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  const norm = (p: string) => p.replace(/\\/g, '/')
  const files = new Map<string, string>()
  on('fs.write', (_$, e) => {
    files.set(norm(e.path), e.text)
    return { value: undefined }
  })
  on('fs.read', (_$, e) => {
    const text = files.get(norm(e.path))
    return text === undefined ? { deny: 'not found' } : { value: text }
  })

  // Installed versions: Copilot (self-updater) and OpenCode (global npm) and Codex (global npm) are behind,
  // Gemini is behind but installed some other way (manual), Antigravity is current.
  const installed = { copilot: '1.0.125', opencode: '2.3.2', codex: '0.177.4' }
  const updateResults: Record<string, { ok: boolean; error?: string }> = {}
  const updateRequests: unknown[] = []
  let gate: Promise<void> | undefined
  const ok = { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  on('process.run', async (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/cli-versions.mjs'))) {
      if (gate) await gate
      files.set(
        norm(argv[2] ?? ''),
        JSON.stringify({
          results: {
            copilot: { version: installed.copilot, latest: '1.0.130', viaNpm: false, isGlobalNpm: false, path: 'C:\\WinGet\\copilot.exe' },
            opencode: { version: installed.opencode, latest: '2.5.1', viaNpm: true, isGlobalNpm: true, package: 'opencode-ai', path: 'C:\\npm\\opencode.cmd' },
            gemini: { version: '0.1.0', latest: '0.2.0', viaNpm: false, isGlobalNpm: false, path: 'C:\\Tools\\gemini.exe' },
            antigravity: { version: '1.5.30', latest: '1.5.30' },
          },
        }),
      )
    } else if (argv.some(a => a.endsWith('/bin/codex-find.mjs'))) {
      files.set(
        norm(argv[2] ?? ''),
        JSON.stringify({
          candidates: [{ path: 'C:\\npm\\codex.cmd', version: installed.codex, viaNpm: true, isGlobalNpm: true, package: '@openai/codex' }],
          latest: '0.178.0',
        }),
      )
    } else if (argv.some(a => a.endsWith('/bin/cli-update.mjs'))) {
      if (gate) await gate
      const req = JSON.parse(files.get(norm(argv[3] ?? '')) ?? '{}') as { kind: string; package?: string; command?: string }
      updateRequests.push(req)
      const id = req.kind === 'self' ? 'copilot' : req.package === 'opencode-ai' ? 'opencode' : 'codex'
      const res = updateResults[id] ?? { ok: true }
      if (res.ok) installed[id] = id === 'copilot' ? '1.0.130' : id === 'opencode' ? '2.5.1' : '0.178.0'
      files.set(norm(argv[2] ?? ''), JSON.stringify(res))
    }
    return ok
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  const settings = await mountSettings($, 80)
  await clock.settle()
  await settings.redraw()

  // Update shows only where we can run the update; the manual install keeps its instructions.
  expect(await settings.find({ key: 'h-update-copilot' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-opencode' })).toBeDefined()
  expect(await settings.find({ key: 'cx-card-update' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-gemini' })).toBeUndefined()
  expect(await settings.find({ key: 'h-update-antigravity' })).toBeUndefined()
  expect(await settings.find({ type: 'Text', text: '1.0.130 is out' })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: '2.5.1 is out' })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: '0.178.0 is out' })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: '0.2.0 is out — update it the way you installed it' })).toBeDefined()
  // The card's other controls stay.
  for (const key of ['h-check-versions', 'cx-toggle', 'cx-edit', 'h-toggle-copilot', 'h-edit-copilot', 'h-toggle-gemini']) {
    expect(await settings.find({ key })).toBeDefined()
  }

  // Update -> the exact command with Confirm and Cancel; Cancel goes back and runs nothing.
  await settings.press({ key: 'h-update-copilot' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: 'copilot update' })).toBeDefined()
  expect(await settings.find({ type: 'Text', text: 'Update to 1.0.130: this runs on your computer' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-confirm-copilot' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-cancel-copilot' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-copilot' })).toBeUndefined()
  await settings.press({ key: 'h-update-cancel-copilot' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ key: 'h-update-copilot' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-confirm-copilot' })).toBeUndefined()
  expect(updateRequests).toEqual([])

  // Confirm -> Updating…, then Checking the version…, then a toast and the line goes away.
  await settings.press({ key: 'h-update-copilot' } as never)
  await clock.settle()
  let release!: () => void
  gate = new Promise<void>(r => {
    release = r
  })
  await settings.press({ key: 'h-update-confirm-copilot' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: 'Updating…' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-confirm-copilot' })).toBeUndefined()
  let releaseCheck!: () => void
  const checkGate = new Promise<void>(r => {
    releaseCheck = r
  })
  const first = gate
  gate = first.then(() => checkGate)
  release()
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: 'Checking the version…' })).toBeDefined()
  gate = undefined
  releaseCheck()
  await clock.settle()
  await settings.redraw()
  expect(updateRequests).toEqual([{ kind: 'self', command: 'copilot', arg: 'update' }])
  expect(toasts).toContain('GitHub Copilot updated to 1.0.130')
  expect(await settings.find({ type: 'Text', text: /Updating…|Checking the version…/ })).toBeUndefined()
  expect(await settings.find({ key: 'h-update-copilot' })).toBeUndefined()
  expect(await settings.find({ type: 'Text', text: '1.0.130 is out' })).toBeUndefined()

  // A failure stays with Retry and Dismiss; Dismiss goes back, Retry runs it again.
  updateResults.opencode = { ok: false, error: 'EACCES: permission denied' }
  await settings.press({ key: 'h-update-opencode' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: 'npm i -g opencode-ai@latest' })).toBeDefined()
  await settings.press({ key: 'h-update-confirm-opencode' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: 'Update failed: EACCES: permission denied' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-retry-opencode' })).toBeDefined()
  expect(await settings.find({ key: 'h-update-dismiss-opencode' })).toBeDefined()
  await settings.press({ key: 'h-update-dismiss-opencode' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: /Update failed/ })).toBeUndefined()
  expect(await settings.find({ key: 'h-update-opencode' })).toBeDefined()
  await settings.press({ key: 'h-update-opencode' } as never)
  await clock.settle()
  await settings.press({ key: 'h-update-confirm-opencode' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ key: 'h-update-retry-opencode' })).toBeDefined()
  updateResults.opencode = { ok: true }
  await settings.press({ key: 'h-update-retry-opencode' } as never)
  await clock.settle()
  await settings.redraw()
  expect(toasts).toContain('OpenCode updated to 2.5.1')
  expect(await settings.find({ key: 'h-update-opencode' })).toBeUndefined()
  expect(await settings.find({ key: 'h-update-retry-opencode' })).toBeUndefined()

  // The built-in Codex card works the same way, with its own keys.
  await settings.press({ key: 'cx-card-update' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: 'npm i -g @openai/codex@latest' })).toBeDefined()
  expect(await settings.find({ key: 'cx-card-update-confirm' })).toBeDefined()
  await settings.press({ key: 'cx-card-update-cancel' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ key: 'cx-card-update-confirm' })).toBeUndefined()
  expect(await settings.find({ key: 'cx-card-update' })).toBeDefined()
  updateResults.codex = { ok: false, error: 'npm exited with code 1' }
  await settings.press({ key: 'cx-card-update' } as never)
  await clock.settle()
  await settings.press({ key: 'cx-card-update-confirm' } as never)
  await clock.settle()
  await settings.redraw()
  expect(await settings.find({ type: 'Text', text: 'Update failed: npm exited with code 1' })).toBeDefined()
  expect(await settings.find({ key: 'cx-card-update-dismiss' })).toBeDefined()
  updateResults.codex = { ok: true }
  await settings.press({ key: 'cx-card-update-retry' } as never)
  await clock.settle()
  await settings.redraw()
  expect(toasts).toContain('OpenAI Codex updated to 0.178.0')
  expect(await settings.find({ key: 'cx-card-update' })).toBeUndefined()
  expect(await settings.find({ key: 'cx-card-update-retry' })).toBeUndefined()
  expect(await settings.find({ key: 'h-check-versions' })).toBeDefined()
  await settings.unmount()
})

test('Settings harness card Update renders on mobile and in a narrow pane without crashing', async ($, on) => {
  mock.clock(on)
  const preset = (id: string) => fromPreset(PRESETS.find(p => p.id === id)!)
  memStore(on, { harnesses: [preset('copilot')], 'codex-enabled': true })
  quietSession(on, 'sid-card-update-mobile')
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const seeded: Record<string, unknown> = {
    harnessVersions: { at: 1, isChecking: false, results: { copilot: { version: '1.0.125', latest: '1.0.130', isGlobalNpm: false } } },
    codexBin: { chosen: { path: 'C:\\npm\\codex.cmd', version: '0.177.4', viaNpm: true, isGlobalNpm: true, package: '@openai/codex' }, latest: '0.178.0' },
    harnessUpdates: { codex: { phase: 'failed', display: 'npm i -g @openai/codex@latest', error: 'npm exited with code 1', target: '0.178.0' } },
  }
  on('state.get', (_$, e, next) => (e.key in seeded ? ({ value: { value: seeded[e.key], version: 1 } } as never) : next(e)))
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  for (const [surface, cols] of [['mobile', 40], ['desktop', 40], ['terminal', 40], ['desktop', 100]] as const) {
    const s = await $.ui.mount({
      plugin: 'agent-deck',
      surface,
      component: 'Pane',
      requestId: 'agent-deck-settings',
      props: { title: 'Agent Deck settings', isFocused: true, bodyColumns: cols, placement: 'dock' } as never,
    })
    expect(await s.find({ key: 'h-update-copilot' })).toBeDefined()
    expect(await s.find({ type: 'Text', text: 'Update failed: npm exited with code 1' })).toBeDefined()
    expect(await s.find({ key: 'cx-card-update-retry' })).toBeDefined()
    expect(await s.find({ key: 'cx-card-update-dismiss' })).toBeDefined()
    expect(await s.find({ key: 'h-toggle-copilot' })).toBeDefined()
    await s.unmount()
  }
})

test('planRunPrune decides run folders and codex-find files across all eligibility and safety rules', async () => {
  const DAY = 86_400_000
  const HOUR = 60 * 60_000
  const now = Date.UTC(2026, 11, 13, 21, 0, 0)
  const makeId = (ts: number, suffix: string) => `${ts.toString(36)}-${suffix}`
  const file = (name: string, mtimeMs: number, extra: Partial<PruneChildEntry> = {}): PruneChildEntry => ({
    name,
    kind: 'file',
    mtimeMs,
    isLink: false,
    ...extra,
  })
  const makeFolder = (
    name: string,
    mtimeMs: number,
    opts: {
      root?: 'runs' | 'harness-runs'
      hasExit?: boolean
      deliveredText?: string
      hasDelivered?: boolean
      pidText?: string
      isPidAlive?: boolean
      isLink?: boolean
      kind?: 'file' | 'dir' | 'other'
      extraChildren?: PruneChildEntry[]
    } = {},
  ): PruneFolderCandidate => {
    const children: PruneChildEntry[] = [file('meta.json', mtimeMs), file('events.jsonl', mtimeMs)]
    if (opts.hasExit !== false) children.push(file('exit.txt', mtimeMs))
    if (opts.hasDelivered ?? opts.deliveredText !== undefined) children.push(file('delivered.txt', mtimeMs))
    if (opts.pidText !== undefined) children.push(file('pid.txt', mtimeMs))
    if (opts.extraChildren) children.push(...opts.extraChildren)
    return {
      root: opts.root ?? 'runs',
      name,
      kind: opts.kind ?? 'dir',
      isLink: opts.isLink ?? false,
      children,
      deliveredText: opts.deliveredText,
      pidText: opts.pidText,
      isPidAlive: opts.isPidAlive,
    }
  }

  const idDeliveredOld = makeId(now - 10 * DAY, 'a001')
  const idHarnessDeliveredOld = makeId(now - 9 * DAY, 'a002')
  const idDeliveredRecent = makeId(now - 6 * DAY, 'a003')
  const idDeliveredBoundary = makeId(now - 7 * DAY, 'a004')
  const idNewestFileRecent = makeId(now - 12 * DAY, 'a005')
  const idUndeliveredFresh = makeId(now - 15 * DAY, 'a006')
  const idClaimedFresh = makeId(now - 20 * DAY, 'a007')
  const idUndeliveredOver30d = makeId(now - 31 * DAY, 'a008')
  const idClaimedOver30d = makeId(now - 35 * DAY, 'a009')
  const idLivePidNoExit = makeId(now - 40 * DAY, 'a010')
  const idLivePidWithExit = makeId(now - 40 * DAY, 'a011')
  const idNoExitDeadFresh = makeId(now - 5 * DAY, 'a012')
  const idNoExitDeadOldDelivered = makeId(now - 11 * DAY, 'a013')
  const idNoExitDeadOldUndelivered = makeId(now - 11 * DAY, 'a014')
  const idNoExitDeadOver30dUndelivered = makeId(now - 32 * DAY, 'a015')
  const idNoExitNoPidOld = makeId(now - 45 * DAY, 'a016')
  const idNoExitUnknownPid = makeId(now - 45 * DAY, 'a017')
  const idLinkDir = makeId(now - 20 * DAY, 'a018')
  const idLinkChild = makeId(now - 20 * DAY, 'a019')
  const idSubdirChild = makeId(now - 20 * DAY, 'a020')
  const idActiveSession = makeId(now - 14 * DAY, 'a021')

  const folders: PruneFolderCandidate[] = [
    // Qualifies: finished + delivered + > 7d
    makeFolder(idDeliveredOld, now - 10 * DAY, { deliveredText: String(now - 10 * DAY) }),
    makeFolder(idHarnessDeliveredOld, now - 9 * DAY, { root: 'harness-runs', deliveredText: String(now - 9 * DAY) }),
    // Kept: delivered but <= 7d (6d, exact 7d, or old meta.json with a newer delivered.txt)
    makeFolder(idDeliveredRecent, now - 6 * DAY, { deliveredText: String(now - 6 * DAY) }),
    makeFolder(idDeliveredBoundary, now - 7 * DAY, { deliveredText: String(now - 7 * DAY) }),
    makeFolder(idNewestFileRecent, now - 12 * DAY, {
      deliveredText: String(now - 2 * DAY),
      hasDelivered: false,
      extraChildren: [file('delivered.txt', now - 2 * DAY)],
    }),
    // Undelivered: < 30d kept, > 30d pruned (both missing delivered.txt and active/stale claim)
    makeFolder(idUndeliveredFresh, now - 15 * DAY, { hasDelivered: false }),
    makeFolder(idClaimedFresh, now - 20 * DAY, { deliveredText: deliveryClaim('tok-1', now - 20 * DAY) }),
    makeFolder(idUndeliveredOver30d, now - 31 * DAY, { hasDelivered: false }),
    makeFolder(idClaimedOver30d, now - 35 * DAY, { deliveredText: deliveryClaim('tok-2', now - 35 * DAY) }),
    // Live pid: NEVER deleted (even with exit.txt or > 30d)
    makeFolder(idLivePidNoExit, now - 40 * DAY, { hasExit: false, pidText: '4242', isPidAlive: true, deliveredText: '1' }),
    makeFolder(idLivePidWithExit, now - 40 * DAY, { hasExit: true, pidText: '4243', isPidAlive: true, deliveredText: '1' }),
    // No exit marker: dead pid counts as finished only if > 7d (and delivered or > 30d); missing/unknown pid is kept
    makeFolder(idNoExitDeadFresh, now - 5 * DAY, { hasExit: false, pidText: '5001', isPidAlive: false, deliveredText: '1' }),
    makeFolder(idNoExitDeadOldDelivered, now - 11 * DAY, { root: 'harness-runs', hasExit: false, pidText: '5002', isPidAlive: false, deliveredText: '1' }),
    makeFolder(idNoExitDeadOldUndelivered, now - 11 * DAY, { root: 'harness-runs', hasExit: false, pidText: '5003', isPidAlive: false, hasDelivered: false }),
    makeFolder(idNoExitDeadOver30dUndelivered, now - 32 * DAY, { root: 'harness-runs', hasExit: false, pidText: '5004', isPidAlive: false, hasDelivered: false }),
    makeFolder(idNoExitNoPidOld, now - 45 * DAY, { hasExit: false, deliveredText: '1' }),
    makeFolder(idNoExitUnknownPid, now - 45 * DAY, { hasExit: false, pidText: '5005', isPidAlive: undefined, deliveredText: '1' }),
    // Safety: symlinks, subdirectories, odd folder names, and current-session ids are skipped
    makeFolder(idLinkDir, now - 20 * DAY, { isLink: true, kind: 'other', deliveredText: '1' }),
    makeFolder(idLinkChild, now - 20 * DAY, { deliveredText: '1', extraChildren: [file('link.txt', now - 20 * DAY, { isLink: true, kind: 'other' })] }),
    makeFolder(idSubdirChild, now - 20 * DAY, { deliveredText: '1', extraChildren: [{ name: 'nested', kind: 'dir', mtimeMs: 0, isLink: false }] }),
    makeFolder('old-runs', now - 40 * DAY, { deliveredText: '1' }),
    makeFolder('my-backup-dir', now - 40 * DAY, { deliveredText: '1' }),
    makeFolder('../escape', now - 40 * DAY, { deliveredText: '1' }),
    makeFolder(idActiveSession, now - 14 * DAY, { deliveredText: '1' }),
  ]

  const codexFindFiles = [
    { name: `codex-find-${makeId(now - 2 * HOUR, 'f001')}.json`, kind: 'file' as const, mtimeMs: now - 2 * HOUR, isLink: false },
    { name: `codex-find-${makeId(now - HOUR, 'f002')}.json`, kind: 'file' as const, mtimeMs: now - HOUR, isLink: false },
    { name: `codex-find-${makeId(now - 30 * 60_000, 'f003')}.json`, kind: 'file' as const, mtimeMs: now - 30 * 60_000, isLink: false },
    { name: `codex-find-${makeId(now - 3 * HOUR, 'f004')}.json`, kind: 'file' as const, mtimeMs: now - 3 * HOUR, isLink: true },
    { name: 'notes.json', kind: 'file' as const, mtimeMs: now - 5 * HOUR, isLink: false },
    { name: 'codex-find.json', kind: 'file' as const, mtimeMs: now - 5 * HOUR, isLink: false },
  ]

  const plan = planRunPrune({
    now,
    folders,
    codexFindFiles,
    activeIds: [idActiveSession],
  })

  // Ordered oldest lastActivityMs first:
  expect(plan.folders.map(f => [f.root, f.name, f.reason])).toEqual([
    ['runs', idClaimedOver30d, 'undelivered-expired'],
    ['harness-runs', idNoExitDeadOver30dUndelivered, 'undelivered-expired'],
    ['runs', idUndeliveredOver30d, 'undelivered-expired'],
    ['harness-runs', idNoExitDeadOldDelivered, 'delivered'],
    ['runs', idDeliveredOld, 'delivered'],
    ['harness-runs', idHarnessDeliveredOld, 'delivered'],
  ])
  expect(plan.totalEligibleFolders).toBe(6)
  expect(plan.codexFindFiles).toEqual([`codex-find-${makeId(now - 2 * HOUR, 'f001')}.json`])

  // Per-pass cap keeps the oldest qualifying folders first and reports totalEligibleFolders.
  const capped = planRunPrune({ now, folders, codexFindFiles, activeIds: [idActiveSession], maxFolders: 2 })
  expect(capped.folders.map(f => f.name)).toEqual([idClaimedOver30d, idNoExitDeadOver30dUndelivered])
  expect(capped.totalEligibleFolders).toBe(6)

  // Store 24h gate helper and name/timestamp/result-message helpers.
  expect(shouldRunPrune(undefined, now)).toBe(true)
  expect(shouldRunPrune(now - RUN_PRUNE_INTERVAL_MS + 1, now)).toBe(false)
  expect(shouldRunPrune(now - RUN_PRUNE_INTERVAL_MS, now)).toBe(true)
  expect(RUN_PRUNE_AFTER_MS).toBe(7 * DAY)
  expect(RUN_PRUNE_UNDELIVERED_MS).toBe(30 * DAY)
  expect(CODEX_FIND_PRUNE_MS).toBe(HOUR)
  expect(RUN_PRUNE_MAX_PER_PASS).toBe(200)
  expect(isRunFolderName(idDeliveredOld)).toBe(true)
  expect(isRunFolderName('old-runs')).toBe(false)
  expect(isCodexFindFileName(`codex-find-${idDeliveredOld}.json`)).toBe(true)
  expect(isCodexFindFileName('other.json')).toBe(false)
  expect(runIdTimestamp(idDeliveredOld)).toBe(now - 10 * DAY)
  expect(runIdTimestamp('odd-name')).toBeUndefined()

  expect(missingRunResultMessage({ kind: 'codex', id: idDeliveredOld, now, dirExists: false })).toBe(
    `Codex run ${idDeliveredOld} was older than 7 days and has been cleaned up.`,
  )
  expect(missingRunResultMessage({ kind: 'harness', id: idHarnessDeliveredOld, now, dirExists: false })).toBe(
    `Run ${idHarnessDeliveredOld} was older than 7 days and has been cleaned up.`,
  )
  // Folder still on disk (not pruned) or recent / non-run-id keeps the normal message.
  expect(missingRunResultMessage({ kind: 'codex', id: idDeliveredOld, now, dirExists: true })).toBe(
    `No Codex run with id ${idDeliveredOld} in this session.`,
  )
  expect(missingRunResultMessage({ kind: 'harness', id: idDeliveredRecent, now, dirExists: false })).toBe(
    `No agent_run with id ${idDeliveredRecent} in this session.`,
  )
  expect(missingRunResultMessage({ kind: 'codex', id: 'unknown-id', now, dirExists: false })).toBe(
    'No Codex run with id unknown-id in this session.',
  )
})

test('session start prunes only qualifying run folders and stale codex-find files, honours 24h store gate, removes codex-find after read, and result tools explain pruned ids', async ($, on) => {
  const DAY = 86_400_000
  const HOUR = 60 * 60_000
  const start = Date.UTC(2026, 11, 13, 21, 0, 0)
  const clock = mock.clock(on, { now: start })
  const store = memStore(on, { harnesses: [], 'codex-enabled': true })
  const norm = (p: string) => p.replace(/\\/g, '/')
  const makeId = (ts: number, suffix: string) => `${ts.toString(36)}-${suffix}`

  const home = 'C:/Users/me'
  const runsRootDir = `${home}/.claude/agent-deck/runs`
  const harnessRootDir = `${home}/.claude/agent-deck/harness-runs`

  type VNode =
    | { kind: 'file'; text: string; mtimeMs: number; isLink?: boolean }
    | { kind: 'dir'; mtimeMs: number; isLink?: boolean }
  const vfs = new Map<string, VNode>()
  vfs.set(runsRootDir, { kind: 'dir', mtimeMs: start })
  vfs.set(harnessRootDir, { kind: 'dir', mtimeMs: start })

  const addRunDir = (
    root: string,
    id: string,
    mtimeMs: number,
    files: Record<string, string>,
    opts: { isLink?: boolean } = {},
  ) => {
    const dir = `${root}/${id}`
    vfs.set(dir, { kind: 'dir', mtimeMs, isLink: opts.isLink })
    for (const [name, text] of Object.entries(files)) {
      vfs.set(`${dir}/${name}`, { kind: 'file', text, mtimeMs })
    }
  }

  const idCodexPrune = makeId(start - 10 * DAY, 'p001')
  const idCodexRecent = makeId(start - 2 * DAY, 'p002')
  const idCodexActive = makeId(start - 1 * DAY, 'p003')
  const idCodexLink = makeId(start - 20 * DAY, 'p004')
  const idHarnessPrune = makeId(start - 12 * DAY, 'p005')
  const idHarnessDeadOld = makeId(start - 15 * DAY, 'p006')
  const idHarnessLive = makeId(start - 40 * DAY, 'p007')
  const idHarnessUndeliveredFresh = makeId(start - 14 * DAY, 'p008')
  const idHarnessUndeliveredOld = makeId(start - 35 * DAY, 'p009')
  const idBusyFolder = makeId(start - 18 * DAY, 'p010')

  // Codex runs/
  addRunDir(runsRootDir, idCodexPrune, start - 10 * DAY, {
    'meta.json': JSON.stringify({ id: idCodexPrune, title: 'old', cwd: 'C:/p', sessionId: 'other', startedAt: start - 10 * DAY }),
    'exit.txt': '0',
    'delivered.txt': String(start - 10 * DAY),
    'last.txt': 'done',
  })
  addRunDir(runsRootDir, idBusyFolder, start - 18 * DAY, {
    'meta.json': JSON.stringify({ id: idBusyFolder, title: 'busy', cwd: 'C:/p', sessionId: 'other', startedAt: start - 18 * DAY }),
    'exit.txt': '0',
    'delivered.txt': String(start - 18 * DAY),
  })
  addRunDir(runsRootDir, idCodexRecent, start - 2 * DAY, {
    'meta.json': JSON.stringify({ id: idCodexRecent, title: 'recent', cwd: 'C:/p', sessionId: 'other', startedAt: start - 2 * DAY }),
    'exit.txt': '0',
    'delivered.txt': String(start - 2 * DAY),
  })
  addRunDir(runsRootDir, idCodexActive, start - 1 * DAY, {
    'meta.json': JSON.stringify({ id: idCodexActive, title: 'mine', cwd: 'C:/p', sessionId: 'sid-prune', startedAt: start - 1 * DAY }),
    'exit.txt': '0',
    'delivered.txt': String(start - 1 * DAY),
  })
  addRunDir(runsRootDir, idCodexLink, start - 20 * DAY, { 'exit.txt': '0', 'delivered.txt': '1' }, { isLink: true })
  addRunDir(runsRootDir, 'keep-custom-notes', start - 40 * DAY, { 'exit.txt': '0', 'delivered.txt': '1' })

  const staleFind = `codex-find-${makeId(start - 2 * HOUR, 'f001')}.json`
  const freshFind = `codex-find-${makeId(start - 10 * 60_000, 'f002')}.json`
  vfs.set(`${runsRootDir}/${staleFind}`, { kind: 'file', text: '{}', mtimeMs: start - 2 * HOUR })
  vfs.set(`${runsRootDir}/${freshFind}`, { kind: 'file', text: '{}', mtimeMs: start - 10 * 60_000 })

  // Harness runs/
  addRunDir(harnessRootDir, idHarnessPrune, start - 12 * DAY, {
    'meta.json': JSON.stringify({ id: idHarnessPrune, harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'old', cwd: 'C:/p', sessionId: 'other', startedAt: start - 12 * DAY }),
    'exit.txt': '0',
    'delivered.txt': String(start - 12 * DAY),
  })
  addRunDir(harnessRootDir, idHarnessDeadOld, start - 15 * DAY, {
    'meta.json': JSON.stringify({ id: idHarnessDeadOld, harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'dead', cwd: 'C:/p', sessionId: 'other', startedAt: start - 15 * DAY }),
    'pid.txt': '9001',
    'delivered.txt': String(start - 15 * DAY),
  })
  addRunDir(harnessRootDir, idHarnessLive, start - 40 * DAY, {
    'meta.json': JSON.stringify({ id: idHarnessLive, harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'live', cwd: 'C:/p', sessionId: 'other', startedAt: start - 40 * DAY }),
    'pid.txt': '9002',
    'delivered.txt': String(start - 40 * DAY),
  })
  addRunDir(harnessRootDir, idHarnessUndeliveredFresh, start - 14 * DAY, {
    'meta.json': JSON.stringify({ id: idHarnessUndeliveredFresh, harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'undeliv', cwd: 'C:/p', sessionId: 'other', startedAt: start - 14 * DAY }),
    'exit.txt': '0',
  })
  addRunDir(harnessRootDir, idHarnessUndeliveredOld, start - 35 * DAY, {
    'meta.json': JSON.stringify({ id: idHarnessUndeliveredOld, harness: 'copilot', name: 'Copilot', color: '#8957E5', parser: 'copilot', title: 'ancient', cwd: 'C:/p', sessionId: 'other', startedAt: start - 35 * DAY }),
    'exit.txt': '0',
  })

  on('session.id', () => ({ value: 'sid-prune' }))
  on('session.cwd', () => ({ value: 'C:/p' }))
  on('session.root', () => ({ value: 'C:/p' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sid-prune' }) as never)
  on('process.spawn', (async function* () {
    yield { stream: 'stdout' as const, text: `${JSON.stringify({ t: 'hello' })}\n` }
    return { value: { exitCode: 0 } }
  }) as never)
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.toast', () => ({ value: undefined }))
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\me' : undefined }))
  on('fs.list', (_$, e) => {
    const dir = norm(e.path ?? '')
    const entries: { name: string; kind: 'file' | 'dir' | 'other'; size: number; mtimeMs: number; isLink: boolean }[] = []
    const prefix = `${dir}/`
    for (const [k, node] of vfs) {
      if (!k.startsWith(prefix)) continue
      const rest = k.slice(prefix.length)
      if (!rest || rest.includes('/')) continue
      entries.push({
        name: rest,
        kind: node.isLink ? 'other' : node.kind,
        size: node.kind === 'file' ? node.text.length : 0,
        mtimeMs: node.kind === 'file' && !node.isLink ? node.mtimeMs : 0,
        isLink: !!node.isLink,
      })
    }
    return { value: entries }
  })
  on('fs.stat', (_$, e) => {
    const p = norm(e.path)
    const node = vfs.get(p)
    if (!node) return { deny: 'ENOENT' }
    return {
      value: {
        kind: node.kind,
        size: node.kind === 'file' ? node.text.length : 0,
        mtimeMs: node.mtimeMs,
        isLink: !!node.isLink,
      },
    }
  })
  on('fs.exists', (_$, e) => ({ value: vfs.has(norm(e.path)) }))
  on('fs.read', (_$, e) => {
    const node = vfs.get(norm(e.path))
    return node && node.kind === 'file' ? { value: node.text } : { deny: 'ENOENT' }
  })
  on('fs.write', (_$, e) => {
    const p = norm(e.path)
    vfs.set(p, { kind: 'file', text: String((e as { text?: string }).text ?? ''), mtimeMs: start })
    return { value: undefined }
  })
  on('fs.remove', (_$, e) => {
    const p = norm(e.path)
    if (p === `${runsRootDir}/${idBusyFolder}/exit.txt`) return { deny: 'EBUSY' }
    const node = vfs.get(p)
    if (!node) return { deny: 'ENOENT' }
    if (node.kind === 'dir') {
      const prefix = `${p}/`
      for (const k of vfs.keys()) {
        if (k.startsWith(prefix)) return { deny: 'ENOTEMPTY' }
      }
    }
    vfs.delete(p)
    return { value: undefined }
  })
  on('process.run', (_$, e) => {
    const argv = (e as { argv?: string[] }).argv ?? []
    if (argv.some(a => a.endsWith('/bin/pid-alive.mjs'))) {
      const pid = argv[2]
      return {
        value: {
          exitCode: 0,
          stdout: JSON.stringify({ alive: pid === '9002' }),
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      }
    }
    if (argv.some(a => a.endsWith('/bin/codex-find.mjs'))) {
      const outFile = norm(argv[2] ?? '')
      vfs.set(outFile, {
        kind: 'file',
        text: JSON.stringify({ candidates: [{ path: 'C:/codex.exe', version: '0.178.0' }] }),
        mtimeMs: start,
      })
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  // First session start triggers background prune and stamps runs-pruned-at in store.
  await $.session.start({ cwd: 'C:/p', surface: 'desktop', isInteractive: true })
  await clock.settle()

  expect(store.get('runs-pruned-at')).toBe(start)

  // Qualifying folders and stale codex-find file are gone (an EBUSY error on one folder does not stop the rest):
  expect(vfs.has(`${runsRootDir}/${idCodexPrune}`)).toBe(false)
  expect(vfs.has(`${runsRootDir}/${staleFind}`)).toBe(false)
  expect(vfs.has(`${harnessRootDir}/${idHarnessPrune}`)).toBe(false)
  expect(vfs.has(`${harnessRootDir}/${idHarnessDeadOld}`)).toBe(false)
  expect(vfs.has(`${harnessRootDir}/${idHarnessUndeliveredOld}`)).toBe(false)

  // Non-qualifying entries stay untouched:
  expect(vfs.has(`${runsRootDir}/${idCodexRecent}`)).toBe(true)
  expect(vfs.has(`${runsRootDir}/${idCodexActive}`)).toBe(true)
  expect(vfs.has(`${runsRootDir}/${idCodexLink}`)).toBe(true)
  expect(vfs.has(`${runsRootDir}/keep-custom-notes`)).toBe(true)
  expect(vfs.has(`${runsRootDir}/${freshFind}`)).toBe(true)
  expect(vfs.has(`${harnessRootDir}/${idHarnessLive}`)).toBe(true)
  expect(vfs.has(`${harnessRootDir}/${idHarnessUndeliveredFresh}`)).toBe(true)

  // Result tools for pruned ids say plainly that they were older than 7 days and cleaned up.
  const cxPruned = await $.tool.call({ tool: 'mcp__agent-deck__codex_result', tool_use_id: 'res-1', id: idCodexPrune })
  expect(cxPruned.result).toBe(`Codex run ${idCodexPrune} was older than 7 days and has been cleaned up.`)
  const hrPruned = await $.tool.call({ tool: 'mcp__agent-deck__agent_result', tool_use_id: 'res-2', id: idHarnessPrune })
  expect(hrPruned.result).toBe(`Run ${idHarnessPrune} was older than 7 days and has been cleaned up.`)
  // Non-pruned id (still on disk) keeps the normal message.
  const hrKept = await $.tool.call({ tool: 'mcp__agent-deck__agent_result', tool_use_id: 'res-3', id: idHarnessUndeliveredFresh })
  expect(hrKept.result).toBe(`No agent_run with id ${idHarnessUndeliveredFresh} in this session.`)

  // findCodex deletes its own temporary codex-find-*.json file once read.
  await refreshHarnessVersions($ as unknown as EngineInterface)
  await clock.settle()
  const leftoverFinds = [...vfs.keys()].filter(k => k.startsWith(`${runsRootDir}/codex-find-`))
  expect(leftoverFinds).toEqual([`${runsRootDir}/${freshFind}`])

  // 24h store gate: a new old folder added 12 hours later is NOT pruned yet on next session start.
  const idLater = makeId(start - 20 * DAY, 'p099')
  addRunDir(runsRootDir, idLater, start - 20 * DAY, { 'exit.txt': '0', 'delivered.txt': '1' })
  await $.session.end({ reason: 'other' } as never)
  await clock.advance(12 * HOUR)
  await $.session.start({ cwd: 'C:/p', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(vfs.has(`${runsRootDir}/${idLater}`)).toBe(true)
  expect(store.get('runs-pruned-at')).toBe(start)

  // After 24h have passed, the next session start prunes it and updates the store timestamp.
  await $.session.end({ reason: 'other' } as never)
  await clock.advance(12 * HOUR)
  await $.session.start({ cwd: 'C:/p', surface: 'desktop', isInteractive: true })
  await clock.settle()
  expect(vfs.has(`${runsRootDir}/${idLater}`)).toBe(false)
  expect(store.get('runs-pruned-at')).toBe(start + 24 * HOUR)
  await $.session.end({ reason: 'other' } as never)
})

// ---------- 0.21.0: agent cards in plain words ----------

test('describeStep says a tool call in plain words', () => {
  const says = (label: string) => {
    const s = describeStep(label)
    return [s.kind, s.past, s.target]
  }
  expect(says('$ rg -n "a|b" hooks; git diff')).toEqual(['command', 'Ran', 'rg -n "a|b" hooks; git diff'])
  expect(says('edit register.tsx, C:\\src\\app\\hooks\\cache.ts')).toEqual(['edit', 'Edited', 'register.tsx, app/hooks/cache.ts'])
  expect(says('write_file C:\\src\\X\\README.md')).toEqual(['edit', 'Wrote', 'src/X/README.md'])
  expect(says('Read C:\\src\\agent-deck\\hooks\\register.tsx')).toEqual(['read', 'Read', 'agent-deck/hooks/register.tsx'])
  expect(says('read read')).toEqual(['read', 'Read', 'a file'])
  expect(says('Grep staleFor|lastEventAt')).toEqual(['search', 'Searched', 'staleFor|lastEventAt'])
  expect(says('WebFetch https://www.example.com/docs/page/?view=9#top')).toEqual(['web', 'Fetched', 'example.com/docs/page'])
  expect(says('search codex exec json')).toEqual(['web', 'Searched', 'codex exec json'])
  expect(says('search https://example.com/a?b=c')).toEqual(['web', 'Fetched', 'example.com/a'])
  expect(says('image_gen.generation')).toEqual(['image', 'Made', 'an image'])
  expect(says('node_repl.js')).toEqual(['command', 'Ran', 'a script'])
  expect(says('mcp__Claude_Browser__navigate http://127.0.0.1:8765/x')).toEqual(['tool', 'Used', 'Claude Browser: navigate · 127.0.0.1:8765/x'])
  expect(says('codex_apps.github.create_pull_request')).toEqual(['tool', 'Used', 'github: create pull request'])
  expect(says('manage_task')).toEqual(['tool', 'Used', 'manage task'])
  expect(says('Fusion solver · gpt-6-luna')).toEqual(['note', 'Fusion', 'solver · gpt-6-luna'])
  for (const quiet of ['update_steps', 'TodoWrite', 'mcp__ccd_turn__update_plan', 'SubagentHandback', 'wait for cell 5', 'ToolSearch select:Monitor']) {
    expect(describeStep(quiet).kind).toBe('quiet')
  }
  // Names alone, as a Claude call shows before its input is known.
  expect([describeStep('Bash').now, describeStep('Bash').target]).toEqual(['Running', 'a command'])
  expect(describeStep('').target).toBe('a tool')
})

test('describeStep reads the command or patch inside a Codex script cell', () => {
  const target = (label: string) => describeStep(label).target
  expect(target('exec const r=await Promise.allSettled([tools.exec_command({cmd:"Get-Content C:\\\\src\\\\app\\\\bin\\\\watch.mjs')).toBe('Get-Content app/bin/watch.mjs')
  expect(target(`exec text(await tools.exec_command({cmd:'git status --short',workdir:"x"}))`)).toBe('git status --short')
  const patch = describeStep('exec text(await tools.apply_patch("*** Begin Patch\\n*** Update File: hooks/cache.ts\\n+ok\\n…')
  expect([patch.past, patch.target]).toEqual(['Edited', 'hooks/cache.ts'])
  expect(target("exec await eval(load('r'))(`Show-NumberedLines $api 4655 4698")).toBe('a script')
  expect(describeStep('exec await tools.update_plan({')).toEqual(describeStep('update_plan'))
})

test('plainCommand drops the setup in front of a command and shortens its paths', () => {
  expect(plainCommand('cd C:/src/agent-deck && git status --short')).toBe('git status --short')
  expect(plainCommand(`"C:\\pwsh.exe" -NoProfile -Command 'Set-Location "C:\\my dir"; npm test'`)).toBe('npm test')
  expect(plainCommand(`$ErrorActionPreference='Stop'; $api='.claude-plugin\\types' function Show($p){ if($p){ $p } } Show $api 1 9`)).toBe('Show $api 1 9')
  expect(plainCommand('FOO=1 BAR="a b" node x.mjs')).toBe('node x.mjs')
  expect(plainCommand('grep -n x "/c/Users/me/some app/src/deep/file one.ts" /home/me/repo/lib/b.ts')).toBe('grep -n x "src/deep/file one.ts" repo/lib/b.ts')
  expect(plainCommand('curl https://example.com/a/b/c/d')).toBe('curl https://example.com/a/b/c/d')
  // Nothing but setup, or a value that is itself the work, stays.
  expect(plainCommand('cd hooks')).toBe('cd hooks')
  expect(plainCommand('$x = Get-Content a.txt | Select-Object -First 1')).toBe('$x = Get-Content a.txt | Select-Object -First 1')
  expect([shortPath('hooks/register.tsx'), shortPath('C:\\a\\b\\c\\d.ts'), shortPath('src/a/b.ts')]).toEqual(['hooks/register.tsx', 'b/c/d.ts', 'src/a/b.ts'])
})

test('a card counts every step once, past the 30 it keeps, whatever its label and status do', () => {
  const card = sampleCard({ provider: 'claude' })
  for (let i = 0; i < 40; i++) {
    recordStep(card, { id: `b${i}`, label: 'Bash', status: 'running' })
    recordStep(card, { id: `b${i}`, label: `Bash echo ${i}`, status: 'running' })
    recordStep(card, { id: `b${i}`, status: i === 3 ? 'error' : 'done' })
    recordStep(card, { id: `b${i}`, status: 'done' })
  }
  recordStep(card, { id: 'e', label: 'Edit a.ts', status: 'done' })
  recordStep(card, { id: 'p', label: 'TodoWrite', status: 'done' })
  recordStep(card, { id: 'unknown', status: 'done' })
  expect(card.activity.length).toBe(30)
  expect(card.counts).toEqual({ command: 40, edit: 1, failed: 1 })
  expect(cardTally(card)).toEqual({ parts: ['40 commands', '1 edit'], failed: 1, isPartial: false })
})

test('a Codex script cell steps back once the steps inside it show, and counts on its own otherwise', () => {
  const card = newCodexCard('codex-x', 'x', 0)
  recordStep(card, { id: 'call_1', label: 'exec const r=await tools.exec_command({cmd:"rg x"})', status: 'running' })
  expect(card.counts).toEqual({ command: 1 })
  recordStep(card, { id: 'exec-1', label: '$ rg x', status: 'running' })
  recordStep(card, { id: 'exec-2', label: '$ rg y', status: 'running' })
  expect(card.counts).toEqual({ command: 2 })
  expect(currentStep(card)).toMatchObject({ target: 'rg y', others: 1 })
  for (const id of ['exec-1', 'exec-2', 'call_1']) recordStep(card, { id, status: 'done' })
  recordStep(card, { id: 'call_2', label: 'exec store("a",1)', status: 'running' })
  recordStep(card, { id: 'call_2', status: 'done' })
  expect(card.counts?.command).toBe(3)
  expect(recentSteps(card, 9).map(s => s.target)).toEqual(['rg x', 'rg y', 'a script'])
})

test('a card saved without totals starts them from its steps, or says it knows only the last ones', () => {
  const few = sampleCard({ activity: [{ id: 'a', label: 'Read a.ts', status: 'done' }, { id: 'b', label: 'Bash x', status: 'error' }] })
  expect(cardTally(few)).toEqual({ parts: ['1 command', '1 file read'], failed: 1, isPartial: false })
  recordStep(few, { id: 'c', label: 'Read b.ts', status: 'done' })
  expect(few.counts).toEqual({ command: 1, read: 2, failed: 1 })
  const full = sampleCard({ activity: Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, label: 'Read a.ts', status: 'done' as const })) })
  recordStep(full, { id: 'new', label: 'Read z.ts', status: 'done' })
  expect(full.counts).toBeUndefined()
  expect(cardTally(full)).toMatchObject({ parts: ['30 file reads'], isPartial: true })
  // A replayed rollout line is not counted a second time.
  const replayed = sampleCard({ counts: { command: 50 } })
  recordStep(replayed, { id: 'old', label: '$ ls', status: 'done' }, true)
  expect(replayed.counts).toEqual({ command: 50 })
})

test('recentSteps joins repeats, leaves out housekeeping, and currentStep prefers work to waiting', () => {
  const activity = [
    { id: '1', label: 'edit a.ts', status: 'done' as const },
    { id: '2', label: 'edit a.ts', status: 'done' as const },
    { id: '3', label: 'update_plan', status: 'done' as const },
    { id: '4', label: '$ npm test', status: 'running' as const },
    { id: '5', label: 'wait for cell 2', status: 'running' as const },
  ]
  expect(recentSteps({ activity, status: 'running' }, 4).map(s => [s.past, s.target, s.times])).toEqual([['Edited', 'a.ts', 2]])
  expect(currentStep({ activity })).toMatchObject({ now: 'Running', target: 'npm test', others: 0 })
  expect(currentStep({ activity: activity.slice(4) })).toMatchObject({ now: 'Waiting', target: 'for a running command' })
  // A finished card still lists the step it was cut off in.
  expect(recentSteps({ activity, status: 'aborted' }, 4).at(-1)).toMatchObject({ status: 'running', target: 'npm test' })
})

test('the latest message is kept by itself: deltas join, steps end it, plain-text lines add up', () => {
  const card = sampleCard({ provider: 'harness' })
  applyHarnessEvent(card, { kind: 'text', text: 'First ', isDelta: true })
  applyHarnessEvent(card, { kind: 'text', text: 'message.', isDelta: true })
  expect([card.lastMessage, card.isMessageOpen]).toEqual(['First message.', true])
  applyHarnessEvent(card, { kind: 'act', id: 'a', label: 'Read x', status: 'running' })
  expect(card.isMessageOpen).toBe(false)
  applyHarnessEvent(card, { kind: 'text', text: 'Second.', isDelta: true })
  expect(card.lastMessage).toBe('Second.')
  applyHarnessEvent(card, { kind: 'text', text: 'Whole message' })
  expect([card.lastMessage, card.isMessageOpen]).toEqual(['Whole message', false])
  applyHarnessEvent(card, { kind: 'final', text: 'The report' })
  expect(messageOf({ ...card, status: 'done' })).toEqual({ text: 'The report', isTail: false })
  const plain = sampleCard({ provider: 'harness' })
  for (const text of ['one', 'two']) applyHarnessEvent(plain, { kind: 'text', text, isLine: true })
  expect(plain.lastMessage).toBe('one\ntwo\n')
  // An old card has only its output, reasoning included.
  expect(messageOf(sampleCard({ output: '∴ hm\nHello\nthere\n' }))).toEqual({ text: 'Hello\nthere', isTail: true })
})

test('latestThought, outputParts and stripMarkdown read an output', () => {
  expect(latestThought('Said this.\n∴ **Planning the split**\n∴ \n')).toBe('Planning the split')
  expect(latestThought('∴ old thought\nSaid this since.\n')).toBe('')
  expect(outputParts('Hi\n∴ a\n∴ b\nBye\n')).toEqual([
    { isThought: false, text: 'Hi' },
    { isThought: true, text: 'a\nb' },
    { isThought: false, text: 'Bye' },
  ])
  expect(stripMarkdown('- **Fixed** `a.ts` and [the docs](https://x.y) in *one* go')).toBe('Fixed a.ts and the docs in one go')
  expect(stripMarkdown('snake_case_name and 2 * 3 * 4')).toBe('snake_case_name and 2 * 3 * 4')
})

test('clipMessage caps rows from either end and closes a code block it cuts', () => {
  const lines = Array.from({ length: 10 }, (_, i) => `l${i + 1}`).join('\n')
  expect(clipMessage(lines, 3, 40)).toEqual({ text: 'l1\nl2\nl3', isCut: true })
  expect(clipMessage(lines, 3, 40, true)).toEqual({ text: 'l8\nl9\nl10', isCut: true })
  expect(clipMessage(lines, 10, 40)).toEqual({ text: lines, isCut: false })
  expect(clipMessage('```\na\nb\nc\n```', 2, 40).text.split('```').length).toBe(3)
  const long = clipMessage(`${'word '.repeat(60)}**bold ${'x '.repeat(60)}**`, 2, 160)
  expect(long.isCut).toBe(true)
  expect(long.text.endsWith(' …')).toBe(true)
  expect(long.text).not.toContain('**')
})

test('cardMarkdown makes headings bold lines, drops a "Summary" at the top, and leaves code alone', () => {
  expect(cardMarkdown('## Summary\n\nDone.\n## Next steps\nShip it')).toBe('Done.\n\n**Next steps**\n\nShip it')
  expect(cardMarkdown('```\n# not a heading\n```')).toBe('```\n# not a heading\n```')
  expect(cardMarkdown('one\ntwo', true)).toBe('one  \ntwo')
})

test('cardOutcome is the error, or the first sentence that says something, or the tally', () => {
  expect(firstSentence('## Summary\n\n**Verdict:**\n\n- Fixed the `parser` crash. It was a race.')).toBe('Fixed the parser crash')
  expect(firstSentence('Done. The tests pass now. More.')).toBe('Done. The tests pass now')
  expect(firstSentence('```\ncode\n```\n| a | b |\n\nAll good here now')).toBe('All good here now')
  expect(firstSentence('## Only a heading')).toBe('Only a heading')
  expect(cardOutcome(sampleCard({ status: 'error', error: '\nmodel not found\nstack', lastMessage: 'x' }))).toBe('model not found')
  expect(cardOutcome(sampleCard({ status: 'done', lastMessage: 'Fixed it for good. Bye.' }))).toBe('Fixed it for good')
  expect(cardOutcome(sampleCard({ status: 'done', output: 'I will look around first.\n\nNo files were changed.\n' }))).toBe('No files were changed')
  expect(cardOutcome(sampleCard({ status: 'done', output: '', counts: { read: 2 } }))).toBe('2 file reads')
})

test('saved cards keep their totals and message, and shed the message before the card', () => {
  const card = sampleCard({ id: 'big', status: 'done', counts: { command: 90 }, lastMessage: 'm'.repeat(9000), output: 'o'.repeat(5000) })
  const saved = planCardsSave({}, 'sid', [card], 1000).entry!.cards[0]!
  expect([saved.counts, saved.lastMessage?.length]).toEqual([{ command: 90 }, 4000])
  const tight = planCardsSave({}, 'sid', [card, sampleCard({ id: 'run', status: 'running' })], 1000, { maxBytes: 1500 }).entry!.cards
  expect(tight.map(c => c.id)).toEqual(['big', 'run'])
  expect(tight[0]!.lastMessage?.length).toBe(200)
})

type CardMount = { surface?: 'desktop' | 'terminal' | 'mobile' | 'vscode'; cols?: number }

/** Draws the pane from these cards and atoms, straight from its state; call the result once per mount. */
const cardPane = ($: TestEngine, on: TestOn, now: number, atoms: Record<string, unknown>) => {
  mock.clock(on, { now })
  on('state.get', (_$, e, next) => (e.key in atoms ? ({ value: { value: atoms[e.key], version: 1 } } as never) : next(e)))
  return ({ surface = 'desktop', cols = 80 }: CardMount = {}) =>
    $.ui.mount({
      plugin: 'agent-deck',
      surface,
      component: 'Pane',
      requestId: 'agent-deck',
      props: { title: 'Agents', isFocused: false, bodyColumns: cols, placement: 'dock' } as never,
    })
}

test('a running card says who, what it is on now and what it has done, without raw labels', async ($, on) => {
  const card = sampleCard({ id: 'cx', provider: 'codex', title: 'Fix the parser', model: 'gpt-6.1-sol', effort: 'high', status: 'running', startedAt: 0, lastEventAt: 99_000, runId: 'r-1', binary: 'codex-cli 1.2.3 · C:/codex.exe' })
  recordStep(card, { id: '1', label: '$ npm test', status: 'error' })
  recordStep(card, { id: '2', label: 'edit parser.ts', status: 'done' })
  recordStep(card, { id: '3', label: 'exec await tools.exec_command({cmd:"rg x"})', status: 'running' })
  recordStep(card, { id: '4', label: '$ rg x hooks', status: 'running' })
  card.output = '∴ I should look first\nLooking at the parser.\n'
  card.lastMessage = 'Looking at the parser.'
  const mount = cardPane($, on, 100_000, { agents: [card] })
  for (const surface of ['desktop', 'terminal', 'mobile', 'vscode'] as const) {
    const ui = await mount({ surface, cols: surface === 'terminal' ? 40 : 80 })
    for (const text of [/^Fix the parser$/, /^Codex · gpt-6\.1-sol · high effort$/, /^Now$/, /^Running$/, /^rg x hooks$/, /^Done so far · 2\scommands · 1\sedit · 1 failed$/, /^Edited$/, /^parser\.ts$/, /^✗$/, /^Latest message$/]) {
      expect(await ui.find({ type: 'Text', text })).toBeDefined()
    }
    expect((await ui.findAll({ type: 'Markdown' })).map(m => m.text)).toEqual(['Looking at the parser.'])
    // No reasoning, script cell, path or id until asked for.
    for (const text of [/∴|I should look/, /exec_command/, /codex\.exe/, /r-1/, /◆/]) expect(await ui.find({ type: 'Text', text })).toBeUndefined()
    await ui.unmount()
  }
})

test('Now: thinking with its latest thought, writing, starting, and a Codex run that may be stuck', async ($, on) => {
  const base = { status: 'running' as const, startedAt: 0, provider: 'claude' as const, output: '' }
  const mount = cardPane($, on, 200_000, {
    agents: [
      sampleCard({ ...base, id: 'a', title: 'A', isThinking: true, output: 'Hi\n∴ **Weighing the options**\n' }),
      sampleCard({ ...base, id: 'b', title: 'B', isMessageOpen: true, lastMessage: 'So far', output: 'So far' }),
      sampleCard({ ...base, id: 'c', title: 'C' }),
      sampleCard({ ...base, id: 'd', title: 'D', provider: 'codex', lastEventAt: 1000, activity: [{ id: 's', label: '$ blender x', status: 'running' }] }),
      sampleCard({ ...base, id: 'e', title: 'E', provider: 'strata', activity: [{ id: 'state', label: 'reading the prompt', status: 'running' }], isThinking: true }),
    ],
  })
  const ui = await mount()
  for (const text of [/^Thinking…\s+Weighing the options$/, /^Writing its answer$/, /^Starting…$/, /^Nothing new from Codex for 3m19s\. It may be stuck on this step\.$/, /^Reading the prompt$/]) {
    expect(await ui.find({ type: 'Text', text })).toBeDefined()
  }
  await ui.unmount()
})

test('finished cards fold to a title and how it turned out; Details shows usage by model and ids', async ($, on) => {
  const tokens = { input: 10, output: 5, cacheRead: 30, cacheWrite: 0, reasoning: 0 }
  const atoms: Record<string, unknown> = {
    expanded: [],
    detailsOpen: [],
    agents: [
      sampleCard({ id: 'ok', provider: 'harness', providerName: 'Copilot', title: 'Review claims', model: 'gpt-6-luna', status: 'done', endedAt: 5000, runId: 'run-9', sessionRef: 'sess-9', aiCredits: 2.5, aiCreditsStatus: 'partial', tokens, modelUsage: { 'gpt-6-luna': { tokens, aiCreditsStatus: 'partial' } }, lastMessage: '## Summary\n\nFound **one** race in the claims. Details follow.' }),
      sampleCard({ id: 'bad', provider: 'codex', title: 'Smoke test', model: 'gpt-6.1-sol', status: 'error', endedAt: 5000, error: 'model not found' }),
      sampleCard({ id: 'cut', provider: 'claude', title: 'Explore · Scan docs', model: 'claude-haiku-5-5', status: 'aborted', endedAt: 5000 }),
    ],
  }
  const mount = cardPane($, on, 10_000, atoms)
  const ui = await mount()
  expect(await ui.find({ type: 'Text', text: /^Copilot · gpt-6-luna · Found one race in the claims$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Failed · Codex · gpt-6\.1-sol · model not found$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Stopped · Claude · Haiku 5\.5/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /AI credits/ })).toBeUndefined()
  await ui.unmount()

  atoms.expanded = ['ok']
  const open = await mount()
  expect(await open.find({ type: 'Text', text: /^Result$/ })).toBeDefined()
  expect(await open.find({ type: 'Text', text: /^40 tokens in · 5 out · 75% cached · 2\.5 AI credits \(subtotal\)$/ })).toBeDefined()
  expect((await open.find({ key: 'det-ok' }))?.text).toBe('Details')
  expect(await open.find({ type: 'Text', text: /sess-9/ })).toBeUndefined()
  await open.unmount()

  // In a narrow pane the model gives its room to the outcome.
  atoms.detailsOpen = ['ok']
  const narrow = await mount({ cols: 40 })
  expect(await narrow.find({ type: 'Text', text: /^Failed · Codex · model not found$/ })).toBeDefined()
  expect((await narrow.find({ key: 'det-ok' }))?.text).toBe('Hide details')
  for (const text of [/^run-9$/, /^sess-9$/, /^gpt-6-luna: in 40 out 5 · credits not reported$/]) {
    expect(await narrow.find({ type: 'Text', text })).toBeDefined()
  }
  await narrow.unmount()
})

test("a subagent's handed-in report is its result, and Show all adds what it wrote before", async ($, on) => {
  const clock = mock.clock(on, { now: 1000 })
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'agent-hand' }))
  on('tool.call', () => ({ result: 'ok' }) as never)
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* () {
    yield { kind: 'text', text: 'Looking around.', index: 0 } as never
    yield { kind: 'tool', id: 'tu-1', name: 'SubagentHandback', index: 1 } as never
    return { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'tool_use' } as never
  } as never)
  await $.agent.spawn({
    tool_use_id: 't', prompt: 'x', description: 'Find the callers', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  for await (const _ of $.turn.step({ turnId: 't', index: 0, agentId: 'agent-hand', model: 'claude-haiku-5-5', messageCount: 1 })) {
    // consume stream
  }
  await $.tool.call({ agentId: 'agent-hand', tool: 'SubagentHandback', tool_use_id: 'tu-1', message: 'Three callers, all in hooks/.' } as never)
  await $.turn.complete({ agentId: 'agent-hand', answer: '', reason: 'end_turn', durationMs: 1, isAborted: false } as never)
  await clock.advance(300)
  const ui = await mountPane($, 80)
  expect(await ui.find({ type: 'Text', text: /^Claude · Haiku 5\.5 · Three callers, all in hooks\/$/ })).toBeDefined()
  await ui.press({ key: 't-agent-hand' } as never)
  await ui.redraw()
  expect((await ui.findAll({ type: 'Markdown' })).map(m => m.text)).toEqual(['Three callers, all in hooks/.'])
  await ui.press({ key: 'out-agent-hand' } as never)
  await ui.redraw()
  expect((await ui.find({ type: 'Markdown' }))?.text).toMatch(/Looking around\.\s+Three callers/)
  await ui.unmount()
})

test('reconcileCardsIndex finds saved cards the index misses and drops entries whose cards are gone', () => {
  const index = { a: { savedAt: 1, bytes: 10 }, gone: { savedAt: 1, bytes: 10 } }
  expect(reconcileCardsIndex(index, ['harnesses', 'cards-index', 'cards:a', 'cards:lost', 'cards:me'], 'me')).toEqual({
    index: { a: { savedAt: 1, bytes: 10 } },
    unlisted: ['lost'],
    hasOwn: true,
  })
  expect(cardsIndexEntryOf({ savedAt: 5, cards: [] })).toEqual({ savedAt: 5, bytes: 24 })
  expect(cardsIndexEntryOf('broken').savedAt).toBe(0)
})

test('a store filled by cards the index lost is brought back under the limit, and the save succeeds', async ($, on) => {
  const now = 50 * 86_400_000
  mock.clock(on, { now })
  const big = (sid: string, savedAt: number) => [`cards:${sid}`, { savedAt, cards: Array.from({ length: 40 }, (_, i) => sampleCard({ id: `${sid}-${i}`, output: 'a'.repeat(15_000) })) }] as const
  const store = new Map<string, unknown>([
    ['harnesses', []], ['codex-enabled', false], ['cards-index', {}],
    ...Array.from({ length: 7 }, (_, i) => big(`lost-${i}`, now - (7 - i) * 60_000)),
    big('expired', now - CARD_TTL_MS - 1),
    ['cards:sid-full', { savedAt: now - 1000, cards: [sampleCard({ id: 'mine' })] }],
  ])
  const size = () => JSON.stringify(Object.fromEntries(store)).length
  expect(size()).toBeGreaterThan(4_194_304)
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('store.get', (_$, e) => ({ value: store.get(e.key) }))
  on('store.set', (_$, e) => {
    const next = JSON.stringify({ ...Object.fromEntries(store), [e.key]: e.value }).length
    if (next > 4_194_304) return { deny: `the store would be ${next} characters, over the 4194304 limit` }
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_$, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  const logs: string[] = []
  on('ui.log', (_$, e) => {
    logs.push(String((e as { text?: string }).text ?? e))
    return { value: undefined } as never
  })
  on('ui.open', () => ({ value: undefined }) as never)
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  quietSession(on, 'sid-full')

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })

  expect(size()).toBeLessThan(1_600_000)
  expect(store.has('cards:expired')).toBe(false)
  expect(store.has('cards:lost-0')).toBe(false)
  // The newest other sessions stay, and are listed again.
  expect(store.has('cards:lost-6')).toBe(true)
  expect(Object.keys(store.get('cards-index') as object).sort()).toEqual([...store.keys()].filter(k => k.startsWith('cards:')).map(k => k.slice(6)).sort())
  expect((store.get('cards:sid-full') as { cards: AgentCard[] }).cards.map(c => c.id)).toEqual(['mine'])
  expect(logs.filter(l => /could not save/.test(l))).toEqual([])
})

test('a store another session holds is tried again without a warning, unless it keeps failing', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  let isHeld = true
  let saves = 0
  on('store.keys', () => ({ value: [] }))
  on('store.get', (_$, e) => ({ value: e.key === 'harnesses' ? [] : e.key === 'codex-enabled' ? false : undefined }))
  on('store.set', (_$, e) => {
    if (!e.key.startsWith('cards:')) return { value: undefined }
    saves++
    return isHeld ? { deny: 'Lock file is already being held' } : { value: undefined }
  })
  on('store.delete', () => ({ value: undefined }))
  const logs: string[] = []
  on('ui.log', (_$, e) => {
    logs.push(String((e as { text?: string }).text ?? e))
    return { value: undefined } as never
  })
  on('ui.open', () => ({ value: undefined }) as never)
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a-lock' }))
  quietSession(on, 'sid-lock')
  const warnings = () => logs.filter(l => /could not save/.test(l)).length

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({
    tool_use_id: 'tu-lock', prompt: 'p', description: 'd', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  await clock.advance(300)
  expect(saves).toBe(1)
  expect(warnings()).toBe(0)
  await clock.advance(10_000)
  expect(saves).toBe(2)
  for (let i = 0; i < 5; i++) await clock.advance(10_000)
  expect(warnings()).toBe(1)
  // Five tries, then it waits for the next change instead of trying for ever.
  expect(saves).toBe(5)
  await clock.advance(60_000)
  expect(saves).toBe(5)
})

test("this session's cards the index lost are deleted once its last card goes, and session.end waits for a save under way", async ($, on) => {
  const now = 70 * 86_400_000
  const clock = mock.clock(on, { now })
  const theirs = sampleCard({ id: 'codex-th-gone', provider: 'codex', isExternal: true, threadId: 'th-gone', status: 'done' })
  const store = new Map<string, unknown>([
    ['harnesses', []], ['codex-enabled', true], ['cards-index', {}],
    ['cards:sid-lost', { savedAt: now - 1000, cards: [theirs] }],
  ])
  let gate: Promise<void> | undefined
  let hasLostIndex = false
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('store.get', (_$, e) => ({ value: e.key === 'cards-index' && hasLostIndex ? {} : store.get(e.key) }))
  on('store.set', async (_$, e) => {
    if (gate && e.key.startsWith('cards:')) await gate
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_$, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  on('session.id', () => ({ value: 'sid-lost' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.root', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sid-lost' }) as never)
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    hasLostIndex = true
    yield { stream: 'stdout', text: JSON.stringify({ t: 'other', thread: 'th-gone' }) + '\n' } as never
    return { value: { exitCode: 0 } } as never
  })
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a-last' }))
  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.advance(300)
  expect(store.has('cards:sid-lost')).toBe(false)

  let open = () => {}
  gate = new Promise<void>(r => (open = r))
  const spawned = $.agent.spawn({
    tool_use_id: 'tu-last', prompt: 'p', description: 'd', subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-sonnet-5-5', background: true, fork: false,
  })
  await clock.advance(300)
  let hasEnded = false
  const ended = $.session.end({ reason: 'exit' } as never).then(() => (hasEnded = true))
  await clock.settle()
  expect(hasEnded).toBe(false)
  open()
  await ended
  await spawned
  expect((store.get('cards:sid-lost') as { cards: AgentCard[] }).cards.map(c => c.id)).toEqual(['a-last'])
})

test('drawing settings reads nothing that changes while agents work, so an open dropdown stays open', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  mock.store(on, { harnesses: [], 'codex-enabled': false })
  const reads = new Set<string>()
  const seeded: Record<string, unknown> = { harnessView: { mode: 'list' }, settingsInline: true }
  on('state.get', (_$, e, next) => {
    reads.add(e.key)
    return e.key in seeded ? ({ value: { value: seeded[e.key], version: 1 } } as never) : next(e)
  })
  for (const requestId of ['agent-deck-settings', 'agent-deck']) {
    for (const section of ['harnesses', 'routing', 'meters']) {
      seeded.settingsSection = section
      reads.clear()
      const ui = await $.ui.mount({
        plugin: 'agent-deck', surface: 'desktop', component: 'Pane', requestId, viewport: { columns: 80, rows: 40 },
        props: { title: 'Agent Deck', isFocused: false, bodyColumns: 80, placement: 'docked' },
      } as never)
      expect(reads.has('settingsSection')).toBe(true)
      expect(['agents', 'limits', 'tick', 'cache'].filter(k => reads.has(k))).toEqual([])
      await ui.unmount()
    }
  }
})

test("cards saved from another session's runs leave the deck and the store; this session's and terminal ones stay", async ($, on) => {
  const now = 60 * 86_400_000
  const clock = mock.clock(on, { now })
  const ext = (thread: string) => sampleCard({ id: `codex-${thread}`, provider: 'codex', isExternal: true, threadId: thread, title: thread, status: 'done', startedAt: now - 10_000, endedAt: now - 5_000 })
  const store = memStore(on, {
    harnesses: [],
    'codex-enabled': true,
    'cards:sid-own': { savedAt: now - 5_000, cards: [ext('th-theirs'), ext('th-terminal'), sampleCard({ id: 'codex-run-r1', provider: 'codex', runId: 'r1', threadId: 'th-mine', status: 'done' })] },
  })
  on('session.id', () => ({ value: 'sid-own' }))
  on('session.cwd', () => ({ value: 'project' }))
  on('session.model', () => ({ value: 'claude-sonnet-5-5' }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }) as never)
  on('fs.list', () => ({ value: [] }))
  on('session.root', () => ({ value: 'project' }))
  on('ui.open', () => ({ value: undefined }) as never)
  on('env.get', (_$, e) => ({ value: e.name === 'USERPROFILE' ? 'test-home' : undefined }))
  on('fs.read', () => ({ deny: 'not found' }))
  on('fs.write', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    const events = ['th-theirs', 'th-mine', 'th-unknown'].map(thread => ({ t: 'other', thread }))
    yield { stream: 'stdout', text: events.map(e => JSON.stringify(e)).join('\n') + '\n' } as never
    return { value: { exitCode: 0 } } as never
  })

  await $.session.start({ cwd: 'project', surface: 'desktop', isInteractive: true })
  await clock.advance(300)

  expect((store.get('cards:sid-own') as { cards: AgentCard[] }).cards.map(c => c.id).sort()).toEqual(['codex-run-r1', 'codex-th-terminal'])
})
