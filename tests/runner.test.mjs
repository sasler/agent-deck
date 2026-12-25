import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { liveLimitsOf, newestLimits } from '../bin/codex-limits.mjs'
import { npmPackageFromPath, parseCliVersion } from '../bin/cli-versions.mjs'
import { launchEnv } from '../bin/launch.mjs'

const runner = fileURLToPath(new URL('../bin/run.mjs', import.meta.url))
const modelLister = fileURLToPath(new URL('../bin/models.mjs', import.meta.url))
const watcher = fileURLToPath(new URL('../bin/watch.mjs', import.meta.url))
const codexLimitsScript = fileURLToPath(new URL('../bin/codex-limits.mjs', import.meta.url))
const cliVersionsScript = fileURLToPath(new URL('../bin/cli-versions.mjs', import.meta.url))
const codexFindScript = fileURLToPath(new URL('../bin/codex-find.mjs', import.meta.url))
const cliUpdateScript = fileURLToPath(new URL('../bin/cli-update.mjs', import.meta.url))
const pluginVersion = JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8')).version
const fixture = `
import fs from 'node:fs'
if (process.env.COPILOT_PROVIDER_API_KEY !== 'fixture-key' || process.env.COPILOT_PROVIDER_API_KEY_COMMAND) {
  process.stderr.write('provider environment was not isolated\\n')
  process.exit(19)
}
const flag = process.argv[4]
const file = flag.startsWith('--usage-output-file=') ? flag.slice('--usage-output-file='.length) : process.argv[5]
const mode = process.env.AGENT_DECK_FIXTURE_MODE
if (mode !== 'missing' && mode !== 'stale' && mode !== 'failed-stale') {
  const usage = mode === 'malformed' ? '{not JSON fixture-key' : mode === 'unexpected' ? '{}' : JSON.stringify({
    modelMetrics: { 'fixture-model': { totalNanoAiu: 250000000, usage: { inputTokens: 11, outputTokens: 3 } } },
    totalNanoAiu: 250000000,
    aiCreditsStatus: 'complete',
  })
  fs.writeFileSync(file, usage)
}
process.stdout.write('{"type":"result","exitCode":0}\\n')
if (mode === 'failed' || mode === 'failed-stale') process.exitCode = 7
`

const setup = (t, mode, options = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'run')
  const cwd = path.join(root, 'project')
  const cli = path.join(root, 'fixture.mjs')
  fs.mkdirSync(dir)
  fs.mkdirSync(cwd)
  fs.writeFileSync(cli, fixture)
  const usageFile = 'relative-usage.json'
  if (options.preExisting) fs.writeFileSync(path.join(cwd, usageFile), JSON.stringify({
    modelMetrics: { 'old-model': { totalNanoAiu: 9000000000, usage: { inputTokens: 100 } } },
    totalNanoAiu: 9000000000,
    aiCreditsStatus: 'complete',
  }))
  const usageFlag = options.equals ? `--usage-output-file=${usageFile}` : '--usage-output-file'
  const argv = [process.execPath, cli, '-p', '--usage-output-file=not-a-flag', usageFlag]
  if (!options.equals) argv.push(usageFile)
  fs.writeFileSync(path.join(dir, 'spec.json'), options.specText ?? JSON.stringify({
    argv,
    cwd,
    parser: 'copilot',
    usageFile: options.noUsageFile ? undefined : usageFile,
    isolateProvider: true,
  }))
  const envFile = path.join(dir, 'env.json')
  if (options.envDirectory) fs.mkdirSync(envFile)
  else fs.writeFileSync(envFile, options.envText ?? JSON.stringify({
    COPILOT_PROVIDER_API_KEY: 'fixture-key',
    AGENT_DECK_FIXTURE_MODE: mode,
  }))
  const result = spawnSync(process.execPath, [runner, dir], {
    cwd: root,
    encoding: 'utf8',
    timeout: 10_000,
    env: { ...process.env, AGENT_DECK_DETACHED: '1', COPILOT_PROVIDER_API_KEY_COMMAND: 'must-not-be-inherited' },
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const stderr = fs.readFileSync(path.join(dir, 'stderr.log'), 'utf8')
  const output = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8')
  return {
    cwd,
    envFile,
    stderr,
    output,
    events: output.split('\n').filter(Boolean).map(line => JSON.parse(line)),
    exit: fs.readFileSync(path.join(dir, 'exit.txt'), 'utf8'),
  }
}

test('only an explicitly configured provider replaces inherited Copilot provider settings', () => {
  const key = 'COPILOT_PROVIDER_AGENT_DECK_TEST'
  const original = process.env[key]
  process.env[key] = 'inherited'
  try {
    assert.equal(launchEnv({})[key], 'inherited')
    assert.equal(launchEnv({}, true)[key], undefined)
    assert.equal(launchEnv({ [key]: 'configured' }, true)[key], 'configured')
  } finally {
    if (original === undefined) delete process.env[key]
    else process.env[key] = original
  }
})

for (const equals of [false, true]) {
  test(`Copilot runner reads a relative usage file with ${equals ? 'equals' : 'separate'} flag syntax`, t => {
    const run = setup(t, 'valid', { equals })
    assert.equal(run.exit, '0')
    assert.equal(fs.existsSync(run.envFile), false)
    assert.equal(fs.existsSync(path.join(run.cwd, 'relative-usage.json')), true)
    assert.equal(run.output.includes('fixture-key'), false)
    assert.equal(run.stderr.includes('fixture-key'), false)
    assert.deepEqual(run.events.at(-1), {
      type: 'session.usage_checkpoint',
      data: {
        accountingSnapshot: {
          modelMetrics: { 'fixture-model': { totalNanoAiu: 250000000, usage: { inputTokens: 11, outputTokens: 3 } } },
          totalNanoAiu: 250000000,
          aiCreditsStatus: 'complete',
        },
      },
    })
  })
}

test('Copilot runner preserves final usage even when the CLI fails', t => {
  const run = setup(t, 'failed')
  assert.equal(run.exit, '7')
  assert.equal(run.events.at(-1).type, 'session.usage_checkpoint')
  assert.equal(run.events.at(-1).data.accountingSnapshot.totalNanoAiu, 250000000)
})

for (const mode of ['missing', 'malformed', 'unexpected']) {
  test(`Copilot runner reports a ${mode} usage file`, t => {
    const run = setup(t, mode)
    assert.equal(run.exit, '0')
    assert.equal(run.events.at(-1).type, 'agent-deck.usage_error')
    assert.ok(run.events.at(-1).data.message)
    assert.equal(run.output.includes('fixture-key'), false)
  })
}

test('Copilot runner reports a missing usage-file setting', t => {
  const run = setup(t, 'valid', { noUsageFile: true })
  assert.equal(run.events.at(-1).data.message, 'no usage output file was configured')
})

for (const mode of ['stale', 'failed-stale']) {
  test(`Copilot runner does not attribute an unchanged usage file to a ${mode} run`, t => {
    const run = setup(t, mode, { preExisting: true })
    assert.equal(run.exit, mode === 'stale' ? '0' : '7')
    assert.equal(run.events.at(-1).type, 'agent-deck.usage_error')
    assert.match(run.events.at(-1).data.message, /not updated/)
  })
}

test('runner deletes malformed credentials and refuses to start without leaking their content', t => {
  const run = setup(t, 'valid', { envText: '{"COPILOT_PROVIDER_API_KEY":"fixture-key" invalid' })
  assert.equal(run.exit, '127')
  assert.equal(fs.existsSync(run.envFile), false)
  assert.equal(run.events.length, 0)
  assert.match(run.stderr, /could not read the temporary environment file/)
  assert.equal(run.stderr.includes('fixture-key'), false)
})

test('runner refuses an environment file that is not an object of strings', t => {
  const run = setup(t, 'valid', { envText: 'null' })
  assert.equal(run.exit, '127')
  assert.equal(fs.existsSync(run.envFile), false)
  assert.equal(run.events.length, 0)
  assert.match(run.stderr, /could not read the temporary environment file/)
})

test('runner removes credentials even when its run specification is invalid', t => {
  const run = setup(t, 'valid', { specText: '{invalid specification' })
  assert.equal(run.exit, '127')
  assert.equal(fs.existsSync(run.envFile), false)
  assert.equal(run.events.length, 0)
  assert.match(run.stderr, /could not read the run specification/)
  assert.equal(run.stderr.includes('fixture-key'), false)
})

test('runner refuses to start when it cannot delete the temporary environment file', t => {
  const run = setup(t, 'valid', { envDirectory: true })
  assert.equal(run.exit, '127')
  assert.equal(run.events.length, 0)
  assert.match(run.stderr, /could not delete the temporary environment file/)
})

test('model lister deletes malformed query files without exposing their content', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-model-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'query.json')
  fs.writeFileSync(file, '{"apiKey":"fixture-key" invalid')
  const result = spawnSync(process.execPath, [modelLister, file], { encoding: 'utf8', timeout: 10_000 })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(fs.existsSync(file), false)
  assert.deepEqual(JSON.parse(result.stdout), { error: 'The temporary model query file is not valid JSON.' })
  assert.equal(result.stdout.includes('fixture-key'), false)
})

test('model lister redacts a key echoed in an API error', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-model-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const server = createServer((_req, res) => {
    res.writeHead(401)
    res.end('bad credential fixture-key')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const file = path.join(root, 'query.json')
  fs.writeFileSync(file, JSON.stringify({
    source: 'api',
    provider: { type: 'openai', baseUrl: `http://127.0.0.1:${address.port}/v1`, apiKey: 'fixture-key' },
  }))
  const child = spawn(process.execPath, [modelLister, file], { timeout: 10_000 })
  let stdout = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  const [code] = await once(child, 'close')
  assert.equal(code, 0)
  assert.equal(fs.existsSync(file), false)
  assert.match(JSON.parse(stdout).error, /\[redacted\]/)
  assert.equal(stdout.includes('fixture-key'), false)
})

test('model lister reads "id<TAB>name" lines and skips banners', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-model-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const cli = path.join(root, 'agy.mjs')
  fs.writeFileSync(cli, "process.stdout.write('Fetching available models...\\r\\ngemini-4-neon-high\\tGemini 4 Neon (High)\\r\\nplain-id\\r\\n')\n")
  const file = path.join(root, 'query.json')
  fs.writeFileSync(file, JSON.stringify({ source: 'lines', command: process.execPath, args: [cli] }))
  const result = spawnSync(process.execPath, [modelLister, file], { encoding: 'utf8', timeout: 10_000 })
  assert.ifError(result.error)
  assert.deepEqual(JSON.parse(result.stdout), { models: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }, { id: 'plain-id' }] })
})

