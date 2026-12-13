// How agent-deck starts a CLI without a shell, shared by run.mjs, models.mjs,
// cli-versions.mjs, codex-find.mjs and cli-update.mjs.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const isWindows = process.platform === 'win32'

export const isFile = p => {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

export const safeRealpath = p => {
  try {
    return fs.realpathSync(p)
  } catch {
    return undefined
  }
}

/** True when this file was invoked directly, also through a symlink or Windows directory junction. */
export const isMainModule = metaUrl => {
  if (!process.argv[1]) return false
  const norm = p => {
    const resolved = path.resolve(p)
    return safeRealpath(resolved) ?? resolved
  }
  const a = norm(process.argv[1])
  const b = norm(fileURLToPath(metaUrl))
  return isWindows ? a.toLowerCase() === b.toLowerCase() : a === b
}

/** Validates a plain or scoped npm package name (no spaces, flags, or path traversal). */
export const isValidNpmPackageName = pkg => {
  if (typeof pkg !== 'string') return false
  if (pkg.length === 0 || pkg.length > 214) return false
  if (pkg.includes('..')) return false
  return /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(pkg)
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

/** True when `filePath` is strictly inside `dirPath` (comparing realpaths, case-insensitive on Windows). */
export const isPathInsideDir = (filePath, dirPath) => {
  if (!filePath || !dirPath) return false
  const norm = p => {
    const resolved = safeRealpath(p) ?? path.resolve(p)
    return isWindows ? resolved.toLowerCase() : resolved
  }
  const rel = path.relative(norm(dirPath), norm(filePath))
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel)
}

/**
 * Inspects a resolved CLI binary/script path against npm's global `node_modules` root.
 * Reports whether it lives in a `node_modules` folder (`viaNpm`), whether it is verified
 * inside npm's global install directory (`isGlobalNpm`), and the detected package name.
 */
export const inspectNpmInstall = (resolvedPath, globalRoot) => {
  if (!resolvedPath) return { viaNpm: false, isGlobalNpm: false }
  const real = safeRealpath(resolvedPath)
  const target = real ?? resolvedPath
  const inGlobal = !!globalRoot && isPathInsideDir(target, globalRoot)
  let pkg
  if (inGlobal) {
    const normRoot = safeRealpath(globalRoot) ?? path.resolve(globalRoot)
    const normTarget = safeRealpath(target) ?? path.resolve(target)
    const rel = path.relative(normRoot, normTarget)
    pkg = npmPackageFromPath(path.join('node_modules', rel))
  }
  if (!pkg) pkg = npmPackageFromPath(resolvedPath) ?? npmPackageFromPath(real)
  const viaNpm = !!pkg
  const isGlobalNpm = inGlobal && !!pkg && isValidNpmPackageName(pkg)
  return pkg ? { viaNpm, isGlobalNpm, package: pkg } : { viaNpm, isGlobalNpm }
}

/** Extracts the CLI executable or shim target script from a `launchArgv(cmd, args)` result. */
export const resolvedBinaryOf = (full, argCount = 0) => {
  const prefixLen = full.length - argCount
  return prefixLen >= 2 ? full[1] : full[0]
}

/** An explicitly configured Copilot harness must not inherit another provider's credentials or key command. */
export const launchEnv = (extra = {}, isolateProvider = false) => {
  const env = { ...process.env }
  if (isolateProvider) {
    for (const key of Object.keys(env)) if (key.toUpperCase().startsWith('COPILOT_PROVIDER_')) delete env[key]
  }
  return { ...env, ...extra }
}

/** Finds a command on PATH the way a shell would, extensions included on Windows. */
const which = name => {
  if (/[\\/]/.test(name)) return isFile(name) ? name : undefined
  const exts = isWindows ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').concat('.PS1', '') : ['']
  for (const folder of (process.env.PATH || '').split(path.delimiter)) {
    if (!folder) continue
    for (const ext of exts) {
      const full = path.join(folder, name + ext.toLowerCase())
      if (isFile(full)) return full
    }
  }
  return undefined
}

/**
 * An npm-style .cmd shim's target: the script (run with node) or program it hands its
 * arguments to, read from its last line, e.g. `"%_prog%" "%dp0%\node_modules\x\bin\x" %*`.
 */
const shimTarget = file => {
  const text = fs.readFileSync(file, 'utf8')
  const m = text.match(/"%~?dp0%?\\?([^"%]+)"\s+%\*/)
  if (!m) return undefined
  const target = path.join(path.dirname(file), m[1])
  if (!fs.existsSync(target)) return undefined
  const isNode = /"%_prog%"|\bnode(\.exe)?"?\s/i.test(text)
  const ext = path.extname(target).toLowerCase()
  if (ext === '.exe' || ext === '.com') return [target]
  if (isNode || ext === '.js' || ext === '.mjs' || ext === '.cjs' || ext === '') {
    const local = path.join(path.dirname(file), 'node.exe')
    return [fs.existsSync(local) ? local : process.execPath, target]
  }
  return undefined
}

