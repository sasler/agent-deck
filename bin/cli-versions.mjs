// agent-deck CLI version checker: reads installed versions of harness CLIs and,
// where a package is known (detected from node_modules or given by the preset),
// asks npm for the latest published version.
//
//   node cli-versions.mjs <out.json> <in.json> [--no-latest]
//
// Reads entries [{ id, command, package? }] from <in.json>, deletes <in.json>
// immediately after reading it, runs `<command> --version` via launchArgv (no shell,
// 15s timeout each, in parallel), detects npm installs from node_modules/<pkg>,
// and queries `npm view <pkg> version` (20s timeout, deduplicated by package).
// Writes { at, results: { [id]: { version?, path?, viaNpm?, package?, latest?, error? } } }.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { launchArgv } from './launch.mjs'

const isWindows = process.platform === 'win32'
const VERSION_TIMEOUT_MS = 15_000
const NPM_TIMEOUT_MS = 20_000
const ANSI_RE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g

const isFile = p => {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

const safeRealpath = p => {
  try {
    return fs.realpathSync(p)
  } catch {
    return undefined
  }
}

/** Extracts the first x.y or x.y.z (with optional pre-release tag) version from CLI output. */
export const parseCliVersion = text => {
  const clean = String(text ?? '').replace(ANSI_RE, '')
  return clean.match(/(?:^|[^\w.])v?(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/)?.[1]
}

/**
 * Extracts the npm package name when `filePath` lies under a `node_modules/<pkg>` folder
 * (supporting scoped `@scope/pkg` and skipping dot-folders like `.bin` or `.pnpm`).
 */
export const npmPackageFromPath = filePath => {
  if (!filePath) return undefined
  const parts = String(filePath).replace(/\\/g, '/').split('/')
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].toLowerCase() !== 'node_modules') continue
    const next = parts[i + 1]
    if (!next || next.startsWith('.')) continue
    if (next.startsWith('@')) {
      const scoped = parts[i + 2]
      if (scoped && !scoped.startsWith('.')) return `${next}/${scoped}`
      continue
    }
    return next
  }
  return undefined
}

/** Runs an already-resolved argv without a shell; resolves with stdout and stderr. */
const execArgv = (full, timeout) =>
  new Promise((resolve, reject) => {
    execFile(full[0], full.slice(1), { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const lines = String(stderr || err.message)
          .trim()
          .split(/\r?\n/)
          .map(l => l.trim())
          .filter(Boolean)
        return reject(new Error(lines.at(-1) || err.message))
      }
      resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
    })
  })

/** Runs a program without a shell via launchArgv; resolves with stdout. */
const run = (command, args, timeout) => {
  let full
  try {
    full = launchArgv(command, args)
  } catch (e) {
    return Promise.reject(e)
  }
  return execArgv(full, timeout).then(r => r.stdout)
}

/** npm itself: its CLI script run with this node, since Node's npm.cmd is not a plain shim. */
const npm = (args, timeout) => {
  const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  return isFile(cli) ? run(process.execPath, [cli, ...args], timeout) : run('npm', args, timeout)
}

/** Checks installed version and latest published npm version for a list of CLI entries. */
export const checkCliVersions = async (entries, opts = {}) => {
  const noLatest = !!opts.noLatest
  const latestCache = new Map()
  const fetchLatest = pkg => {
    if (noLatest || !pkg) return Promise.resolve(undefined)
    if (!latestCache.has(pkg)) {
      latestCache.set(
        pkg,
        npm(['view', pkg, 'version'], NPM_TIMEOUT_MS)
          .then(out => parseCliVersion(out))
          .catch(() => undefined),
      )
    }
    return latestCache.get(pkg)
  }

  const results = {}
  const list = Array.isArray(entries) ? entries : []

  await Promise.all(
    list.map(async entry => {
      if (!entry || typeof entry.id !== 'string' || !entry.id) return
      const id = entry.id
      const command = typeof entry.command === 'string' ? entry.command.trim() : ''
      const presetPkg = typeof entry.package === 'string' && entry.package.trim() ? entry.package.trim() : undefined
      if (!command) {
        results[id] = { error: 'no command configured' }
        return
      }

      let full
      try {
        full = launchArgv(command, ['--version'])
      } catch (e) {
        results[id] = { error: String(e?.message ?? e).slice(0, 200) }
        return
      }

      // launchArgv returns [exe, '--version'] or [nodeExe, scriptTarget, '--version'].
      const candidate = full.length >= 3 ? full[1] : full[0]
      const resolvedPath = isFile(candidate) ? candidate : undefined
      const real = resolvedPath ? safeRealpath(resolvedPath) : undefined
      const npmPkg = npmPackageFromPath(resolvedPath) ?? npmPackageFromPath(real)
      const viaNpm = !!npmPkg
      const pkg = npmPkg ?? presetPkg

      // Kick off npm view in parallel with `--version` when the binary exists on disk.
      const latestPromise = resolvedPath && pkg ? fetchLatest(pkg) : Promise.resolve(undefined)

      const out = {}
      if (resolvedPath) out.path = resolvedPath
      out.viaNpm = viaNpm
      if (pkg) out.package = pkg

      try {
        const { stdout, stderr } = await execArgv(full, VERSION_TIMEOUT_MS)
        const version = parseCliVersion(stdout) ?? parseCliVersion(stderr)
        if (version) out.version = version
        else out.error = 'printed no version'
      } catch (e) {
        out.error = String(e?.message ?? e).slice(0, 200)
      }

      const latest = await latestPromise
      if (latest) out.latest = latest
      results[id] = out
    }),
  )

  return { at: Date.now(), results }
}

const realPath = p => {
  const resolved = path.resolve(p)
  try {
    return fs.realpathSync(resolved)
  } catch {
    return resolved
  }
}

/** True when this file was invoked directly, also through a symlink or Windows directory junction. */
const isMain = () => {
  if (!process.argv[1]) return false
  const a = realPath(process.argv[1])
  const b = realPath(fileURLToPath(import.meta.url))
  return isWindows ? a.toLowerCase() === b.toLowerCase() : a === b
}

if (isMain()) {
  const argv = process.argv.slice(2)
  const outFile = argv[0]
  const inFile = argv[1]
  if (!outFile || !inFile) {
    process.stderr.write('usage: node cli-versions.mjs <out.json> <in.json> [--no-latest]\n')
    process.exit(2)
  }
  const noLatest = argv.includes('--no-latest')
  let text
  let readError
  try {
    text = fs.readFileSync(inFile, 'utf8')
  } catch (e) {
    readError = String(e?.message ?? e)
  }
  try {
    fs.rmSync(inFile, { force: true })
  } catch {}

  const writeOut = obj => fs.writeFileSync(outFile, JSON.stringify(obj))
  if (readError) {
    writeOut({ at: Date.now(), results: {}, error: `could not read input file: ${readError}` })
    process.exit(0)
  }
  let parsed
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    writeOut({ at: Date.now(), results: {}, error: 'input file is not valid JSON' })
    process.exit(0)
  }
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : []
  checkCliVersions(entries, { noLatest })
    .then(writeOut)
    .catch(e => writeOut({ at: Date.now(), results: {}, error: String(e?.message ?? e) }))
}