test('runner says a missing working folder is missing, not that the program is', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'run')
  fs.mkdirSync(dir)
  const cwd = path.join(root, 'no-such-folder')
  fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify({ argv: [process.execPath, '-e', ''], cwd, parser: 'text' }))
  const result = spawnSync(process.execPath, [runner, dir], { encoding: 'utf8', timeout: 10_000, env: { ...process.env, AGENT_DECK_DETACHED: '1' } })
  assert.ifError(result.error)
  assert.equal(fs.readFileSync(path.join(dir, 'exit.txt'), 'utf8'), '127')
  const stderr = fs.readFileSync(path.join(dir, 'stderr.log'), 'utf8')
  assert.match(stderr, /the working folder .*no-such-folder does not exist/)
  assert.doesNotMatch(stderr, /ENOENT/)
})

const runWatch = async (t, rollouts, projectCwd) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-watch-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const now = new Date()
  const sessionsDir = path.join(root, 'sessions')
  const dayDir = path.join(
    sessionsDir,
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  )
  fs.mkdirSync(dayDir, { recursive: true })
  const ts = now.toISOString()
  for (const r of rollouts) {
    const line = JSON.stringify({ type: 'session_meta', timestamp: ts, payload: { id: r.id, cwd: r.cwd, timestamp: ts } })
    fs.writeFileSync(path.join(dayDir, `${r.id}.jsonl`), `${line}\n`)
  }
  // A sentinel run folder lets the test stop right after the watcher finishes its first scan.
  const runsDir = path.join(root, 'runs')
  fs.mkdirSync(path.join(runsDir, 'sentinel'), { recursive: true })
  fs.writeFileSync(path.join(runsDir, 'sentinel', 'events.jsonl'), '{"type":"thread.started","thread_id":"sentinel-thread"}\n')

  const child = spawn(process.execPath, [watcher, sessionsDir, runsDir, projectCwd, String(Date.now() - 60_000)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(() => child.kill())

  const events = []
  let buffer = ''
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('watcher timed out before finishing initial scan')), 10_000)
    child.on('error', err => { clearTimeout(timer); reject(err) })
    child.on('exit', code => {
      clearTimeout(timer)
      if (!events.some(e => e.t === 'run' && e.run === 'sentinel')) reject(new Error(`watcher exited early (${code})`))
      else resolve()
    })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('{')) continue
        const ev = JSON.parse(line)
        events.push(ev)
        if (ev.t === 'run' && ev.run === 'sentinel') {
          clearTimeout(timer)
          child.kill()
          resolve()
        }
      }
    })
  })
  return events.filter(e => e.t === 'meta').map(e => e.f).sort()
}

test('Codex limits are read on demand from the newest rollout that has a reading, with the time it was written', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-limits-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const now = Date.parse('2026-11-21T12:00:00Z')
  const day = d => path.join(root, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'))
  const today = day(new Date(now))
  const threeDaysAgo = day(new Date(now - 3 * 86_400_000))
  fs.mkdirSync(today, { recursive: true })
  fs.mkdirSync(threeDaysAgo, { recursive: true })
  const reading = (timestamp, primary, secondary) =>
    JSON.stringify({
      timestamp,
      type: 'event_msg',
      payload: {
        type: 'token_count',
        rate_limits: {
          plan_type: 'plus',
          primary: { used_percent: primary, window_minutes: 300, resets_at: 1_800_000_000 },
          secondary: { used_percent: secondary, window_minutes: 10080 },
        },
      },
    })
  const write = (file, lines, mtime) => {
    fs.writeFileSync(file, lines.join('\n') + '\n')
    fs.utimesSync(file, mtime / 1000, mtime / 1000)
  }
  write(path.join(threeDaysAgo, 'old.jsonl'), [reading('2026-11-18T08:00:00Z', 90, 95)], now - 3 * 86_400_000)
  write(path.join(today, 'older.jsonl'), [reading('2026-11-21T09:00:00Z', 10, 20), reading('2026-11-21T09:30:00Z', 12, 21)], now - 2 * 3_600_000)
  // The newest file has no reading yet: the one before it answers.
  write(path.join(today, 'newest.jsonl'), ['{"type":"session_meta","payload":{"id":"x"}}'], now - 60_000)

  const found = newestLimits(root, { now })
  assert.equal(found.ts, Date.parse('2026-11-21T09:30:00Z'))
  assert.deepEqual(found.limits, {
    windows: [{ minutes: 300, percent: 12, resetsAt: 1_800_000_000_000 }, { minutes: 10080, percent: 21, resetsAt: undefined }],
    plan: 'plus',
  })
  assert.equal(path.basename(found.file), 'older.jsonl')
  assert.equal(newestLimits(path.join(root, 'missing'), { now }), undefined)
})

const makeFakeCodex = (dir, body) => {
  if (process.platform === 'win32') {
    const script = path.join(dir, 'fake-codex.mjs')
    const shim = path.join(dir, 'codex.cmd')
    fs.writeFileSync(script, body)
    fs.writeFileSync(shim, '@echo off\r\n"node" "%dp0%\\fake-codex.mjs" %*\r\n')
    return shim
  }
  const bin = path.join(dir, 'codex')
  fs.writeFileSync(bin, `#!${process.execPath}\n${body}`)
  fs.chmodSync(bin, 0o755)
  return bin
}

test('Codex limits read live from codex app-server and map to meter windows', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-codex-live-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const fakeCodex = makeFakeCodex(
    root,
    `
import readline from 'node:readline'
if (process.argv[2] !== 'app-server') process.exit(2)
let sawInitialized = false
const keepAlive = setInterval(() => {}, 60_000)
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', line => {
  const msg = JSON.parse(line)
  if (msg.id === 1 && msg.method === 'initialize') {
    if (msg.params?.clientInfo?.name !== 'agent-deck' || msg.params?.clientInfo?.version !== ${JSON.stringify(pluginVersion)}) process.exit(3)
    process.stdout.write(JSON.stringify({ id: 1, result: { userAgent: 'fake-codex/0.160.1' } }) + '\\n')
  } else if (msg.method === 'initialized' && msg.id === undefined) {
    sawInitialized = true
  } else if (msg.id === 2 && msg.method === 'account/rateLimits/read') {
    if (!sawInitialized) process.exit(4)
    process.stdout.write(JSON.stringify({
      id: 2,
      result: {
        rateLimits: {
          primary: { usedPercent: 24, windowDurationMins: 300, resetsAt: 1_800_000_000 },
          secondary: { usedPercent: 61, windowDurationMins: 10080, resetsAt: 1_800_500_000 },
          planType: 'plus',
          credits: { hasCredits: false },
        },
        rateLimitsByLimitId: { codex: { primary: { usedPercent: 24, windowDurationMins: 300, resetsAt: 1_800_000_000 } } },
      },
    }) + '\\n')
  }
})
rl.on('close', () => clearInterval(keepAlive))
`,
  )
  const before = Date.now()
  const result = spawnSync(process.execPath, [codexLimitsScript, path.join(root, 'empty-sessions'), fakeCodex], {
    encoding: 'utf8',
    timeout: 10_000,
  })
  const after = Date.now()
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const out = JSON.parse(result.stdout)
  assert.equal(out.source, 'live')
  assert.ok(out.ts >= before && out.ts <= after)
  assert.deepEqual(out.limits, {
    windows: [
      { minutes: 300, percent: 24, resetsAt: 1_800_000_000_000 },
      { minutes: 10080, percent: 61, resetsAt: 1_800_500_000_000 },
    ],
    plan: 'plus',
  })
  assert.equal(result.stdout.includes('userAgent'), false)
  assert.equal(result.stdout.includes('hasCredits'), false)
  assert.deepEqual(
    liveLimitsOf({ primary: { usedPercent: 10, windowDurationMins: 300 }, planType: 'team' }),
    { windows: [{ minutes: 300, percent: 10, resetsAt: undefined }], plan: 'team' },
  )
})

