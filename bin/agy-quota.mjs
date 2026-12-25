// agent-deck Antigravity limits reader: runs agy's own usage command.
//
//   node agy-quota.mjs <command>
//
// `agy usage --json` answers with the weekly and 5-hour limits of each model group, signed in as
// agy is: agent-deck never reads or holds the Google sign-in, and no model runs.
// Prints { quota } (its `command.data`) or { error }.
import { spawn } from 'node:child_process'

import { launchArgv } from './launch.mjs'

const TIMEOUT_MS = 45_000
const TOO_OLD = 'this agy has no usage command; update it with agy update'

const [command = 'agy'] = process.argv.slice(2)
let child
let isDone = false
const done = out => {
  if (isDone) return
  isDone = true
  try {
    child?.kill()
  } catch {}
  process.stdout.write(JSON.stringify(out), () => process.exit(0))
}
const fail = error => done({ error: String(error).trim().slice(0, 300) })
setTimeout(() => fail(`agy gave no answer within ${TIMEOUT_MS / 1000}s`), TIMEOUT_MS).unref()

/** The answer in agy's output; undefined when it is something else. */
const parse = text => {
  try {
    const o = JSON.parse(text)
    return o && typeof o === 'object' ? o : undefined
  } catch {
    return undefined
  }
}

try {
  const argv = launchArgv(command, ['usage', '--json'])
  child = spawn(argv[0], argv.slice(1), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: false })
  let out = ''
  let err = ''
  child.stdout.setEncoding('utf8').on('data', d => (out += d))
  child.stderr.setEncoding('utf8').on('data', d => (err = (err + d).slice(-2000)))
  child.on('error', e => fail(`could not start ${command}: ${e.message}`))
  child.on('close', code => {
    const answer = parse(out)
    const quota = answer?.command?.data
    if (Array.isArray(quota?.groups)) return done({ quota })
    const said = (typeof answer?.error === 'string' && answer.error) || answer?.error?.message || err.trim().split(/\r?\n/)[0]
    if (/unknown (sub)?command|unknown flag|flag provided but not defined/i.test(said || '')) return fail(TOO_OLD)
    fail(said || (code ? `agy usage exited ${code}` : 'agy usage answered in a form agent-deck does not know'))
  })
} catch (e) {
  fail(e.message)
}
