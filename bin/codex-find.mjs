// agent-deck Codex finder: lists every Codex CLI on this machine with its version,
// install info (viaNpm / isGlobalNpm / package) and model list, plus the newest version
// published on npm, so the mod can start the newest.
//
//   node codex-find.mjs <out.json> [--override <path>] [--no-latest] [--update]
//
// Looks in: the override (only that, when given), every `codex` on PATH, npm's global
// folder, the standalone install (%LOCALAPPDATA%\Programs\OpenAI\Codex\bin) and WinGet.
// Writes { override?, candidates: [{ path, version?, models?, viaNpm?, isGlobalNpm?, package?, error? }], latest?, updated?, error? }.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  execArgv,
  inspectNpmInstall,
  isFile,
  isMainModule,
  launchArgv,
  npmGlobalPrefix,
  npmGlobalRoot,
  resolvedBinaryOf,
  runNpm,
} from './launch.mjs'

const isWindows = process.platform === 'win32'

/** Runs a program without a shell; resolves with its stdout, or rejects with its last stderr line. */
const run = (command, args, timeout) => {
  let full
  try {
    full = launchArgv(command, args)
  } catch (e) {
    return Promise.reject(e)
  }
  return execArgv(full, { timeout, maxBuffer: 16 * 1024 * 1024 })
    .then(r => r.stdout)
    .catch(err => {
      throw new Error(String(err.stderr || err.message).trim().split(/\r?\n/).pop() || err.message)
    })
}

/** Every codex program on PATH; on Windows the .exe and .cmd files (the bare `codex` is a sh script). */
const onPath = () => {
  const names = isWindows ? ['codex.exe', 'codex.cmd'] : ['codex']
  const found = []
  for (const folder of (process.env.PATH || '').split(path.delimiter)) {
    if (!folder) continue
    for (const n of names) if (isFile(path.join(folder, n))) found.push(path.join(folder, n))
  }
  return found
}

const prefixFromRoot = globalRoot => {
  if (!globalRoot) return undefined
  if (path.basename(globalRoot).toLowerCase() !== 'node_modules') return undefined
  const parent = path.dirname(globalRoot)
  if (isWindows) return parent
  return path.basename(parent) === 'lib' ? path.dirname(parent) : undefined
}

const parseVersion = text => text.match(/(\d+\.\d+\.\d+(?:-[\w.]+)?)/)?.[1]

const describe = async (file, globalRoot) => {
  const c = { path: file }
  let full
  try {
    full = launchArgv(file, ['--version'])
  } catch (e) {
    c.error = String(e?.message ?? e).slice(0, 200)
    return c
  }
  const candidate = resolvedBinaryOf(full, 1)
  const resolvedPath = isFile(candidate) ? candidate : undefined
  const install = inspectNpmInstall(resolvedPath, globalRoot)
  c.viaNpm = install.viaNpm
  c.isGlobalNpm = install.isGlobalNpm
  if (install.package) c.package = install.package

  try {
    const { stdout } = await execArgv(full, { timeout: 15_000, maxBuffer: 16 * 1024 * 1024 })
    c.version = parseVersion(stdout)
    if (!c.version) c.error = 'printed no version'
  } catch (e) {
    const line = String(e?.stderr || e?.message || e).trim().split(/\r?\n/).pop()
    c.error = String(line || e?.message || e).slice(0, 200)
    return c
  }
  try {
    const j = JSON.parse(await run(file, ['debug', 'models'], 20_000))
    const list = Array.isArray(j) ? j : (j.models ?? [])
    c.models = list.map(m => m?.slug).filter(s => typeof s === 'string')
  } catch {}
  return c
}

export const findCodexBins = async (opts = {}) => {
  const { override, noLatest = false, update = false } = opts
  const npmOpts = opts.npmCommand ? { npmCommand: opts.npmCommand } : {}
  const out = {}
  if (update) {
    try {
      await runNpm(['i', '-g', '@openai/codex@latest'], 300_000, npmOpts)
      out.updated = true
    } catch (e) {
      out.updateError = String(e?.stderr || e?.message || e).trim().split(/\r?\n/).pop()?.slice(0, 300) || String(e?.message ?? e).slice(0, 300)
    }
  }
  const globalRoot = opts.globalRoot !== undefined ? opts.globalRoot : await npmGlobalRoot(20_000, npmOpts)
  let files
  if (override) {
    out.override = override
    files = [override]
  } else {
    files = onPath()
    const prefix =
      prefixFromRoot(globalRoot) ??
      (await npmGlobalPrefix(20_000, npmOpts)) ??
      (isWindows && process.env.APPDATA ? path.join(process.env.APPDATA, 'npm') : undefined)
    if (prefix) files.push(isWindows ? path.join(prefix, 'codex.cmd') : path.join(prefix, 'bin', 'codex'))
    const local = process.env.LOCALAPPDATA
    if (local) {
      files.push(path.join(local, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'))
      files.push(path.join(local, 'Microsoft', 'WinGet', 'Links', 'codex.exe'))
    }
    if (!isWindows) {
      for (const d of [path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin']) files.push(path.join(d, 'codex'))
    }
  }
  const seen = new Set()
  const unique = []
  for (const f of files) {
    if (!isFile(f)) {
      if (f === override) unique.push(f)
      continue
    }
    let key = f
    try {
      key = fs.realpathSync(f)
    } catch {}
    key = isWindows ? key.toLowerCase() : key
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(f)
  }
  const latest = noLatest ? undefined : runNpm(['view', '@openai/codex', 'version'], 20_000, npmOpts).catch(() => undefined)
  out.candidates = await Promise.all(unique.map(f => (isFile(f) ? describe(f, globalRoot) : { path: f, error: 'no such file' })))
  const l = await latest
  if (l) out.latest = parseVersion(l)
  return out
}

if (isMainModule(import.meta.url)) {
  const argv = process.argv.slice(2)
  const outFile = argv[0]
  if (!outFile) {
    process.stderr.write('usage: node codex-find.mjs <out.json> [--override <path>] [--no-latest] [--update]\n')
    process.exit(2)
  }
  const flag = name => argv.includes(name)
  const overrideAt = argv.indexOf('--override')
  const override = overrideAt > 0 ? argv[overrideAt + 1] : undefined

  findCodexBins({ override, noLatest: flag('--no-latest'), update: flag('--update') })
    .then(out => fs.writeFileSync(outFile, JSON.stringify(out)))
    .catch(e => fs.writeFileSync(outFile, JSON.stringify({ candidates: [], error: String(e?.message ?? e) })))
}
