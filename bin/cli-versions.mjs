// agent-deck CLI version checker: reads installed versions of harness CLIs and,
// where a package is known (detected from node_modules or given by the preset),
// asks npm for the latest published version. Also verifies whether each resolved
// CLI lives in npm's global install directory (`isGlobalNpm`).
//
//   node cli-versions.mjs <out.json> <in.json> [--no-latest]
//
// Reads entries [{ id, command, package? }] from <in.json>, deletes <in.json>
// immediately after reading it, runs `<command> --version` via launchArgv (no shell,
// 15s timeout each, in parallel), detects npm installs from node_modules/<pkg>,
// verifies global npm root once via `npm root -g` / `npm prefix -g` (no shell),
// and queries `npm view <pkg> version` (20s timeout, deduplicated by package).
// Writes { at, results: { [id]: { version?, path?, viaNpm?, isGlobalNpm?, package?, latest?, error? } } }.
import fs from 'node:fs'

import {
  execArgv,
  inspectNpmInstall,
  isFile,
  isMainModule,
  launchArgv,
  npmGlobalRoot,
  npmPackageFromPath,
  resolvedBinaryOf,
  runNpm,
  safeRealpath,
} from './launch.mjs'

export { npmPackageFromPath }

const VERSION_TIMEOUT_MS = 15_000
const NPM_TIMEOUT_MS = 20_000
const ANSI_RE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g

/** Extracts the first x.y or x.y.z (with optional pre-release tag) version from CLI output. */
export const parseCliVersion = text => {
  const clean = String(text ?? '').replace(ANSI_RE, '')
  return clean.match(/(?:^|[^\w.])v?(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/)?.[1]
}

const lastLineError = err => {
  const lines = String(err?.stderr || err?.message || err)
    .trim()
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
  return (lines.at(-1) || String(err?.message ?? err)).slice(0, 200)
}

/** Checks installed version, global-npm install info, and latest published npm version for a list of CLI entries. */
export const checkCliVersions = async (entries, opts = {}) => {
  const noLatest = !!opts.noLatest
  const npmOpts = opts.npmCommand ? { npmCommand: opts.npmCommand } : {}
  const latestCache = new Map()
  const fetchLatest = pkg => {
    if (noLatest || !pkg) return Promise.resolve(undefined)
    if (!latestCache.has(pkg)) {
      latestCache.set(
        pkg,
        runNpm(['view', pkg, 'version'], NPM_TIMEOUT_MS, npmOpts)
          .then(out => parseCliVersion(out))
          .catch(() => undefined),
      )
    }
    return latestCache.get(pkg)
  }

  let globalRootPromise
  const getGlobalRoot = () => {
    if (opts.globalRoot !== undefined) return Promise.resolve(opts.globalRoot)
    if (!globalRootPromise) globalRootPromise = npmGlobalRoot(NPM_TIMEOUT_MS, npmOpts)
    return globalRootPromise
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

      const candidate = resolvedBinaryOf(full, 1)
      const resolvedPath = isFile(candidate) ? candidate : undefined
      const real = resolvedPath ? safeRealpath(resolvedPath) : undefined
      const mightBeNpm = !!(resolvedPath && (npmPackageFromPath(resolvedPath) ?? npmPackageFromPath(real)))

      // Start `--version` immediately while resolving npm global root (at most once across all entries).
      const versionPromise = execArgv(full, { timeout: VERSION_TIMEOUT_MS })
      const globalRoot = mightBeNpm ? await getGlobalRoot() : undefined
      const install = inspectNpmInstall(resolvedPath, globalRoot)
      const lookupPkg = install.package ?? presetPkg

      const latestPromise = resolvedPath && lookupPkg ? fetchLatest(lookupPkg) : Promise.resolve(undefined)

      const out = {}
      if (resolvedPath) out.path = resolvedPath
      out.viaNpm = install.viaNpm
      out.isGlobalNpm = install.isGlobalNpm
      if (install.package) out.package = install.package

      try {
        const { stdout, stderr } = await versionPromise
        const version = parseCliVersion(stdout) ?? parseCliVersion(stderr)
        if (version) out.version = version
        else out.error = 'printed no version'
      } catch (e) {
        out.error = lastLineError(e)
      }

      const latest = await latestPromise
      if (latest) out.latest = latest
      results[id] = out
    }),
  )

  return { at: Date.now(), results }
}

if (isMainModule(import.meta.url)) {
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