test('Codex limits fall back to the newest rollout file when app-server errors', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-codex-fallback-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const sessionsDir = path.join(root, 'sessions')
  const now = new Date()
  const dayDir = path.join(
    sessionsDir,
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  )
  fs.mkdirSync(dayDir, { recursive: true })
  const tsIso = new Date(now.getTime() - 2 * 3_600_000).toISOString()
  fs.writeFileSync(
    path.join(dayDir, 'last.jsonl'),
    JSON.stringify({
      timestamp: tsIso,
      type: 'event_msg',
      payload: {
        type: 'token_count',
        rate_limits: {
          plan_type: 'pro',
          primary: { used_percent: 33, window_minutes: 300, resets_at: 1_800_000_000 },
          secondary: { used_percent: 55, window_minutes: 10080 },
        },
      },
    }) + '\n',
  )
  const fakeCodex = makeFakeCodex(
    root,
    `
import readline from 'node:readline'
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', line => {
  const msg = JSON.parse(line)
  if (msg.id === 1) process.stdout.write(JSON.stringify({ id: 1, result: {} }) + '\\n')
  else if (msg.id === 2) process.stdout.write(JSON.stringify({ id: 2, error: { code: -32603, message: 'not logged in raw-secret-value' } }) + '\\n')
})
`,
  )
  const result = spawnSync(process.execPath, [codexLimitsScript, sessionsDir, fakeCodex], {
    encoding: 'utf8',
    timeout: 10_000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const out = JSON.parse(result.stdout)
  assert.equal(out.source, 'rollout')
  assert.equal(out.liveError, 'not logged in')
  assert.equal(out.ts, Date.parse(tsIso))
  assert.deepEqual(out.limits, {
    windows: [
      { minutes: 300, percent: 33, resetsAt: 1_800_000_000_000 },
      { minutes: 10080, percent: 55 },
    ],
    plan: 'pro',
  })
  assert.equal(result.stdout.includes('raw-secret-value'), false)
  assert.equal(result.stderr.includes('raw-secret-value'), false)
})

test('Codex limits exits and closes stdout even when app-server leaves a child process running', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-codex-tree-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const pidFile = path.join(root, 'grandchild.pid')
  const sleeper = path.join(root, 'sleeper.mjs')
  fs.writeFileSync(
    sleeper,
    `import fs from 'node:fs'\nfs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid))\nsetInterval(() => {}, 60_000)\n`,
  )
  const fakeCodex = makeFakeCodex(
    root,
    `
import { spawn } from 'node:child_process'
import readline from 'node:readline'
const rl = readline.createInterface({ input: process.stdin })
let child
rl.on('line', line => {
  const msg = JSON.parse(line)
  if (msg.id === 1) {
    child = spawn(process.execPath, [${JSON.stringify(sleeper)}], { stdio: 'inherit', windowsHide: true })
    process.stdout.write(JSON.stringify({ id: 1, result: {} }) + '\\n')
  } else if (msg.id === 2) {
    setTimeout(() => {
      process.stdout.write(JSON.stringify({
        id: 2,
        result: { rateLimits: { primary: { usedPercent: 18, windowDurationMins: 300, resetsAt: 1_800_000_000 }, planType: 'plus' } },
      }) + '\\n')
    }, 150)
  }
})
`,
  )
  const started = Date.now()
  const proc = spawn(process.execPath, [codexLimitsScript, path.join(root, 'empty-sessions'), fakeCodex], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  })
  proc.stdin.end()
  let stdout = ''
  let stderr = ''
  proc.stdout.setEncoding('utf8')
  proc.stderr.setEncoding('utf8')
  proc.stdout.on('data', chunk => { stdout += chunk })
  proc.stderr.on('data', chunk => { stderr += chunk })
  const [code] = await Promise.race([
    once(proc, 'close'),
    new Promise((_, reject) => setTimeout(() => reject(new Error('codex-limits.mjs did not close stdout within 5s')), 5_000)),
  ])
  const elapsed = Date.now() - started
  assert.equal(code, 0, stderr)
  assert.ok(elapsed < 5_000, `expected prompt exit, took ${elapsed}ms`)
  const out = JSON.parse(stdout)
  assert.equal(out.source, 'live')
  assert.equal(out.limits.windows[0].percent, 18)
  if (fs.existsSync(pidFile)) {
    const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8').trim())
    if (grandchildPid > 0) {
      let alive = true
      try {
        process.kill(grandchildPid, 0)
      } catch {
        alive = false
      }
      if (alive) {
        try { process.kill(grandchildPid, 'SIGKILL') } catch {}
      }
      assert.equal(alive, false, `grandchild process ${grandchildPid} was left running`)
    }
  }
})

test('Codex limits runs when invoked through a directory junction or symlink', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-codex-link-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const fakeCodex = makeFakeCodex(
    root,
    `
import readline from 'node:readline'
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', line => {
  const msg = JSON.parse(line)
  if (msg.id === 1) process.stdout.write(JSON.stringify({ id: 1, result: {} }) + '\\n')
  else if (msg.id === 2) process.stdout.write(JSON.stringify({
    id: 2,
    result: { rateLimits: { primary: { usedPercent: 7, windowDurationMins: 300, resetsAt: 1_800_000_000 }, planType: 'plus' } },
  }) + '\\n')
})
`,
  )
  const linkDir = path.join(root, 'linked-plugin')
  const repoRoot = path.resolve(path.dirname(codexLimitsScript), '..')
  fs.symlinkSync(repoRoot, linkDir, process.platform === 'win32' ? 'junction' : 'dir')
  const result = spawnSync(process.execPath, [path.join(linkDir, 'bin', 'codex-limits.mjs'), path.join(root, 'empty'), fakeCodex], {
    encoding: 'utf8',
    timeout: 10_000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const out = JSON.parse(result.stdout)
  assert.equal(out.source, 'live')
  assert.equal(out.limits.windows[0].percent, 7)
})

test('watcher matches MSYS paths, trailing slashes, subfolders and scratchpads, and ignores sibling folders', async t => {
  const rollouts = [
    { id: 'th-root', cwd: 'C:\\src\\proj' },
    { id: 'th-sub', cwd: 'C:\\src\\proj\\packages\\app' },
    { id: 'th-msys-sub', cwd: '/c/src/proj/tools' },
    { id: 'th-scratch', cwd: 'C:\\Users\\me\\AppData\\Local\\Temp\\claude\\C--src-proj\\work' },
    { id: 'th-sibling-prefix', cwd: 'C:\\src\\proj-other' },
    { id: 'th-sibling', cwd: 'C:\\src\\other' },
  ]
  const expected = ['th-msys-sub', 'th-root', 'th-scratch', 'th-sub']
  assert.deepEqual(await runWatch(t, rollouts, '/c/src/proj'), expected)
  assert.deepEqual(await runWatch(t, rollouts, 'C:\\src\\proj\\'), expected)
  assert.deepEqual(await runWatch(t, rollouts, 'C:\\src\\proj'), expected)
})

test('2 (runner): run.mjs scrubs known credential values from env.json before writing stderr.log', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-scrub-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'run')
  const cwd = path.join(root, 'project')
  const cli = path.join(root, 'leaky.mjs')
  fs.mkdirSync(dir)
  fs.mkdirSync(cwd)
  // Emits a short, odd-shaped secret directly and across chunks.
  fs.writeFileSync(cli, `
    process.stderr.write('x-api-key: ' + process.env.COPILOT_PROVIDER_API_KEY + '\\n')
    process.stderr.write('raw leak: ' + process.env.COPILOT_PROVIDER_API_KEY.slice(0, 2))
    setTimeout(() => {
      process.stderr.write(process.env.COPILOT_PROVIDER_API_KEY.slice(2) + ' end\\n')
      process.exit(1)
    }, 20)
  `)
  fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify({ argv: [process.execPath, cli], cwd, parser: 'text' }))
  fs.writeFileSync(path.join(dir, 'env.json'), JSON.stringify({ COPILOT_PROVIDER_API_KEY: 'q7!z' }))
  const res = spawnSync(process.execPath, [runner, dir], {
    cwd: root,
    encoding: 'utf8',
    timeout: 10_000,
    env: { ...process.env, AGENT_DECK_DETACHED: '1' },
  })
  assert.ifError(res.error)
  assert.equal(res.status, 0, res.stderr)
  assert.equal(fs.existsSync(path.join(dir, 'env.json')), false)
  const stderr = fs.readFileSync(path.join(dir, 'stderr.log'), 'utf8')
  assert.equal(stderr.includes('q7!z'), false, `expected secret scrubbed from stderr.log, got: ${stderr}`)
  assert.match(stderr, /\[redacted\]/)
})

test('4 (runner): Codex limits cleans up grandchild processes even when taskkill fails, and read timeout leaves cleanup margin', async t => {
  const mod = await import('../bin/codex-limits.mjs')
  if (process.platform === 'win32') {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-codex-fallback-kill-'))
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const pidFile = path.join(root, 'grandchild.pid')
    const sleeper = path.join(root, 'sleeper.mjs')
    fs.writeFileSync(
      sleeper,
      `import fs from 'node:fs'\nfs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid))\nsetInterval(() => {}, 60_000)\n`,
    )
    const fakeCodex = makeFakeCodex(
      root,
      `
import { spawn } from 'node:child_process'
import readline from 'node:readline'
const rl = readline.createInterface({ input: process.stdin })
rl.on('line', line => {
  const msg = JSON.parse(line)
  if (msg.id === 1) {
    spawn(process.execPath, [${JSON.stringify(sleeper)}], { stdio: 'ignore', windowsHide: true })
    process.stdout.write(JSON.stringify({ id: 1, result: {} }) + '\\n')
  } else if (msg.id === 2) {
    setTimeout(() => {
      process.stdout.write(JSON.stringify({
        id: 2,
        result: { rateLimits: { primary: { usedPercent: 19, windowDurationMins: 300, resetsAt: 1_800_000_000 }, planType: 'plus' } },
      }) + '\\n')
    }, 200)
  }
})
`,
    )
    // Force taskkill to fail by pointing taskkillPath at a non-existent binary (without breaking SystemRoot for PowerShell).
    const res = await mod.readLiveLimits(fakeCodex, { taskkillPath: path.join(root, 'no-such-taskkill.exe') })
    assert.equal(res.source, 'live')
    assert.equal(res.limits.windows[0].percent, 19)
    assert.equal(fs.existsSync(pidFile), true, 'expected grandchild to have started')
    const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8').trim())
    let alive = true
    try {
      process.kill(grandchildPid, 0)
    } catch {
      alive = false
    }
    if (alive) {
      try { process.kill(grandchildPid, 'SIGKILL') } catch {}
    }
    assert.equal(alive, false, `grandchild process ${grandchildPid} survived when taskkill failed`)
  }
  assert.ok(typeof mod.LIVE_TIMEOUT_MS === 'number' && mod.LIVE_TIMEOUT_MS <= 15_000, `expected LIVE_TIMEOUT_MS <= 15000, got ${mod.LIVE_TIMEOUT_MS}`)
})