/**
 * The argv to start, always without a shell: cmd.exe would expand %VARS% inside the
 * prompt and PowerShell's argument forwarding mangles quotes. An .exe starts directly;
 * an npm .cmd shim starts as the node script it wraps; any other batch file is refused.
 */
export const launchArgv = (command, args) => {
  const found = which(command)
  if (!found) return [command, ...args]
  if (!isWindows) return [found, ...args]
  const ext = path.extname(found).toLowerCase()
  if (ext === '.exe' || ext === '.com' || ext === '') return [found, ...args]
  const base = ext === '.ps1' ? found.slice(0, -ext.length) : found
  for (const shim of [found, `${base}.cmd`]) {
    if (!/\.(cmd|bat)$/i.test(shim) || !fs.existsSync(shim)) continue
    const target = shimTarget(shim)
    if (target) return [...target, ...args]
  }
  throw new Error(
    `${found} is a ${ext} script agent-deck cannot start safely without a shell. ` +
      'Point the harness command at the program itself (an .exe, or the node script an npm shim runs).',
  )
}

/**
 * Resolves `npm` into a no-shell argv. Prefers a PATH `npm` (resolving sibling `npm-cli.js`
 * next to Node's `npm.cmd` on Windows, or a plain shim / executable), falling back to
 * `npm-cli.js` beside `process.execPath`.
 */
export const npmArgv = (args, opts = {}) => {
  if (opts.npmCommand) return launchArgv(opts.npmCommand, args)
  const found = which('npm')
  if (found) {
    const siblingCli = path.join(path.dirname(found), 'node_modules', 'npm', 'bin', 'npm-cli.js')
    if (isFile(siblingCli)) return [process.execPath, siblingCli, ...args]
    try {
      return launchArgv(found, args)
    } catch (err) {
      const nodeCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
      if (isFile(nodeCli)) return [process.execPath, nodeCli, ...args]
      throw err
    }
  }
  const nodeCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  if (isFile(nodeCli)) return [process.execPath, nodeCli, ...args]
  return launchArgv('npm', args)
}

/** Runs an already-resolved argv without a shell; resolves with `{ stdout, stderr }`. */
export const execArgv = (full, opts = {}) =>
  new Promise((resolve, reject) => {
    const { timeout, maxBuffer = 4 * 1024 * 1024, env } = opts
    execFile(full[0], full.slice(1), { timeout, windowsHide: true, maxBuffer, env }, (err, stdout, stderr) => {
      const out = String(stdout ?? '')
      const errOut = String(stderr ?? '')
      if (err) {
        const wrapped = new Error(err.message)
        wrapped.code = err.code
        wrapped.signal = err.signal
        wrapped.killed = !!err.killed
        wrapped.stdout = out
        wrapped.stderr = errOut
        return reject(wrapped)
      }
      resolve({ stdout: out, stderr: errOut })
    })
  })

/** Runs `npm` without a shell via `npmArgv`; resolves with stdout. */
export const runNpm = (args, timeout = 20_000, opts = {}) => {
  let full
  try {
    full = npmArgv(args, opts)
  } catch (e) {
    return Promise.reject(e)
  }
  return execArgv(full, { timeout, maxBuffer: opts.maxBuffer, env: opts.env }).then(r => r.stdout)
}

/** Asks `npm prefix -g` without a shell; returns the trimmed prefix path or undefined. */
export const npmGlobalPrefix = async (timeout = 20_000, opts = {}) => {
  try {
    const out = (await runNpm(['prefix', '-g'], timeout, opts)).trim()
    return out || undefined
  } catch {
    return undefined
  }
}

/**
 * Asks `npm root -g` without a shell (falling back to `npm prefix -g` + node_modules);
 * returns the global `node_modules` directory or undefined if npm cannot answer.
 */
export const npmGlobalRoot = async (timeout = 20_000, opts = {}) => {
  try {
    const out = (await runNpm(['root', '-g'], timeout, opts)).trim()
    if (out) return out
  } catch {}
  const prefix = await npmGlobalPrefix(timeout, opts)
  if (!prefix) return undefined
  return isWindows ? path.join(prefix, 'node_modules') : path.join(prefix, 'lib', 'node_modules')
}
