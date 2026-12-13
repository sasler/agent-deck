// agent-deck CLI updater: runs a single validated CLI update without a shell and
// writes a small sanitized JSON result `{ ok, error? }`.
//
//   node cli-update.mjs <out.json> <in.json> [--timeout <ms>]
//
// Reads one request from <in.json>, deletes <in.json> immediately after reading it,
// validates it against strict rules (only `{ kind: 'npm', package }` or
// `{ kind: 'self', command, arg: 'update' | 'upgrade' }`), builds a fixed argv itself,
// runs it via launchArgv / execFile with no shell (5-minute timeout by default), and
// writes `{ ok: true }` or `{ ok: false, error }` with ANSI stripped and secrets redacted.
import fs from 'node:fs'

import {
  execArgv,
  isMainModule,
  isValidNpmPackageName,
  launchArgv,
  launchEnv,
  npmArgv,
} from './launch.mjs'

export const UPDATE_TIMEOUT_MS = 300_000
const ERROR_MAX_CHARS = 240
const ALLOWED_SELF_ARGS = new Set(['update', 'upgrade'])

const ANSI_RE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g
const CRED_FIELD_PART =
  '(?:[A-Za-z0-9_-]*(?:api[-_]?key|[-_]token|[-_]secret|[-_]password|[-_]passwd)|(?:x-)?(?:api[-_]?key|authorization|access[-_]?token|refresh[-_]?token|auth[-_]?token|id[-_]?token|bearer[-_]?token|client[-_]?secret|api[-_]?secret|_authToken|_auth|token|secret|password|passwd))'