test('1 (runner): bin/claim.mjs serializes claim, refresh, deliver and release without overwriting delivered', t => {
  const claimScript = fileURLToPath(new URL('../bin/claim.mjs', import.meta.url))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-claim-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const call = args => {
    const r = spawnSync(process.execPath, [claimScript, ...args], { encoding: 'utf8', timeout: 5_000 })
    assert.ifError(r.error)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout.trim())
  }
  assert.deepEqual(call(['claim', root, 'tok-a', '1000', '600000']), { state: 'claimed', token: 'tok-a', at: 1000 })
  assert.deepEqual(call(['claim', root, 'tok-b', '1500', '600000']), { state: 'taken', token: 'tok-a', at: 1000 })
  assert.deepEqual(call(['claim', root, 'tok-a', '1500', '600000']), { state: 'owned', token: 'tok-a', at: 1000 })
  assert.deepEqual(call(['refresh', root, 'tok-a', '2000']), { state: 'owned', token: 'tok-a', at: 2000 })
  assert.deepEqual(call(['release', root, 'tok-b']), { state: 'kept' })
  assert.deepEqual(call(['release', root, 'tok-a']), { state: 'released' })
  assert.deepEqual(call(['claim', root, 'tok-b', '3000', '600000']), { state: 'claimed', token: 'tok-b', at: 3000 })
  assert.deepEqual(call(['deliver', root, '3500']), { state: 'delivered' })
  // Delivered timestamp is never overwritten by claim, deliver, or release.
  assert.deepEqual(call(['claim', root, 'tok-a', '4000', '600000']), { state: 'delivered' })
  assert.deepEqual(call(['deliver', root, '5000']), { state: 'delivered' })
  assert.deepEqual(call(['release', root, 'tok-b']), { state: 'delivered' })
  assert.equal(fs.readFileSync(path.join(root, 'delivered.txt'), 'utf8'), '3500')
})

test('7 (runner): watch.mjs emits byte offsets and resumes from a saved offset without replaying old messages', async t => {
  const watchScript = fileURLToPath(new URL('../bin/watch.mjs', import.meta.url))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-watch-off-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const now = new Date()
  const dayDir = path.join(root, 'sessions', String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'))
  fs.mkdirSync(dayDir, { recursive: true })
  fs.mkdirSync(path.join(root, 'runs'), { recursive: true })
  const rollout = path.join(dayDir, 'rollout-th-resume.jsonl')
  const line1 = JSON.stringify({ type: 'session_meta', timestamp: now.toISOString(), payload: { id: 'th-resume', cwd: 'C:\\src\\proj' } }) + '\n'
  const line2 = JSON.stringify({ type: 'event_msg', timestamp: now.toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm1', content: [{ text: 'First line — utf8 ✓' }] } } }) + '\n'
  const line3 = JSON.stringify({ type: 'event_msg', timestamp: now.toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm2', content: [{ text: 'Second line after reopen' }] } } }) + '\n'
  fs.writeFileSync(rollout, line1 + line2)

  const readWatch = extraArgs =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [watchScript, path.join(root, 'sessions'), path.join(root, 'runs'), 'C:\\src\\proj', String(Date.now() - 60_000), ...extraArgs], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false,
      })
      const events = []
      let buf = ''
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        resolve(events)
      }, 600)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', chunk => {
        buf += chunk
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const l of lines) {
          if (l.startsWith('{')) events.push(JSON.parse(l))
        }
      })
      child.on('error', err => { clearTimeout(timer); reject(err) })
    })

  const first = await readWatch([])
  const firstMsg = first.find(e => e.t === 'msg')
  assert.ok(firstMsg, 'expected first message')
  assert.equal(firstMsg.text, 'First line — utf8 ✓')
  assert.equal(firstMsg.off, Buffer.byteLength(line1 + line2, 'utf8'))

  // Append a second message and start a fresh watcher with the saved byte offset.
  fs.appendFileSync(rollout, line3)
  const second = await readWatch([JSON.stringify({ 'th-resume': firstMsg.off })])
  const msgs = second.filter(e => e.t === 'msg')
  assert.deepEqual(msgs.map(m => m.text), ['Second line after reopen'])
  assert.equal(msgs[0].off, Buffer.byteLength(line1 + line2 + line3, 'utf8'))
})

test('9 (runner): bin/pid-alive.mjs reports alive for running pid and false for an exited process', async () => {
  const pidScript = fileURLToPath(new URL('../bin/pid-alive.mjs', import.meta.url))
  const check = pid => {
    const r = spawnSync(process.execPath, [pidScript, String(pid)], { encoding: 'utf8', timeout: 5_000 })
    assert.ifError(r.error)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout.trim())
  }
  assert.deepEqual(check(process.pid), { alive: true })
  // Spawn a short-lived child, wait for it to exit, then verify pid-alive reports false.
  const child = spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore', windowsHide: true })
  const deadPid = child.pid
  await once(child, 'close')
  assert.equal(check(deadPid).alive, false)
})

test('watcher matches new scratchpad session-id layout, directory-scoped claims, thread imports, and reports foreign runs', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-watch-robust-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const now = new Date()
  const nowMs = now.getTime()
  const sessionsDir = path.join(root, 'sessions')
  const dayDir = path.join(
    sessionsDir,
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  )
  fs.mkdirSync(dayDir, { recursive: true })
  const runsDir = path.join(root, 'runs')
  fs.mkdirSync(runsDir, { recursive: true })
  const controlFile = path.join(root, 'watch-control.json')

  const sid = '8fcc9dd0-7e34-4983-94c3-a2f261ee4170'
  const writeRollout = (id, payload, msgText) => {
    const ts = new Date(payload.ts ?? nowMs).toISOString()
    const lines = [
      JSON.stringify({
        type: 'session_meta',
        timestamp: ts,
        payload: {
          id,
          cwd: payload.cwd,
          timestamp: ts,
          ...(payload.originator ? { originator: payload.originator } : {}),
          ...(payload.source ? { source: payload.source } : {}),
        },
      }),
    ]
    if (msgText) {
      lines.push(
        JSON.stringify({
          type: 'event_msg',
          timestamp: ts,
          payload: { type: 'item_completed', item: { type: 'AgentMessage', id: `m-${id}`, content: [{ text: msgText }] } },
        }),
      )
    }
    fs.writeFileSync(path.join(dayDir, `${id}.jsonl`), lines.join('\n') + '\n')
  }

  // 1. Matched immediately via session id segment in the new `<tmp>/claude/<hash>/<sid>/scratchpad/review` layout.
  writeRollout(
    'th-sid-scratch',
    { cwd: `C:\\Users\\me\\AppData\\Local\\Temp\\claude\\6ed336ddc8f199d9\\${sid}\\scratchpad\\review` },
    'scratchpad review done',
  )
  // 2. Matched via a directory-scoped claim window + originator `codex_exec`.
  writeRollout('th-claimed', { cwd: 'C:\\elsewhere\\claimed-dir\\sub', originator: 'codex_exec', ts: nowMs + 100 }, 'claimed run output')
  // 3. Inside the same claim time window + originator `codex_exec`, but in a DIFFERENT dir -> must NOT be claimed (#1)!
  writeRollout('th-unclaimed-dir', { cwd: 'C:\\unrelated\\other-exec', originator: 'codex_exec', ts: nowMs + 150 }, 'must stay foreign')
  // 4. Initially foreign, then imported specifically by thread id via Show here (`threads: [...]`) (#1).
  writeRollout('th-late-thread', { cwd: 'C:\\other\\shared-folder', ts: nowMs + 200 }, 'late thread output')
  // 5. Same folder as th-late-thread -> stays foreign because Show here imported only the thread id, not its folder!
  writeRollout('th-same-folder-other', { cwd: 'C:\\other\\shared-folder', ts: nowMs + 250 }, 'must stay foreign too')

  // Seed control file with a claim scoped ONLY to C:\elsewhere\claimed-dir.
  fs.writeFileSync(
    controlFile,
    JSON.stringify({
      roots: [],
      threads: [],
      claims: [{ from: nowMs - 5_000, to: nowMs + 60_000, dirs: ['C:\\elsewhere\\claimed-dir'] }],
    }),
  )

  const scope = JSON.stringify({ roots: ['C:\\src\\proj'], ids: [sid], control: controlFile })
  const child = spawn(process.execPath, [watcher, sessionsDir, runsDir, scope, String(nowMs - 60_000)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  })
  t.after(() => child.kill('SIGKILL'))

  const events = []
  let buf = ''
  let importedLateThread = false
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`watcher test timed out; saw: ${JSON.stringify(events)}`)), 10_000)
    child.on('error', err => { clearTimeout(timer); reject(err) })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      buf += chunk
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const l of lines) {
        if (!l.startsWith('{')) continue
        events.push(JSON.parse(l))
      }
      const metas = new Set(events.filter(e => e.t === 'meta').map(e => e.f))
      const foreigns = new Set(events.filter(e => e.t === 'foreign').map(e => e.f))
      if (
        !importedLateThread &&
        metas.has('th-sid-scratch') &&
        metas.has('th-claimed') &&
        foreigns.has('th-unclaimed-dir') &&
        foreigns.has('th-late-thread') &&
        foreigns.has('th-same-folder-other')
      ) {
        importedLateThread = true
        fs.writeFileSync(
          controlFile,
          JSON.stringify({
            roots: [],
            threads: ['th-late-thread'],
            claims: [{ from: nowMs - 5_000, to: nowMs + 60_000, dirs: ['C:\\elsewhere\\claimed-dir'] }],
          }),
        )
      }
      if (
        importedLateThread &&
        metas.has('th-late-thread') &&
        events.some(e => e.t === 'msg' && e.f === 'th-late-thread' && e.text === 'late thread output')
      ) {
        clearTimeout(timer)
        child.kill('SIGKILL')
        resolve()
      }
    })
  })

  const metaIds = [...new Set(events.filter(e => e.t === 'meta').map(e => e.f))].sort()
  const foreignIds = [...new Set(events.filter(e => e.t === 'foreign').map(e => e.f))].sort()
  assert.deepEqual(metaIds, ['th-claimed', 'th-late-thread', 'th-sid-scratch'])
  assert.deepEqual(foreignIds, ['th-late-thread', 'th-same-folder-other', 'th-unclaimed-dir'])
  assert.equal(events.some(e => e.t === 'msg' && e.f === 'th-unclaimed-dir'), false)
  assert.equal(events.some(e => e.t === 'msg' && e.f === 'th-same-folder-other'), false)
  assert.equal(events.some(e => e.t === 'msg' && e.f === 'th-claimed' && e.text === 'claimed run output'), true)
  assert.equal(events.some(e => e.t === 'msg' && e.f === 'th-sid-scratch' && e.text === 'scratchpad review done'), true)
})

