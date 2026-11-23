// Copies the `claude -p --output-format json` result, dropping fields that could identify
// the account (e-mail addresses, organization / account / user identifiers).
// Prints the JSON array of removed paths.
//   node sanitize-claude-json.mjs <in> <out>
import { readFileSync, writeFileSync } from 'node:fs'

const [input, output] = process.argv.slice(2)
const data = JSON.parse(readFileSync(input, 'utf8'))
const KEY = /(email|e_mail|organization|org_?id|org_?name|account|user_?id|userid)/i
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const removed = []

function clean(value, path) {
  if (Array.isArray(value)) return value.map((v, i) => clean(v, `${path}[${i}]`))
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      const p = path ? `${path}.${k}` : k
      if (KEY.test(k)) {
        removed.push(p)
        continue
      }
      out[k] = clean(v, p)
    }
    return out
  }
  if (typeof value === 'string' && EMAIL.test(value)) {
    removed.push(path)
    return value.replace(new RegExp(EMAIL.source, 'g'), '<removed-email>')
  }
  return value
}

writeFileSync(output, `${JSON.stringify(clean(data, ''), null, 2)}\n`)
process.stdout.write(JSON.stringify(removed))
