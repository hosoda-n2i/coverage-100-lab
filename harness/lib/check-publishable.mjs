// Scans runs/<run-id>/ (except raw/) for things that must not be published.
//   node check-publishable.mjs <run-dir> <private-words-file>
// Prints "<file>:<line>: <kind>: <text>" per finding ("<file>: symlink: -> <target>" for a
// symbolic link, which is reported and never followed). Exit 1 when anything is found.
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, statSync } from 'node:fs'
import path from 'node:path'

const [runDir, wordsFile] = process.argv.slice(2)
if (!runDir || !existsSync(runDir) || !statSync(runDir).isDirectory()) {
  console.error(`not a directory: ${runDir}`)
  process.exit(2)
}

const ALLOWED_EMAIL_DOMAINS = new Set(['example.com', 'example.org', 'example.net', 'example.invalid'])
const ALLOWED_EMAILS = new Set(['noreply@anthropic.com'])
const EMAIL = /[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g
const USERS_PATH = /\/Users\/[^\s"'`<>)]*/g
// /home/<name> except /home/agent (the VM user)
const HOME_PATH = /\/home\/(?!agent(?![A-Za-z0-9._-]))[A-Za-z0-9._-]+[^\s"'`<>)]*/g
const ID_WORDS = ['organizationUuid', 'accountUuid', 'userEmail']

function allowedEmail(address) {
  const lower = address.toLowerCase()
  if (ALLOWED_EMAILS.has(lower)) return true
  const domain = lower.slice(lower.lastIndexOf('@') + 1)
  return ALLOWED_EMAIL_DOMAINS.has(domain) || domain.endsWith('.example')
}

let privateWords = []
if (wordsFile && existsSync(wordsFile)) {
  privateWords = readFileSync(wordsFile, 'utf8')
    .split('\n')
    .map((w) => w.trim())
    .filter((w) => w !== '' && !w.startsWith('#'))
    .map((w) => w.toLowerCase())
} else {
  console.error('note: no .private-words file; the private word check is skipped')
}

const findings = []

// Regular files under d. Symbolic links are not followed (lstat); each one is a finding.
function* files(d, top) {
  for (const name of readdirSync(d)) {
    const p = path.join(d, name)
    if (top && name === 'raw') continue
    const s = lstatSync(p)
    if (s.isSymbolicLink()) findings.push(`${path.relative(runDir, p)}: symlink: -> ${readlinkSync(p)}`)
    else if (s.isDirectory()) yield* files(p, false)
    else if (s.isFile()) yield p
  }
}

let scanned = 0
for (const file of files(runDir, true)) {
  scanned += 1
  const rel = path.relative(runDir, file)
  const text = readFileSync(file, 'utf8')
  text.split('\n').forEach((line, i) => {
    const add = (kind, value) => findings.push(`${rel}:${i + 1}: ${kind}: ${value}`)
    for (const m of line.matchAll(EMAIL)) if (!allowedEmail(m[0])) add('email', m[0])
    for (const m of line.matchAll(USERS_PATH)) add('path', m[0])
    for (const m of line.matchAll(HOME_PATH)) add('path', m[0])
    for (const w of ID_WORDS) if (line.includes(w)) add('identifier', w)
    const lower = line.toLowerCase()
    for (const w of privateWords) if (lower.includes(w)) add('private word', w)
  })
}

for (const f of findings) console.log(f)
console.error(`${scanned} file(s) scanned, ${findings.length} finding(s)`)
process.exit(findings.length > 0 ? 1 : 0)