test('watcher fixes #2, #3, #9, #10, #11: resumed older-date threads, activity time, managed external runs, UNC/extended paths, corrupt control retry, and late-adoption saved offset', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-watch-fixes-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const now = new Date()
  const nowMs = now.getTime()
  const sessionsDir = path.join(root, 'sessions')
  const todayDir = path.join(
    sessionsDir,
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  )
  // Older date dir (5 days ago) for #2 (`codex exec resume <id>`).
  const oldDate = new Date(nowMs - 5 * 86_400_000)
  const oldDir = path.join(
    sessionsDir,
    String(oldDate.getFullYear()),
    String(oldDate.getMonth() + 1).padStart(2, '0'),
    String(oldDate.getDate()).padStart(2, '0'),
  )
  fs.mkdirSync(todayDir, { recursive: true })
  fs.mkdirSync(oldDir, { recursive: true })
  const runsDir = path.join(root, 'runs')
  fs.mkdirSync(path.join(runsDir, 'managed-ext'), { recursive: true })
  // #3: managed run outside project root — scanRuns runs first so it is never foreign.
  fs.writeFileSync(
    path.join(runsDir, 'managed-ext', 'events.jsonl'),
    '{"type":"thread.started","thread_id":"th-managed-ext"}\n',
  )
  fs.writeFileSync(
    path.join(todayDir, 'th-managed-ext.jsonl'),
    [
      JSON.stringify({ type: 'session_meta', timestamp: now.toISOString(), payload: { id: 'th-managed-ext', cwd: 'D:\\outside\\folder', timestamp: now.toISOString() } }),
      JSON.stringify({ type: 'event_msg', timestamp: now.toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm-me', content: [{ text: 'managed outside output' }] } } }),
    ].join('\n') + '\n',
  )

  // #10: extended-length Windows path and extended UNC path match normal forms.
  fs.writeFileSync(
    path.join(todayDir, 'th-ext-path.jsonl'),
    JSON.stringify({ type: 'session_meta', timestamp: now.toISOString(), payload: { id: 'th-ext-path', cwd: '\\\\?\\C:\\src\\proj\\sub', timestamp: now.toISOString() } }) + '\n',
  )
  fs.writeFileSync(
    path.join(todayDir, 'th-unc-path.jsonl'),
    JSON.stringify({ type: 'session_meta', timestamp: now.toISOString(), payload: { id: 'th-unc-path', cwd: '\\\\?\\UNC\\filesrv\\share\\repo', timestamp: now.toISOString() } }) + '\n',
  )

  // #2: old-meta rollout in today's dir appended after `since` -> classified by newest line timestamp -> emits foreign.
  const oldTsIso = new Date(nowMs - 4 * 3_600_000).toISOString()
  fs.writeFileSync(
    path.join(todayDir, 'th-resumed-activity.jsonl'),
    [
      JSON.stringify({ type: 'session_meta', timestamp: oldTsIso, payload: { id: 'th-resumed-activity', cwd: 'D:\\untracked\\old', timestamp: oldTsIso } }),
      JSON.stringify({ type: 'event_msg', timestamp: now.toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm-act', content: [{ text: 'resumed today' }] } } }),
    ].join('\n') + '\n',
  )

  // #2: rollout in 5-day-old date dir, resolved by thread id via control file (`threads: ['th-old-resume']`).
  fs.writeFileSync(
    path.join(oldDir, 'rollout-th-old-resume.jsonl'),
    [
      JSON.stringify({ type: 'session_meta', timestamp: oldDate.toISOString(), payload: { id: 'th-old-resume', cwd: 'D:\\archive\\repo', timestamp: oldDate.toISOString() } }),
      JSON.stringify({ type: 'event_msg', timestamp: now.toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm-old', content: [{ text: 'old date dir resumed' }] } } }),
    ].join('\n') + '\n',
  )

  // #11: initially unmatched rollout that has a saved offset; when adopted late via control file, resumes from saved offset without replaying line 2!
  const lateLine1 = JSON.stringify({ type: 'session_meta', timestamp: now.toISOString(), payload: { id: 'th-late-off', cwd: 'D:\\late\\folder', timestamp: now.toISOString() } }) + '\n'
  const lateLine2 = JSON.stringify({ type: 'event_msg', timestamp: now.toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm-l1', content: [{ text: 'already seen before reload' }] } } }) + '\n'
  const lateLine3 = JSON.stringify({ type: 'event_msg', timestamp: now.toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm-l2', content: [{ text: 'only new line after late adopt' }] } } }) + '\n'
  fs.writeFileSync(path.join(todayDir, 'th-late-off.jsonl'), lateLine1 + lateLine2 + lateLine3)
  const savedOff = Buffer.byteLength(lateLine1 + lateLine2, 'utf8')

  // #9: start with temporarily corrupt JSON in control file -> watcher must NOT cache that stamp and must succeed once valid JSON is written.
  const controlFile = path.join(root, 'control.json')
  fs.writeFileSync(controlFile, '{corrupt json')

  const scope = JSON.stringify({ roots: ['C:\\src\\proj', '\\\\filesrv\\share\\repo'], ids: [], control: controlFile })
  const child = spawn(
    process.execPath,
    [watcher, sessionsDir, runsDir, scope, String(nowMs - 60_000), JSON.stringify({ 'th-late-off': savedOff })],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: false },
  )
  t.after(() => child.kill('SIGKILL'))

  const events = []
  let buf = ''
  let repairedControl = false
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`watcher fixes test timed out; saw: ${JSON.stringify(events)}`)), 10_000)
    child.on('error', err => { clearTimeout(timer); reject(err) })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      buf += chunk
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const l of lines) {
        if (!l.startsWith('{')) continue
        events.push(JSON.parse(l))
      }
      const metas = new Set(events.filter(e => e.t === 'meta').map(e => e.f))
      const foreigns = new Set(events.filter(e => e.t === 'foreign').map(e => e.f))
      if (
        !repairedControl &&
        metas.has('th-managed-ext') &&
        metas.has('th-ext-path') &&
        metas.has('th-unc-path') &&
        foreigns.has('th-resumed-activity') &&
        foreigns.has('th-late-off')
      ) {
        repairedControl = true
        // Use bin/control.mjs to atomically write valid JSON (tests #9 helper too!).
        const controlScript = fileURLToPath(new URL('../bin/control.mjs', import.meta.url))
        const res = spawnSync(
          process.execPath,
          [controlScript, controlFile, JSON.stringify({ now: nowMs, threads: ['th-old-resume', 'th-late-off'] })],
          { encoding: 'utf8', timeout: 5_000 },
        )
        assert.equal(res.status, 0, res.stderr)
      }
      if (
        repairedControl &&
        events.some(e => e.t === 'msg' && e.f === 'th-old-resume' && e.text === 'old date dir resumed') &&
        events.some(e => e.t === 'msg' && e.f === 'th-late-off' && e.text === 'only new line after late adopt')
      ) {
        clearTimeout(timer)
        child.kill('SIGKILL')
        resolve()
      }
    })
  })

  // #3: managed external run was NEVER reported as foreign and streamed its message.
  assert.equal(events.some(e => e.t === 'foreign' && e.f === 'th-managed-ext'), false)
  assert.equal(events.some(e => e.t === 'msg' && e.f === 'th-managed-ext' && e.text === 'managed outside output'), true)
  // #11: th-late-off resumed from savedOff and NEVER replayed line 2!
  assert.deepEqual(
    events.filter(e => e.t === 'msg' && e.f === 'th-late-off').map(e => e.text),
    ['only new line after late adopt'],
  )
})

test('bin/control.mjs atomically merges updates, prunes expired claims, drops dir-less claims, and caps lists at 50', t => {
  const controlScript = fileURLToPath(new URL('../bin/control.mjs', import.meta.url))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-ctrl-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'watch.json')
  const now = 1_000_000
  const run = patch => {
    const r = spawnSync(process.execPath, [controlScript, file, JSON.stringify(patch)], { encoding: 'utf8', timeout: 5_000 })
    assert.ifError(r.error)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout.trim()).control
  }
  const manyThreads = Array.from({ length: 60 }, (_, i) => `t-${i}`)
  const c1 = run({
    now,
    threads: manyThreads,
    claims: [
      { from: now - 200_000, to: now - 100_000, dirs: ['C:\\expired'] }, // expired -> pruned
      { from: now - 1_000, to: now + 60_000, dirs: [] }, // empty dirs -> dropped
      { from: now - 1_000, to: now + 60_000, dirs: ['\\\\?\\C:\\src\\A'] }, // kept & normalized
    ],
  })
  assert.equal(c1.threads.length, 50)
  assert.equal(c1.threads[0], 't-10')
  assert.equal(c1.threads.at(-1), 't-59')
  assert.deepEqual(c1.claims, [{ from: now - 1_000, to: now + 60_000, dirs: ['c:/src/a'] }])

  const c2 = run({ now, threads: ['t-extra'] })
  assert.equal(c2.threads.length, 50)
  assert.equal(c2.threads.at(-1), 't-extra')
  assert.equal(c2.claims.length, 1)
})