const JSON_CRED_RE = new RegExp(`"(${CRED_FIELD_PART})"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, 'gi')
const KV_CRED_RE = new RegExp(
  `(?:^|[\\s:,;&?(])(${CRED_FIELD_PART})\\s*=\\s*(?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|[^\\s&;,'"\`)\\]}]+)`,
  'gi',
)
const HEADER_CRED_RE = new RegExp(
  `\\b(${CRED_FIELD_PART})\\s*:\\s*(?:(?:Bearer|Basic|Token)\\s+)?(?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|[^\\s,;'"\`)\\]}]+)`,
  'gi',
)
const BEARER_SECRET_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi
const PREFIXED_SECRET_RE =
  /\b(?:sk-[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)*|gh[pousr]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{8,}|glpat-[A-Za-z0-9._-]{8,}|npm_[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)*|AIza[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g
const LONG_HEX_RE = /\b[0-9a-fA-F]{32,}\b/g
const LONG_TOKEN_RE = /(?<![:/\\A-Za-z0-9_+-])([A-Za-z0-9+/_-]{32,}={0,2})(?![A-Za-z0-9+/_=-])/g
const NOISE_LINE_RE = /^(?:at\s+\S|Node\.js\s+v\d|[\^~]+$)/

/** Strips ANSI escapes, redacts tokens/keys/credentials, picks the last meaningful lines and caps length. */
export const sanitizeUpdateError = (raw, maxChars = ERROR_MAX_CHARS) => {
  const clean = String(raw ?? '').replace(ANSI_RE, '')
  const redact = text =>
    text
      .replace(JSON_CRED_RE, '"$1": "[redacted]"')
      .replace(KV_CRED_RE, (full, key) => {
        const lead = full.slice(0, full.indexOf(key))
        return `${lead}${key}=[redacted]`
      })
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

  const all = clean
    .split(/\r?\n/)
    .map(line => {
      const parts = line
        .split('\r')
        .map(p => p.trim())
        .filter(Boolean)
      return (parts.at(-1) ?? '').replace(/\s+/g, ' ')
    })
    .filter(Boolean)
  if (!all.length) return ''
  const meaningful = all.filter(l => !NOISE_LINE_RE.test(l))
  const lines = (meaningful.length ? meaningful : all).map(redact)
  const picked = []
  let len = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]
    const extra = picked.length ? line.length + 1 : line.length
    if (picked.length > 0 && len + extra > maxChars) break
    picked.unshift(line)
    len += extra
    if (picked.length >= 3) break
  }
  const joined = picked.join(' ')
  return joined.length <= maxChars ? joined : `${joined.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

/** Validates an update request and returns the exact no-shell argv to run, or `{ error }`. */
export const buildUpdateArgv = (request, opts = {}) => {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    return { error: 'Invalid update request.' }
  }
  if (request.kind === 'npm') {
    const pkg = request.package
    if (!isValidNpmPackageName(pkg)) {
      return { error: 'Invalid npm package name.' }
    }
    try {
      return { argv: npmArgv(['i', '-g', `${pkg}@latest`], opts) }
    } catch (e) {
      return { error: sanitizeUpdateError(e?.message ?? e) || 'Could not start npm.' }
    }
  }
  if (request.kind === 'self') {
    const command = typeof request.command === 'string' ? request.command.trim() : ''
    const arg = request.arg
    if (!command) return { error: 'No command configured for this update.' }
    if (typeof arg !== 'string' || !ALLOWED_SELF_ARGS.has(arg)) {
      return { error: 'Only update or upgrade is allowed.' }
    }
    try {
      return { argv: launchArgv(command, [arg]) }
    } catch (e) {
      return { error: sanitizeUpdateError(e?.message ?? e) || 'Could not start the CLI updater.' }
    }
  }
  return { error: 'Unsupported update kind.' }
}

/** Runs a validated CLI update request without a shell and returns `{ ok: true }` or `{ ok: false, error }`. */
export const runCliUpdate = async (request, opts = {}) => {
  const built = buildUpdateArgv(request, opts)
  if ('error' in built) return { ok: false, error: built.error }
  const timeout =
    typeof opts.timeoutMs === 'number' && Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0
      ? Math.min(Math.max(50, Math.floor(opts.timeoutMs)), UPDATE_TIMEOUT_MS)
      : UPDATE_TIMEOUT_MS
  try {
    await execArgv(built.argv, {
      timeout,
      maxBuffer: 4 * 1024 * 1024,
      env: launchEnv({}, true),
    })
    return { ok: true }
  } catch (e) {
    if (e?.killed || e?.signal === 'SIGTERM' || /timed?\s*out/i.test(String(e?.message ?? ''))) {
      return { ok: false, error: 'The update timed out.' }
    }
    const detail = sanitizeUpdateError(e?.stderr) || sanitizeUpdateError(e?.stdout) || sanitizeUpdateError(e?.message)
    if (detail) return { ok: false, error: detail }
    const code = typeof e?.code === 'number' ? e.code : '?'
    return { ok: false, error: `The updater exited with code ${code}.` }
  }
}

if (isMainModule(import.meta.url)) {
  const argv = process.argv.slice(2)
  const outFile = argv[0]
  const inFile = argv[1]
  if (!outFile || !inFile) {
    process.stderr.write('usage: node cli-update.mjs <out.json> <in.json> [--timeout <ms>]\n')
    process.exit(2)
  }
  const timeoutAt = argv.indexOf('--timeout')
  const timeoutMs = timeoutAt > 1 ? Number.parseInt(argv[timeoutAt + 1] ?? '', 10) : undefined

  let text
  let readError
  try {
    text = fs.readFileSync(inFile, 'utf8')
  } catch (e) {
    readError = sanitizeUpdateError(e?.message ?? e)
  }
  try {
    fs.rmSync(inFile, { force: true })
  } catch {}

  const writeOut = obj => fs.writeFileSync(outFile, JSON.stringify(obj))
  if (readError) {
    writeOut({ ok: false, error: `Could not read the update request: ${readError}` })
    process.exit(0)
  }
  let parsed
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    writeOut({ ok: false, error: 'The update request file is not valid JSON.' })
    process.exit(0)
  }
  runCliUpdate(parsed, Number.isFinite(timeoutMs) ? { timeoutMs } : {})
    .then(writeOut)
    .catch(e => writeOut({ ok: false, error: sanitizeUpdateError(e?.message ?? e) || 'The update failed.' }))
}