test('bin/cli-versions.mjs runs CLIs via launchArgv, detects npm installs, deletes in.json, and handles errors', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-cli-versions-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  // Standalone fake CLI printing a Copilot-style --version output.
  const standaloneDir = path.join(root, 'standalone')
  fs.mkdirSync(standaloneDir, { recursive: true })
  const standaloneCmd = makeFakeCodex(
    standaloneDir,
    `if (process.argv[2] !== '--version') process.exit(2)\nprocess.stdout.write("GitHub Copilot CLI 1.0.125.\\nRun 'copilot update' to check for updates.\\n")\n`,
  )

  // Fake npm-installed CLI under node_modules/@acme/fake-cli/bin/cli.mjs, invoked through a shim/symlink.
  const npmBinDir = path.join(root, 'npm')
  const pkgBinDir = path.join(npmBinDir, 'node_modules', '@acme', 'fake-cli', 'bin')
  fs.mkdirSync(pkgBinDir, { recursive: true })
  const npmScript = path.join(pkgBinDir, 'fake-cli.mjs')
  fs.writeFileSync(npmScript, `process.stdout.write('opencode v2.3.2\\n')\n`)
  let npmCmd
  if (process.platform === 'win32') {
    npmCmd = path.join(npmBinDir, 'fake-cli.cmd')
    fs.writeFileSync(npmCmd, '@echo off\r\n"node" "%dp0%\\node_modules\\@acme\\fake-cli\\bin\\fake-cli.mjs" %*\r\n')
  } else {
    fs.chmodSync(npmScript, 0o755)
    fs.writeFileSync(npmScript, `#!${process.execPath}\nprocess.stdout.write('opencode v2.3.2\\n')\n`)
    npmCmd = path.join(npmBinDir, 'fake-cli')
    fs.symlinkSync(npmScript, npmCmd)
  }

  const inFile = path.join(root, 'in.json')
  const outFile = path.join(root, 'out.json')
  fs.writeFileSync(
    inFile,
    JSON.stringify([
      { id: 'copilot', command: standaloneCmd },
      { id: 'opencode', command: npmCmd, package: 'opencode-ai' },
      { id: 'missing', command: path.join(root, 'does-not-exist-cli') },
    ]),
  )

  const res = spawnSync(process.execPath, [cliVersionsScript, outFile, inFile, '--no-latest'], {
    encoding: 'utf8',
    timeout: 15_000,
  })
  assert.ifError(res.error)
  assert.equal(res.status, 0, res.stderr)
  // in.json is deleted immediately after reading.
  assert.equal(fs.existsSync(inFile), false)

  const out = JSON.parse(fs.readFileSync(outFile, 'utf8'))
  assert.equal(typeof out.at, 'number')
  assert.equal(out.results.copilot.version, '1.0.125')
  assert.equal(out.results.copilot.viaNpm, false)
  assert.ok(out.results.copilot.path)
  assert.equal(out.results.copilot.error, undefined)

  // npm install overrides preset package with the detected node_modules package.
  assert.equal(out.results.opencode.version, '2.3.2')
  assert.equal(out.results.opencode.viaNpm, true)
  assert.equal(out.results.opencode.package, '@acme/fake-cli')
  assert.match(out.results.opencode.path.replace(/\\/g, '/'), /node_modules\/@acme\/fake-cli\//)

  assert.equal(out.results.missing.version, undefined)
  assert.ok(out.results.missing.error)

  // Malformed in.json is still deleted and writes an error object.
  const badIn = path.join(root, 'bad-in.json')
  const badOut = path.join(root, 'bad-out.json')
  fs.writeFileSync(badIn, '{not-json')
  const badRes = spawnSync(process.execPath, [cliVersionsScript, badOut, badIn, '--no-latest'], {
    encoding: 'utf8',
    timeout: 10_000,
  })
  assert.ifError(badRes.error)
  assert.equal(badRes.status, 0, badRes.stderr)
  assert.equal(fs.existsSync(badIn), false)
  assert.match(JSON.parse(fs.readFileSync(badOut, 'utf8')).error, /valid JSON/)

  // Pure helpers: scoped, unscoped, pnpm, and version formats.
  assert.equal(npmPackageFromPath('C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\@opencode\\cli\\bin\\opencode.exe'), '@opencode/cli')
  assert.equal(npmPackageFromPath('/usr/local/lib/node_modules/opencode-ai/bin/opencode'), 'opencode-ai')
  assert.equal(npmPackageFromPath('/home/u/.pnpm/node_modules/.pnpm/opencode-ai@2.0.0/node_modules/opencode-ai/bin/opencode'), 'opencode-ai')
  assert.equal(npmPackageFromPath('C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Links\\copilot.exe'), undefined)
  assert.equal(parseCliVersion('2.1.346 (Claude Code)'), '2.1.346')
  assert.equal(parseCliVersion('1.5.30'), '1.5.30')
  assert.equal(parseCliVersion('tool 2.4'), '2.4')
})

/** Creates a fake CLI executable (Windows npm-style .cmd shim or Unix executable script). */
const makeFakeCli = (dir, name, body) => {
  fs.mkdirSync(dir, { recursive: true })
  if (process.platform === 'win32') {
    const script = path.join(dir, `${name}-script.mjs`)
    const shim = path.join(dir, `${name}.cmd`)
    fs.writeFileSync(script, body)
    fs.writeFileSync(shim, `@echo off\r\n"node" "%dp0%\\${name}-script.mjs" %*\r\n`)
    return shim
  }
  const bin = path.join(dir, name)
  fs.writeFileSync(bin, `#!${process.execPath}\n${body}`)
  fs.chmodSync(bin, 0o755)
  return bin
}

/** Creates a fake npm-installed CLI under `<baseDir>/node_modules/<pkg>/bin/<name>.mjs` with shim/symlink in `<binDir>`. */
const makeFakeNpmPackageCli = (baseDir, binDir, pkg, name, body) => {
  const pkgBinDir = path.join(baseDir, 'node_modules', ...pkg.split('/'), 'bin')
  fs.mkdirSync(pkgBinDir, { recursive: true })
  fs.mkdirSync(binDir, { recursive: true })
  const script = path.join(pkgBinDir, `${name}.mjs`)
  if (process.platform === 'win32') {
    fs.writeFileSync(script, body)
    const rel = path.relative(binDir, script).replace(/\//g, '\\')
    const shim = path.join(binDir, `${name}.cmd`)
    fs.writeFileSync(shim, `@echo off\r\n"node" "%dp0%\\${rel}" %*\r\n`)
    return { cmd: shim, script }
  }
  fs.writeFileSync(script, `#!${process.execPath}\n${body}`)
  fs.chmodSync(script, 0o755)
  const link = path.join(binDir, name)
  fs.symlinkSync(script, link)
  return { cmd: link, script }
}

test('cli-versions.mjs and codex-find.mjs distinguish global npm installs, project-local node_modules, standalone binaries and Codex overrides', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-global-npm-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  // Fake global npm prefix + root.
  const globalPrefix = path.join(root, 'global-npm')
  const globalBase = process.platform === 'win32' ? globalPrefix : path.join(globalPrefix, 'lib')
  const globalBin = process.platform === 'win32' ? globalPrefix : path.join(globalPrefix, 'bin')
  const globalRoot = path.join(globalBase, 'node_modules')
  fs.mkdirSync(globalRoot, { recursive: true })

  // Fake npm placed first on PATH that records every call and answers `root -g` / `prefix -g`.
  const fakeNpmDir = path.join(root, 'fake-npm-bin')
  const npmCallsLog = path.join(root, 'npm-calls.jsonl')
  makeFakeCli(
    fakeNpmDir,
    'npm',
    `
import fs from 'node:fs'
const args = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(npmCallsLog)}, JSON.stringify(args) + '\\n')
if (args[0] === 'root' && args[1] === '-g') {
  process.stdout.write(${JSON.stringify(globalRoot)} + '\\n')
} else if (args[0] === 'prefix' && args[1] === '-g') {
  process.stdout.write(${JSON.stringify(globalPrefix)} + '\\n')
} else {
  process.exit(1)
}
`,
  )
  const envWithFakeNpm = { ...process.env, PATH: `${fakeNpmDir}${path.delimiter}${process.env.PATH || ''}` }

  // 1. Global npm CLIs (scoped and plain).
  const globalOpencode = makeFakeNpmPackageCli(
    globalBase,
    globalBin,
    '@acme/opencode',
    'opencode',
    `process.stdout.write('opencode 2.3.2\\n')\n`,
  )
  const globalGemini = makeFakeNpmPackageCli(
    globalBase,
    globalBin,
    '@google/gemini-cli',
    'gemini',
    `process.stdout.write('0.1.0\\n')\n`,
  )

  // 2. Project-local node_modules CLI.
  const projectDir = path.join(root, 'project')
  const localPkg = makeFakeNpmPackageCli(
    projectDir,
    path.join(projectDir, 'node_modules', '.bin'),
    'opencode-ai',
    'local-oc',
    `process.stdout.write('opencode 2.1.0\\n')\n`,
  )

  // 3. Standalone CLI (not in node_modules).
  const standaloneCmd = makeFakeCli(
    path.join(root, 'standalone'),
    'copilot',
    `process.stdout.write('GitHub Copilot CLI 1.0.125.\\n')\n`,
  )

  const inFile = path.join(root, 'versions-in.json')
  const outFile = path.join(root, 'versions-out.json')
  fs.writeFileSync(
    inFile,
    JSON.stringify([
      { id: 'global-oc', command: globalOpencode.cmd, package: 'opencode-ai' },
      { id: 'global-gem', command: globalGemini.cmd, package: '@google/gemini-cli' },
      { id: 'local-oc', command: localPkg.cmd, package: 'opencode-ai' },
      { id: 'standalone', command: standaloneCmd, package: '@github/copilot' },
    ]),
  )

  const res = spawnSync(process.execPath, [cliVersionsScript, outFile, inFile, '--no-latest'], {
    encoding: 'utf8',
    timeout: 15_000,
    env: envWithFakeNpm,
  })
  assert.ifError(res.error)
  assert.equal(res.status, 0, res.stderr)
  assert.equal(fs.existsSync(inFile), false)

  const out = JSON.parse(fs.readFileSync(outFile, 'utf8'))
  assert.equal(out.results['global-oc'].viaNpm, true)
  assert.equal(out.results['global-oc'].isGlobalNpm, true)
  assert.equal(out.results['global-oc'].package, '@acme/opencode')

  assert.equal(out.results['global-gem'].viaNpm, true)
  assert.equal(out.results['global-gem'].isGlobalNpm, true)
  assert.equal(out.results['global-gem'].package, '@google/gemini-cli')

  assert.equal(out.results['local-oc'].viaNpm, true)
  assert.equal(out.results['local-oc'].isGlobalNpm, false)
  assert.equal(out.results['local-oc'].package, 'opencode-ai')

  assert.equal(out.results.standalone.viaNpm, false)
  assert.equal(out.results.standalone.isGlobalNpm, false)
  assert.equal(out.results.standalone.package, undefined)

  // `npm root -g` was queried only ONCE across all entries.
  const npmCalls = fs
    .readFileSync(npmCallsLog, 'utf8')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map(l => JSON.parse(l))
  assert.deepEqual(npmCalls, [['root', '-g']])

  // 4. codex-find.mjs with overrides: global npm, project-local npm, and standalone.
  const codexBody = `
if (process.argv[2] === '--version') process.stdout.write('codex-cli 0.177.4\\n')
else if (process.argv[2] === 'debug') process.stdout.write(JSON.stringify({ models: [{ slug: 'gpt-6.2-sol' }] }))
`
  const globalCodex = makeFakeNpmPackageCli(globalBase, globalBin, '@openai/codex', 'codex', codexBody)
  const localCodex = makeFakeNpmPackageCli(
    projectDir,
    path.join(projectDir, 'node_modules', '.bin'),
    '@openai/codex',
    'codex',
    codexBody,
  )
  const standaloneCodex = makeFakeCli(path.join(root, 'standalone-codex'), 'codex', codexBody)

  const runCodexFind = overridePath => {
    const fOut = path.join(root, `codex-out-${Math.random().toString(36).slice(2)}.json`)
    const r = spawnSync(process.execPath, [codexFindScript, fOut, '--override', overridePath, '--no-latest'], {
      encoding: 'utf8',
      timeout: 15_000,
      env: envWithFakeNpm,
    })
    assert.ifError(r.error)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(fs.readFileSync(fOut, 'utf8'))
  }

  const cfGlobal = runCodexFind(globalCodex.cmd)
  assert.equal(cfGlobal.candidates[0].path, globalCodex.cmd)
  assert.equal(cfGlobal.candidates[0].version, '0.177.4')
  assert.equal(cfGlobal.candidates[0].viaNpm, true)
  assert.equal(cfGlobal.candidates[0].isGlobalNpm, true)
  assert.equal(cfGlobal.candidates[0].package, '@openai/codex')

  const cfLocal = runCodexFind(localCodex.cmd)
  assert.equal(cfLocal.candidates[0].viaNpm, true)
  assert.equal(cfLocal.candidates[0].isGlobalNpm, false)
  assert.equal(cfLocal.candidates[0].package, '@openai/codex')

  const cfStandalone = runCodexFind(standaloneCodex)
  assert.equal(cfStandalone.candidates[0].viaNpm, false)
  assert.equal(cfStandalone.candidates[0].isGlobalNpm, false)
  assert.equal(cfStandalone.candidates[0].package, undefined)
})

test('bin/cli-update.mjs validates requests, runs exact argv without a shell, deletes in.json, handles shims/batch/timeouts and redacts secrets', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-cli-update-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const fakeBin = path.join(root, 'bin')
  const recordFile = path.join(root, 'recorded.jsonl')

  // Fake npm that records argv and checks provider env isolation.
  makeFakeCli(
    fakeBin,
    'npm',
    `
import fs from 'node:fs'
fs.appendFileSync(${JSON.stringify(recordFile)}, JSON.stringify({ bin: 'npm', argv: process.argv.slice(2), hasProviderKey: 'COPILOT_PROVIDER_API_KEY' in process.env }) + '\\n')
process.stdout.write('added 1 package\\n')
`,
  )

  // Fake self-updating CLI (handles Windows .cmd shim via makeFakeCli).
  const fakeSelf = makeFakeCli(
    fakeBin,
    'mycli',
    `
import fs from 'node:fs'
const args = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(recordFile)}, JSON.stringify({ bin: 'mycli', argv: args, hasProviderKey: 'COPILOT_PROVIDER_API_KEY' in process.env }) + '\\n')
process.stdout.write('updated ok\\n')
`,
  )

  // Fake failing CLI that leaks ANSI + secrets on stderr.
  const failingCli = makeFakeCli(
    fakeBin,
    'failcli',
    `
process.stderr.write('\\x1b[31mError: Authorization: Bearer ghp_1234567890abcdef1234567890\\n')
process.stderr.write('npm ERR! //registry.npmjs.org/:_authToken=npm_secret1234567890abcd token=sk-proj-secretkey99999999\\n')
process.stderr.write('actual failure reason: EACCES permission denied\\x1b[0m\\n')
process.exit(1)
`,
  )

  // Fake slow CLI for timeout testing.
  const slowCli = makeFakeCli(fakeBin, 'slowcli', `setInterval(() => {}, 60_000)\n`)

  const envWithFakeNpm = {
    ...process.env,
    PATH: `${fakeBin}${path.delimiter}${process.env.PATH || ''}`,
    COPILOT_PROVIDER_API_KEY: 'must-not-leak-to-updater',
  }

  const callUpdate = (payload, extraArgs = []) => {
    const id = Math.random().toString(36).slice(2)
    const inFile = path.join(root, `in-${id}.json`)
    const outFile = path.join(root, `out-${id}.json`)
    fs.writeFileSync(inFile, typeof payload === 'string' ? payload : JSON.stringify(payload))
    const r = spawnSync(process.execPath, [cliUpdateScript, outFile, inFile, ...extraArgs], {
      encoding: 'utf8',
      timeout: 15_000,
      env: envWithFakeNpm,
    })
    assert.ifError(r.error)
    assert.equal(r.status, 0, r.stderr)
    assert.equal(fs.existsSync(inFile), false, 'in.json must always be deleted immediately')
    return JSON.parse(fs.readFileSync(outFile, 'utf8'))
  }

  // 1. Valid npm update -> exact argv ['i', '-g', '@acme/fake-cli@latest'] and no raw stdout in result.
  const npmRes = callUpdate({ kind: 'npm', package: '@acme/fake-cli' })
  assert.deepEqual(npmRes, { ok: true })

  // 2. Valid self update ('update' and 'upgrade') through Windows .cmd shim / Unix script.
  assert.deepEqual(callUpdate({ kind: 'self', command: fakeSelf, arg: 'update' }), { ok: true })
  assert.deepEqual(callUpdate({ kind: 'self', command: fakeSelf, arg: 'upgrade' }), { ok: true })

  const recorded = fs
    .readFileSync(recordFile, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map(l => JSON.parse(l))
  assert.deepEqual(recorded, [
    { bin: 'npm', argv: ['i', '-g', '@acme/fake-cli@latest'], hasProviderKey: false },
    { bin: 'mycli', argv: ['update'], hasProviderKey: false },
    { bin: 'mycli', argv: ['upgrade'], hasProviderKey: false },
  ])

  // 3. Invalid package names rejected without running npm.
  for (const badPkg of ['--registry=http://evil', '-g', 'foo bar', '../evil', '@scope/', '@UPPER/pkg', '', 'pkg@1.0.0']) {
    const r = callUpdate({ kind: 'npm', package: badPkg })
    assert.equal(r.ok, false, `expected ${JSON.stringify(badPkg)} to be rejected`)
    assert.match(r.error, /Invalid npm package name/)
  }

  // 4. Invalid self arg and invalid kind rejected without running CLI.
  for (const badArg of ['install', '--version', 'update --force', '', null]) {
    const r = callUpdate({ kind: 'self', command: fakeSelf, arg: badArg })
    assert.equal(r.ok, false)
    assert.match(r.error, /Only update or upgrade is allowed/)
  }
  const badKind = callUpdate({ kind: 'shell', command: 'echo hi' })
  assert.equal(badKind.ok, false)
  assert.match(badKind.error, /Unsupported update kind/)

  // 5. Malformed JSON still deletes in.json and returns an error.
  const malformed = callUpdate('{not-json')
  assert.equal(malformed.ok, false)
  assert.match(malformed.error, /valid JSON/)

  // 6. On Windows, an arbitrary .bat / non-npm .cmd file is refused without executing it.
  if (process.platform === 'win32') {
    const marker = path.join(root, 'bat-ran.txt')
    const unsafeBat = path.join(root, 'unsafe.bat')
    fs.writeFileSync(unsafeBat, `@echo off\r\necho ran > "${marker}"\r\n`)
    const batRes = callUpdate({ kind: 'self', command: unsafeBat, arg: 'update' })
    assert.equal(batRes.ok, false)
    assert.match(batRes.error, /cannot start safely without a shell/i)
    assert.equal(fs.existsSync(marker), false)
  }

  // 7. Failure exit: ANSI stripped, secrets redacted, length capped, no raw secret leaked.
  const failRes = callUpdate({ kind: 'self', command: failingCli, arg: 'update' })
  assert.equal(failRes.ok, false)
  assert.ok(failRes.error && failRes.error.length <= 240)
  assert.equal(failRes.error.includes('\x1b'), false)
  assert.equal(failRes.error.includes('ghp_1234567890abcdef1234567890'), false)
  assert.equal(failRes.error.includes('npm_secret1234567890abcd'), false)
  assert.equal(failRes.error.includes('sk-proj-secretkey99999999'), false)
  assert.match(failRes.error, /\[redacted\]/)
  assert.match(failRes.error, /EACCES permission denied/)

  // 8. Timeout with short test override.
  const timeoutRes = callUpdate({ kind: 'self', command: slowCli, arg: 'update' }, ['--timeout', '200'])
  assert.deepEqual(timeoutRes, { ok: false, error: 'The update timed out.' })

  // Verify rejected calls did NOT invoke npm or mycli again.
  const recordedAfter = fs
    .readFileSync(recordFile, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map(l => JSON.parse(l))
  assert.equal(recordedAfter.length, 3)
})

test('watcher finds old-date rollouts by file name even with a long first line, and does not replay untouched old runs', async t => {
  const watchScript = fileURLToPath(new URL('../bin/watch.mjs', import.meta.url))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-watch-index-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const oldDir = path.join(root, 'sessions', '2020', '01', '02')
  fs.mkdirSync(oldDir, { recursive: true })
  const runsDir = path.join(root, 'runs')
  const since = Date.now() - 60_000
  const longMeta = id =>
    JSON.stringify({ type: 'session_meta', timestamp: '2020-01-02T00:00:00Z', payload: { id, cwd: 'D:\\elsewhere', instructions: 'x'.repeat(30_000) } }) + '\n'
  const msg = text => JSON.stringify({ type: 'event_msg', timestamp: new Date().toISOString(), payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm', content: [{ text }] } } }) + '\n'
  const resumed = '01a00000-0000-7000-8000-000000000001'
  const stale = '01a00000-0000-7000-8000-000000000002'
  fs.writeFileSync(path.join(oldDir, `rollout-2020-01-02T00-00-00-${resumed}.jsonl`), longMeta(resumed) + msg('resumed today'))
  const staleFile = path.join(oldDir, `rollout-2020-01-02T00-00-01-${stale}.jsonl`)
  fs.writeFileSync(staleFile, longMeta(stale) + msg('old run'))
  const old = new Date(since - 86_400_000)
  fs.utimesSync(staleFile, old, old)
  // Managed runs: one resumed, one stale, and many whose rollouts are gone.
  const ids = [resumed, stale, ...Array.from({ length: 200 }, (_, i) => `01a0ffff-0000-7000-8000-${String(i).padStart(12, '0')}`)]
  ids.forEach((id, i) => {
    fs.mkdirSync(path.join(runsDir, `run-${i}`), { recursive: true })
    fs.writeFileSync(path.join(runsDir, `run-${i}`, 'events.jsonl'), JSON.stringify({ type: 'thread.started', thread_id: id }) + '\n')
  })
  const child = spawn(process.execPath, [watchScript, path.join(root, 'sessions'), runsDir, 'C:\\src\\proj', String(since)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  })
  const events = []
  let buf = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    buf += chunk
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const l of lines) if (l.startsWith('{')) events.push(JSON.parse(l))
  })
  await new Promise(r => setTimeout(r, 1500))
  child.kill('SIGKILL')
  assert.equal(events.filter(e => e.t === 'run').length, ids.length)
  assert.deepEqual(events.filter(e => e.t === 'msg').map(e => [e.f, e.text]), [[resumed, 'resumed today']])
})

test('watcher leaves out runs another session started, in any folder, and keeps this session\'s and unowned ones', async t => {
  const watchScript = fileURLToPath(new URL('../bin/watch.mjs', import.meta.url))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-watch-owner-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const now = new Date()
  const day = path.join(root, 'sessions', String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'))
  const runsDir = path.join(root, 'runs')
  fs.mkdirSync(day, { recursive: true })
  const line = o => JSON.stringify({ timestamp: now.toISOString(), ...o }) + '\n'
  const rollout = (id, cwd) =>
    fs.writeFileSync(
      path.join(day, `rollout-${id}.jsonl`),
      line({ type: 'session_meta', payload: { id, cwd, timestamp: now.toISOString(), originator: 'codex_exec' } }) +
        line({ type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm', content: [{ text: id }] } } }),
    )
  const run = (id, thread, sessionId) => {
    fs.mkdirSync(path.join(runsDir, id), { recursive: true })
    if (sessionId) fs.writeFileSync(path.join(runsDir, id, 'meta.json'), JSON.stringify({ id, sessionId }))
    fs.writeFileSync(path.join(runsDir, id, 'events.jsonl'), JSON.stringify({ type: 'thread.started', thread_id: thread }) + '\n')
  }
  rollout('th-mine', 'D:\\elsewhere')
  run('r-mine', 'th-mine', 'SID-me')
  rollout('th-other-here', 'C:\\src\\proj')
  run('r-other-here', 'th-other-here', 'sid-you')
  rollout('th-other-away', 'D:\\elsewhere')
  run('r-other-away', 'th-other-away', 'sid-you')
  rollout('th-terminal', 'C:\\src\\proj')
  // Both sessions ran this thread: it is this session's too.
  rollout('th-both', 'D:\\elsewhere')
  run('r-both-1', 'th-both', 'sid-you')
  run('r-both-2', 'th-both', 'sid-me')
  // Asked for with Show here.
  const control = path.join(root, 'control.json')
  fs.writeFileSync(control, JSON.stringify({ threads: ['th-shown'] }))
  rollout('th-shown', 'D:\\elsewhere')
  run('r-shown', 'th-shown', 'sid-you')
  // Its rollout is there before its run folder.
  rollout('th-late', 'C:\\src\\proj')
  const scope = JSON.stringify({ roots: ['C:\\src\\proj'], ids: ['sid-me'], control })
  const child = spawn(process.execPath, [watchScript, path.join(root, 'sessions'), runsDir, scope, String(Date.now() - 60_000)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  })
  t.after(() => child.kill('SIGKILL'))
  const events = []
  let buf = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    buf += chunk
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const l of lines) if (l.startsWith('{')) events.push(JSON.parse(l))
  })
  const until = async ok => {
    for (let i = 0; i < 100 && !ok(); i++) await new Promise(r => setTimeout(r, 100))
  }
  await until(() => events.some(e => e.t === 'msg' && e.f === 'th-late'))
  run('r-late', 'th-late', 'sid-you')
  await until(() => events.some(e => e.t === 'other' && e.thread === 'th-late'))
  await new Promise(r => setTimeout(r, 1200))
  fs.appendFileSync(path.join(day, 'rollout-th-late.jsonl'), line({ type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm2', content: [{ text: 'after' }] } } }))
  await new Promise(r => setTimeout(r, 1500))
  const messages = events.filter(e => e.t === 'msg').map(e => e.text)
  assert.deepEqual([...new Set(messages)].sort(), ['th-both', 'th-late', 'th-mine', 'th-shown', 'th-terminal'])
  assert.deepEqual(events.filter(e => e.t === 'other').map(e => e.thread).sort(), ['th-late', 'th-other-away', 'th-other-here'])
  assert.deepEqual(events.filter(e => e.t === 'run').map(e => e.run).sort(), ['r-both-2', 'r-mine'])
  assert.deepEqual(events.filter(e => e.t === 'foreign').map(e => e.f), [])
})

test('the Antigravity limits reader passes on what agy usage reports, or says why it could not', t => {
  const script = fileURLToPath(new URL('../bin/agy-quota.mjs', import.meta.url))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-agy-usage-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const ask = body => {
    const js = path.join(root, 'agy.mjs')
    fs.writeFileSync(js, `#!/usr/bin/env node\n${body}`)
    let command = js
    if (process.platform === 'win32') {
      command = path.join(root, 'agy.cmd')
      fs.writeFileSync(command, '@"%_prog%" "%dp0%\\agy.mjs" %*\r\n')
    } else fs.chmodSync(js, 0o755)
    const r = spawnSync(process.execPath, [script, command], { encoding: 'utf8', timeout: 15_000 })
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  const groups = [{ name: 'Gemini Models', buckets: [{ id: 'gemini-5h', window: '5h', remaining_fraction: 0.5 }] }]
  assert.deepEqual(
    ask(`if (process.argv.slice(2).join(' ') === 'usage --json') process.stdout.write(${JSON.stringify(JSON.stringify({ status: 'SUCCESS', command: { name: 'usage', data: { groups } } }))})`),
    { quota: { groups } },
  )
  assert.deepEqual(ask("process.stderr.write('Please sign in first\\nmore'); process.exitCode = 1"), { error: 'Please sign in first' })
  assert.match(ask("process.stderr.write('unknown command usage'); process.exitCode = 1").error, /update it with agy update/)
  assert.match(ask("process.stdout.write('{}')").error, /does not know/)
})

test("watcher waits for a run's record it can't read yet, and reads a thread from the start when it becomes this session's", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-deck-watch-record-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const now = new Date()
  const day = path.join(root, 'sessions', String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'))
  const runsDir = path.join(root, 'runs')
  fs.mkdirSync(day, { recursive: true })
  const line = o => JSON.stringify({ timestamp: now.toISOString(), ...o }) + '\n'
  const rollout = id => {
    const file = path.join(day, `rollout-${id}.jsonl`)
    fs.writeFileSync(
      file,
      line({ type: 'session_meta', payload: { id, cwd: 'D:\\elsewhere', timestamp: now.toISOString() } }) +
        line({ type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'm', content: [{ text: id }] } } }),
    )
    return fs.statSync(file).size
  }
  const run = (id, thread, meta) => {
    fs.mkdirSync(path.join(runsDir, id), { recursive: true })
    fs.writeFileSync(path.join(runsDir, id, 'meta.json'), meta)
    fs.writeFileSync(path.join(runsDir, id, 'events.jsonl'), JSON.stringify({ type: 'thread.started', thread_id: thread }) + '\n')
  }
  rollout('th-half')
  run('r-half', 'th-half', '{"sessionId":"sid-y')
  const size = rollout('th-later')
  run('r-later-1', 'th-later', JSON.stringify({ sessionId: 'sid-you' }))
  const scope = JSON.stringify({ roots: ['C:\\src\\proj'], ids: ['sid-me'] })
  const child = spawn(process.execPath, [watcher, path.join(root, 'sessions'), runsDir, scope, String(Date.now() - 60_000), JSON.stringify({ 'th-later': size })], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  })
  t.after(() => child.kill('SIGKILL'))
  const events = []
  let buf = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    buf += chunk
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const l of lines) if (l.startsWith('{')) events.push(JSON.parse(l))
  })
  const until = async ok => {
    for (let i = 0; i < 100 && !ok(); i++) await new Promise(r => setTimeout(r, 100))
  }
  await until(() => events.some(e => e.t === 'other' && e.thread === 'th-later'))
  assert.equal(events.some(e => e.run === 'r-half' || e.thread === 'th-half'), false)
  fs.writeFileSync(path.join(runsDir, 'r-half', 'meta.json'), JSON.stringify({ sessionId: 'sid-you' }))
  run('r-later-2', 'th-later', JSON.stringify({ sessionId: 'sid-me' }))
  await until(() => events.some(e => e.t === 'other' && e.thread === 'th-half') && events.some(e => e.t === 'msg'))
  assert.deepEqual(events.filter(e => e.t === 'msg').map(e => e.text), ['th-later'])
  assert.deepEqual(events.filter(e => e.t === 'other').map(e => e.thread).sort(), ['th-half', 'th-later'])
  assert.deepEqual(events.filter(e => e.t === 'run').map(e => e.run), ['r-later-2'])
})
